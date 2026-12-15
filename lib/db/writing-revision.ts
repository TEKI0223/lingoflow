import 'server-only';

import { newId, nowIso, queryAll, queryOne, run, runBatch } from '@/lib/db/client';
import { requireUserId } from '@/lib/db/lookups';
import { loadQuizCandidates } from '@/lib/db/quiz';
import { WritingError } from '@/lib/db/writing';
import { usedItems } from '@/lib/db/writing-word-bank';
import { reviseWriting } from '@/lib/ai/writing';
import { getLemmaCandidates } from '@/lib/lexicon/lemma';
import {
  applyChanges,
  creditFor,
  insertedBy,
  locateChanges,
  parseRevision,
  REVISION_KINDS,
  type ChangeDraft,
} from '@/lib/writing/revision';
import { findExpression, parseWordBank, prepareText } from '@/lib/writing/word-bank';
import type { Revision, RevisionKind, RevisionStatus, RevisionUse } from '@/types/writing';

/** Often-forgotten senses offered for "recall" changes, and how many such changes at most. */
const MAX_FORGOTTEN_OFFERED = 20;
const MAX_RECALL_CHANGES = 3;
const MAX_FOUND_OFFERED = 60;

interface VersionRow {
  id: string;
  topic_id: string;
  number: number;
  body: string;
  word_bank: string | null;
  revision: string | null;
  copied: number;
  title: string;
  brief: string;
  last: number;
}

async function ownLatestVersion(userId: string, versionId: string): Promise<VersionRow> {
  const version = await queryOne<VersionRow>(
    `SELECT v.id, v.topic_id, v.number, v.body, v.word_bank, v.revision, v.copied, t.title, t.brief,
            (SELECT MAX(number) FROM user_writing_versions WHERE topic_id = v.topic_id) AS last
     FROM user_writing_versions v JOIN user_writing_topics t ON t.id = v.topic_id
     WHERE v.id = ? AND t.user_id = ?`,
    [versionId, userId],
  );
  if (!version) throw new WritingError('Version not found', 404);
  if (Number(version.number) !== Number(version.last)) {
    throw new WritingError('Only the newest version can be revised', 400);
  }
  return version;
}

/**
 * Asks the AI to revise the newest version: its changes (placed on the text) and which of the
 * learner's senses found in the text are used rightly. Saved with the version, to be reviewed;
 * nothing in the text changes yet.
 */
export async function generateRevision(versionId: string): Promise<Revision> {
  const userId = await requireUserId();
  const version = await ownLatestVersion(userId, versionId);
  const body = version.body;
  if (!body.trim()) throw new WritingError('The text is empty', 400);

  const candidates = (await loadQuizCandidates(userId)).sort((a, b) => a.score - b.score);
  const text = prepareText(body, getLemmaCandidates);
  const found = candidates
    .map((c) => ({ c, span: findExpression(text, c.sense.expression, getLemmaCandidates) }))
    .filter((f) => f.span)
    .slice(0, MAX_FOUND_OFFERED);
  const forgotten = candidates
    .filter((c) => c.score < 0 && !found.some((f) => f.c.id === c.id))
    .slice(0, MAX_FORGOTTEN_OFFERED);
  const line = (ref: string, c: (typeof candidates)[number]) =>
    `[${ref}] ${c.sense.expression}: ${c.sense.definition.trim().slice(0, 120)}`;
  const refs = new Map<string, (typeof candidates)[number]>();
  const foundLines = found.map((f, i) => (refs.set(`S${i + 1}`, f.c), line(`S${i + 1}`, f.c)));
  const forgottenLines = forgotten.map((c, i) => (refs.set(`R${i + 1}`, c), line(`R${i + 1}`, c)));

  const output = await reviseWriting({
    title: version.title,
    brief: version.brief,
    body,
    foundLines,
    forgottenLines,
    maxRecall: MAX_RECALL_CHANGES,
  });
  const refOf = (ref: string) => refs.get(ref.replace(/[[\]\s]/g, '').toUpperCase());
  const clip = (value: unknown, max: number) =>
    typeof value === 'string' ? value.trim().slice(0, max) : '';

  const drafts: ChangeDraft[] = output.changes
    .filter((c) => REVISION_KINDS.includes(c.kind as RevisionKind))
    .map((c) => ({
      original: typeof c.original === 'string' ? c.original : '',
      replacement: typeof c.replacement === 'string' ? c.replacement : '',
      kind: c.kind as RevisionKind,
      expression: clip(c.expression, 80),
      definition: clip(c.definition, 240),
      reason: clip(c.reason, 300),
      senseId: refOf(c.sense_ref ?? '')?.id ?? null,
    }));
  let recalls = 0;
  const changes = locateChanges(body, drafts).filter(
    (c) => c.kind !== 'recall' || ++recalls <= MAX_RECALL_CHANGES,
  );

  const hintedIds = new Set(
    (parseWordBank(version.word_bank)?.items ?? []).map((i) => i.senseId).filter(Boolean),
  );
  const correct = new Set(output.used.filter((u) => u.correct).map((u) => refOf(u.ref)?.id));
  const used: RevisionUse[] = found
    .filter((f) => correct.has(f.c.id))
    .map((f) => ({
      senseId: f.c.id,
      expression: f.c.sense.expression,
      definition: f.c.sense.definition,
      start: f.span!.start,
      end: f.span!.end,
      hinted: hintedIds.has(f.c.id),
    }));

  const before = parseRevision(version.revision);
  const revision: Revision = {
    generatedAt: nowIso(),
    body,
    changes,
    used,
    savedAt: null,
    inserted: before?.inserted ?? [],
  };
  await run('UPDATE user_writing_versions SET revision = ? WHERE id = ?', [
    JSON.stringify(revision),
    versionId,
  ]);
  return revision;
}

