import 'server-only';

import { newId, nowIso, queryAll, queryOne, run, runBatch } from '@/lib/db/client';
import { requireUserId } from '@/lib/db/lookups';
import { AI_FEATURES } from '@/lib/ai/features';
import { suggestTopicTitle } from '@/lib/ai/writing';
import { findUsedItems, parseWordBank } from '@/lib/writing/word-bank';
import { parseRevision } from '@/lib/writing/revision';
import { getLemmaCandidates } from '@/lib/lexicon/lemma';
import {
  cleanTitle,
  fallbackTitle,
  freeTitle,
  MAX_BRIEF_LENGTH,
  titleKey,
} from '@/lib/writing/titles';
import type {
  CreateTopicResult,
  WritingTopic,
  WritingTopicSummary,
  WritingVersion,
} from '@/types/writing';

/** Writing topics and their versions, per user (wip/topics/2026-12-15-writing.md). */

export const MAX_BODY_LENGTH = 50_000;

export class WritingError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409,
  ) {
    super(message);
  }
}

function cleanBrief(brief: unknown): string {
  return typeof brief === 'string' ? brief.trim().slice(0, MAX_BRIEF_LENGTH) : '';
}

async function ownTopic(userId: string, topicId: string) {
  const topic = await queryOne<{ id: string; title: string; brief: string }>(
    'SELECT id, title, brief FROM user_writing_topics WHERE id = ? AND user_id = ?',
    [topicId, userId],
  );
  if (!topic) throw new WritingError('Topic not found', 404);
  return topic;
}

async function otherTopics(userId: string, exceptId?: string) {
  return queryAll<{ id: string; title: string; title_key: string }>(
    'SELECT id, title, title_key FROM user_writing_topics WHERE user_id = ? AND id IS NOT ?',
    [userId, exceptId ?? null],
  );
}

export async function listTopics(): Promise<WritingTopicSummary[]> {
  const userId = await requireUserId();
  const rows = await queryAll<{
    id: string;
    title: string;
    brief: string;
    updated_at: string;
  }>(
    `SELECT t.id, t.title, t.brief,
            MAX(t.updated_at, COALESCE(MAX(v.updated_at), '')) AS updated_at
     FROM user_writing_topics t LEFT JOIN user_writing_versions v ON v.topic_id = t.id
     WHERE t.user_id = ?
     GROUP BY t.id
     ORDER BY updated_at DESC`,
    [userId],
  );
  const versions = await queryAll<{
    id: string;
    topic_id: string;
    number: number;
    updated_at: string;
  }>(
    `SELECT v.id, v.topic_id, v.number, v.updated_at
     FROM user_writing_versions v JOIN user_writing_topics t ON t.id = v.topic_id
     WHERE t.user_id = ?
     ORDER BY v.number`,
    [userId],
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    brief: r.brief,
    versions: versions
      .filter((v) => v.topic_id === r.id)
      .map((v) => ({ id: v.id, number: Number(v.number), updatedAt: v.updated_at })),
    updatedAt: r.updated_at,
  }));
}

export async function getTopic(topicId: string): Promise<WritingTopic | null> {
  const userId = await requireUserId();
  const topic = await queryOne<{ id: string; title: string; brief: string }>(
    'SELECT id, title, brief FROM user_writing_topics WHERE id = ? AND user_id = ?',
    [topicId, userId],
  );
  if (!topic) return null;
  const versions = await queryAll<{
    id: string;
    number: number;
    body: string;
    word_bank: string | null;
    revision: string | null;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT id, number, body, word_bank, revision, created_at, updated_at FROM user_writing_versions
     WHERE topic_id = ? ORDER BY number`,
    [topicId],
  );
  return {
    ...topic,
    versions: versions.map((v): WritingVersion => {
      const wordBank = parseWordBank(v.word_bank);
      return {
        id: v.id,
        number: Number(v.number),
        body: v.body,
        wordBank,
        used: wordBank ? findUsedItems(v.body, wordBank.items, getLemmaCandidates) : [],
        revision: parseRevision(v.revision),
        createdAt: v.created_at,
        updatedAt: v.updated_at,
      };
    }),
  };
}

/**
 * A new topic from the learner's overview, with an English title from the AI and an empty first
 * version. When the AI finds it is an existing topic, nothing is created and that topic is
 * returned instead (unless `notDuplicate`). Without the AI, the overview's first line is the title.
 */
export async function createTopic(
  briefInput: unknown,
  notDuplicate = false,
): Promise<CreateTopicResult> {
  const userId = await requireUserId();
  const brief = cleanBrief(briefInput);
  if (!brief) throw new WritingError('The overview is empty', 400);
  const existing = await otherTopics(userId);

  let title = '';
  try {
    if (!AI_FEATURES.writing) throw new Error('The writing AI is switched off');
    const suggestion = await suggestTopicTitle({ brief, existing, notDuplicate });
    if (suggestion.duplicateOf) {
      const same = existing.find((t) => t.id === suggestion.duplicateOf);
      if (same) return { duplicate: { id: same.id, title: same.title } };
    }
    title = suggestion.title;
  } catch (error) {
    console.error('[Writing] Title suggestion failed:', error);
  }
  title = freeTitle(title || fallbackTitle(brief), new Set(existing.map((t) => t.title_key)));

  const topicId = newId();
  const now = nowIso();
  await runBatch([
    {
      sql: `INSERT INTO user_writing_topics (id, user_id, title, title_key, brief, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [topicId, userId, title, titleKey(title), brief, now, now],
    },
    {
      sql: `INSERT INTO user_writing_versions (id, topic_id, number, created_at, updated_at)
            VALUES (?, ?, 1, ?, ?)`,
      args: [newId(), topicId, now, now],
    },
  ]);
  return { topicId };
}

/** Changes a topic's title (must stay unique) or overview. */
export async function updateTopic(
  topicId: string,
  changes: { title?: unknown; brief?: unknown },
): Promise<{ title: string; brief: string }> {
  const userId = await requireUserId();
  const topic = await ownTopic(userId, topicId);
  const title = changes.title === undefined ? topic.title : cleanTitle(changes.title);
  const brief = changes.brief === undefined ? topic.brief : cleanBrief(changes.brief);
  if (!title) throw new WritingError('The title is empty', 400);
  const taken = (await otherTopics(userId, topicId)).some((t) => t.title_key === titleKey(title));
  if (taken) throw new WritingError('duplicate_title', 409);
  await run(
    `UPDATE user_writing_topics SET title = ?, title_key = ?, brief = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
    [title, titleKey(title), brief, nowIso(), topicId, userId],
  );
  return { title, brief };
}

/** Asks the AI again for a title from the (changed) overview, and saves it. */
export async function regenerateTitle(topicId: string): Promise<string> {
  const userId = await requireUserId();
  const topic = await ownTopic(userId, topicId);
  if (!topic.brief) throw new WritingError('The overview is empty', 400);
  const existing = await otherTopics(userId, topicId);
  const suggestion = await suggestTopicTitle({ brief: topic.brief, existing, notDuplicate: true });
  if (!suggestion.title) throw new Error('The model returned no title');
  const title = freeTitle(suggestion.title, new Set(existing.map((t) => t.title_key)));
  await updateTopic(topicId, { title });
  return title;
}

export async function deleteTopic(topicId: string): Promise<void> {
  const userId = await requireUserId();
  await run('DELETE FROM user_writing_topics WHERE id = ? AND user_id = ?', [topicId, userId]);
}

/** A new version after the last: empty, or a copy of the last one. */
export async function addVersion(topicId: string, copyLast: boolean): Promise<WritingVersion> {
  const userId = await requireUserId();
  await ownTopic(userId, topicId);
  const last = await queryOne<{ number: number; body: string }>(
    'SELECT number, body FROM user_writing_versions WHERE topic_id = ? ORDER BY number DESC LIMIT 1',
    [topicId],
  );
  const now = nowIso();
  const version: WritingVersion = {
    id: newId(),
    number: Number(last?.number ?? 0) + 1,
    body: copyLast ? (last?.body ?? '') : '',
    wordBank: null,
    used: [],
    revision: null,
    createdAt: now,
    updatedAt: now,
  };
  await run(
    `INSERT INTO user_writing_versions (id, topic_id, number, body, copied, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [version.id, topicId, version.number, version.body, copyLast ? 1 : 0, now, now],
  );
  return version;
}

async function ownVersion(userId: string, versionId: string) {
  const version = await queryOne<{ id: string; topic_id: string; number: number }>(
    `SELECT v.id, v.topic_id, v.number FROM user_writing_versions v
     JOIN user_writing_topics t ON t.id = v.topic_id
     WHERE v.id = ? AND t.user_id = ?`,
    [versionId, userId],
  );
  if (!version) throw new WritingError('Version not found', 404);
  return version;
}

/** Saves what was written (autosave), and says which word bank items it uses. */
export async function saveVersionBody(
  versionId: string,
  body: unknown,
): Promise<{ updatedAt: string; used: number[] }> {
  const userId = await requireUserId();
  if (typeof body !== 'string') throw new WritingError('body is required', 400);
  await ownVersion(userId, versionId);
  const text = body.slice(0, MAX_BODY_LENGTH);
  const now = nowIso();
  await run('UPDATE user_writing_versions SET body = ?, updated_at = ? WHERE id = ?', [
    text,
    now,
    versionId,
  ]);
  const row = await queryOne<{ word_bank: string | null }>(
    'SELECT word_bank FROM user_writing_versions WHERE id = ?',
    [versionId],
  );
  const wordBank = parseWordBank(row?.word_bank ?? null);
  return {
    updatedAt: now,
    used: wordBank ? findUsedItems(text, wordBank.items, getLemmaCandidates) : [],
  };
}

/** Deletes the last version (only the last, so the numbers stay in a row; never the only one). */
export async function deleteLastVersion(versionId: string): Promise<void> {
  const userId = await requireUserId();
  const version = await ownVersion(userId, versionId);
  const stats = await queryOne<{ last: number; total: number }>(
    'SELECT MAX(number) AS last, COUNT(*) AS total FROM user_writing_versions WHERE topic_id = ?',
    [version.topic_id],
  );
  if (Number(stats?.total) <= 1 || Number(stats?.last) !== Number(version.number)) {
    throw new WritingError('Only the last version can be deleted', 400);
  }
  await run('DELETE FROM user_writing_versions WHERE id = ?', [versionId]);
}

/** A version's text (the current user's). */
export async function getVersionBody(versionId: string): Promise<string> {
  const userId = await requireUserId();
  await ownVersion(userId, versionId);
  const row = await queryOne<{ body: string }>(
    'SELECT body FROM user_writing_versions WHERE id = ?',
    [versionId],
  );
  return row?.body ?? '';
}