/**
 * Saves the reviewed revision: the accepted changes go into the text, and each sense the learner
 * used rightly is credited once for this version ("used", or "used_hinted" from the word bank) —
 * not senses the AI put in, nor, in a version copied from the last one, senses that version had.
 * Saving again replaces this version's credit.
 */
export async function saveRevision(
  versionId: string,
  decisions: Record<string, unknown>,
): Promise<{ body: string; revision: Revision; used: number[] }> {
  const userId = await requireUserId();
  const version = await ownLatestVersion(userId, versionId);
  const revision = parseRevision(version.revision);
  if (!revision) throw new WritingError('No revision to save', 400);
  if (revision.body !== version.body) throw new WritingError('text_changed', 409);

  const changes = revision.changes.map((c) => {
    const status = decisions[c.id];
    return status === 'accepted' || status === 'rejected'
      ? { ...c, status: status as RevisionStatus }
      : c;
  });
  const body = applyChanges(revision.body, changes);
  const inserted = new Set([...revision.inserted, ...insertedBy(changes, revision.used)]);

  const excluded = new Set(inserted);
  if (Number(version.copied)) {
    const previous = await queryOne<{ id: string; revision: string | null }>(
      'SELECT id, revision FROM user_writing_versions WHERE topic_id = ? AND number = ?',
      [version.topic_id, Number(version.number) - 1],
    );
    if (previous) {
      for (const id of parseRevision(previous.revision)?.inserted ?? []) excluded.add(id);
      const credited = await queryAll<{ sense_id: string }>(
        'SELECT sense_id FROM user_sense_events WHERE writing_version_id = ?',
        [previous.id],
      );
      for (const row of credited) excluded.add(row.sense_id);
    }
  }
  const credit = creditFor(revision.used, excluded);

  const now = nowIso();
  const saved: Revision = { ...revision, changes, savedAt: now, inserted: [...inserted] };
  await runBatch([
    {
      sql: 'UPDATE user_writing_versions SET body = ?, revision = ?, updated_at = ? WHERE id = ?',
      args: [body, JSON.stringify(saved), now, versionId],
    },
    { sql: 'DELETE FROM user_sense_events WHERE writing_version_id = ?', args: [versionId] },
    ...credit.map((c) => ({
      sql: `INSERT INTO user_sense_events (id, user_id, sense_id, kind, source, writing_version_id, created_at)
            VALUES (?, ?, ?, ?, 'writing', ?, ?)`,
      args: [newId(), userId, c.senseId, c.kind, versionId, now],
    })),
  ]);
  return { body, revision: saved, used: usedItems(body, parseWordBank(version.word_bank)) };
}
