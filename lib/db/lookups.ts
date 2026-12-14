import 'server-only';

import { getCurrentUserId } from '@/lib/auth/current-user';
import { newId, nowIso, parseJson, queryAll, queryOne, run, toJson } from '@/lib/db/client';
import { getWordForms } from '@/lib/lexicon/lemma';
import type { LookupResult } from '@/lib/ai/lookup';
import type { SelectedToken } from '@/lib/utils/subtitle-tokens';
import type { DictionaryLookup, EntrySense, LookupKind, WordLookup } from '@/types/lookup';
import type { SubtitleFix } from '@/lib/utils/subtitle-fix';
import type { Collocation } from '@/lib/utils/collocations';
import type { SenseCandidate } from '@/lib/dictionary/senses';
import {
  deleteSenseIfOrphaned,
  listEntrySenses,
  listSenseCandidates,
  senseForResult,
} from '@/lib/db/senses';
import type { TranscriptSegment } from '@/types/transcript';

const LOOKUP_COLUMNS = [
  'id',
  'selected_text',
  'tokens',
  'start_time',
  'end_time',
  'sentence',
  'canonical_form',
  'kind',
  'part_of_speech',
  'explanation',
  'usage_note',
  'collocations',
  'components',
  'model',
  'user_edited',
  'created_at',
  'vocabulary_id',
  'subtitle_fix',
  'question',
  'sense_id',
];
// A lookup with its sense (if any): how many lookups are examples of the sense, which of them
// this one is (oldest first), and how many senses the entry has.
const SELECT_LOOKUP = [
  ...LOOKUP_COLUMNS.map((c) => `l.${c}`),
  's.definition AS sense_definition',
  's.part_of_speech AS sense_pos',
  's.collocations AS sense_collocations',
  's.user_edited AS sense_user_edited',
  '(SELECT COUNT(*) FROM user_lookups x WHERE x.sense_id = l.sense_id) AS sense_examples',
  `(SELECT COUNT(*) FROM user_lookups x
    WHERE x.sense_id = l.sense_id AND (x.created_at < l.created_at
      OR (x.created_at = l.created_at AND x.id <= l.id))) AS sense_ordinal`,
  '(SELECT COUNT(*) FROM user_senses y WHERE y.vocabulary_id = s.vocabulary_id) AS entry_senses',
].join(', ');
const FROM_LOOKUP = 'user_lookups l LEFT JOIN user_senses s ON s.id = l.sense_id';

export interface LookupRow {
  id: string;
  selected_text: string;
  tokens: string;
  start_time: number;
  end_time: number;
  sentence: string;
  canonical_form: string;
  kind: LookupKind;
  part_of_speech: string | null;
  explanation: string;
  usage_note: string | null;
  collocations: string;
  components: string;
  model: string | null;
  user_edited: number;
  created_at: string;
  vocabulary_id: string | null;
  subtitle_fix: string | null;
  question: string | null;
  sense_id: string | null;
  sense_definition: string | null;
  sense_pos: string | null;
  sense_collocations: string | null;
  sense_user_edited: number | null;
  sense_examples: number;
  sense_ordinal: number;
  entry_senses: number;
}

export interface VideoLookupContext {
  videoId: string;
  title: string | null;
  channelName: string | null;
  transcriptId: string | null;
  segments: TranscriptSegment[];
}

export function toWordLookup(row: LookupRow): WordLookup {
  const hasSense = Boolean(row.sense_id) && row.sense_definition !== null;
  return {
    id: row.id,
    selectedText: row.selected_text,
    tokens: parseJson<SelectedToken[]>(row.tokens, []),
    startTime: row.start_time,
    endTime: row.end_time,
    sentence: row.sentence,
    canonicalForm: row.canonical_form,
    kind: row.kind,
    partOfSpeech: row.part_of_speech,
    explanation: row.explanation,
    usageNote: row.usage_note,
    // Collocations belong to the sense once there is one.
    collocations: parseJson<Collocation[]>(
      hasSense ? row.sense_collocations : row.collocations,
      [],
    ),
    components: parseJson<string[]>(row.components, []),
    forms: row.kind === 'word' ? getWordForms(row.canonical_form) : [],
    model: row.model,
    userEdited: Boolean(row.user_edited),
    createdAt: row.created_at,
    subtitleFix: parseJson<SubtitleFix | null>(row.subtitle_fix, null),
    question: row.question,
    sense: hasSense
      ? {
          id: row.sense_id as string,
          definition: row.sense_definition as string,
          partOfSpeech: row.sense_pos,
          userEdited: Boolean(row.sense_user_edited),
          examples: Number(row.sense_examples),
          ordinal: Number(row.sense_ordinal),
          entrySenses: Number(row.entry_senses),
        }
      : null,
  };
}

export class LookupAuthError extends Error {
  constructor() {
    super('No user selected');
    this.name = 'LookupAuthError';
  }
}

export async function requireUserId(): Promise<string> {
  const userId = await getCurrentUserId();
  if (!userId) throw new LookupAuthError();
  return userId;
}

export async function getLookupRow(id: string, userId: string): Promise<LookupRow | null> {
  return queryOne<LookupRow>(
    `SELECT ${SELECT_LOOKUP} FROM ${FROM_LOOKUP} WHERE l.id = ? AND l.user_id = ?`,
    [id, userId],
  );
}

/** The video's English transcript (segments), if it has one. */
export async function getEnglishTranscript(videoId: string) {
  const row = await queryOne<{ id: string; segments: string }>(
    `SELECT id, segments FROM transcripts
     WHERE video_id = ? AND language = 'en' AND status = 'completed'`,
    [videoId],
  );
  return row ? { id: row.id, segments: parseJson<TranscriptSegment[]>(row.segments, []) } : null;
}

/** Video row, its English transcript, and metadata needed to run a lookup. */
export async function getVideoLookupContext(
  videoExtId: string,
): Promise<VideoLookupContext | null> {
  await requireUserId();
  const video = await queryOne<{ id: string; title: string | null; channel_name: string | null }>(
    'SELECT id, title, channel_name FROM videos WHERE video_ext_id = ? LIMIT 1',
    [videoExtId],
  );
  if (!video) return null;
  const transcript = await getEnglishTranscript(video.id);
  return {
    videoId: video.id,
    title: video.title,
    channelName: video.channel_name,
    transcriptId: transcript?.id ?? null,
    segments: transcript?.segments ?? [],
  };
}

/**
 * Returns the user's lexeme row for a canonical form, creating it if needed.
 * Never overwrites an existing explanation.
 */
export async function ensureVocabulary(
  userId: string,
  entry: { canonicalForm: string; kind: LookupKind; components: string[]; explanation: string },
): Promise<string | null> {
  await run(
    `INSERT INTO user_vocabulary (id, user_id, canonical_form, explanation, kind, components)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, canonical_form) DO NOTHING`,
    [newId(), userId, entry.canonicalForm, entry.explanation, entry.kind, toJson(entry.components)],
  );
  const existing = await queryOne<{ id: string; kind: LookupKind; components: string }>(
    'SELECT id, kind, components FROM user_vocabulary WHERE user_id = ? AND canonical_form = ?',
    [userId, entry.canonicalForm],
  );
  if (!existing) return null;

  // Fill in details an older row (e.g. from CC mode) did not have.
  const components = parseJson<string[]>(existing.components, []);
  const nextComponents =
    components.length === 0 && entry.components.length ? entry.components : components;
  const nextKind = existing.kind === 'word' && entry.kind !== 'word' ? entry.kind : existing.kind;
  if (nextComponents !== components || nextKind !== existing.kind) {
    await run('UPDATE user_vocabulary SET components = ?, kind = ? WHERE id = ?', [
      toJson(nextComponents),
      nextKind,
      existing.id,
    ]);
  }
  return existing.id;
}

export async function listLookupsForVideo(videoExtId: string): Promise<WordLookup[]> {
  const userId = await getCurrentUserId();
  if (!userId) return [];
  try {
    const rows = await queryAll<LookupRow>(
      `SELECT ${SELECT_LOOKUP}
       FROM ${FROM_LOOKUP} JOIN videos v ON v.id = l.video_id
       WHERE l.user_id = ? AND v.video_ext_id = ?
       ORDER BY l.start_time`,
      [userId, videoExtId],
    );
    return rows.map(toWordLookup);
  } catch (err) {
    console.error('[DB: Lookups] Failed to list lookups:', err);
    return [];
  }
}

/** Every lookup the user has made, across all videos, newest first (pocket dictionary). */
export async function listAllLookups(): Promise<DictionaryLookup[]> {
  const userId = await requireUserId();
  const rows = await queryAll<LookupRow & { video_ext_id: string; video_title: string | null }>(
    `SELECT ${SELECT_LOOKUP}, v.video_ext_id, v.title AS video_title
     FROM ${FROM_LOOKUP} JOIN videos v ON v.id = l.video_id
     WHERE l.user_id = ?
     ORDER BY l.created_at DESC`,
    [userId],
  );
  return rows.map((row) => ({
    ...toWordLookup(row),
    videoExtId: row.video_ext_id,
    videoTitle: row.video_title,
  }));
}

export async function createLookup(params: {
  context: VideoLookupContext;
  tokens: SelectedToken[];
  result: LookupResult;
}): Promise<WordLookup> {
  const userId = await requireUserId();
  const { context, tokens, result } = params;

  const vocabularyId = await ensureVocabulary(userId, {
    canonicalForm: result.canonicalForm,
    kind: result.kind,
    components: result.components,
    explanation: result.explanation,
  });
  const senseId = vocabularyId
    ? await senseForResult(userId, vocabularyId, { ...result, senseId: result.sense?.id ?? null })
    : null;

  const id = newId();
  await run(
    `INSERT INTO user_lookups (
       id, user_id, video_id, transcript_id, vocabulary_id, selected_text, tokens, start_time,
       end_time, sentence, context_before, context_after, canonical_form, kind, part_of_speech,
       explanation, usage_note, collocations, components, model, locale, subtitle_fix, question,
       sense_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      context.videoId,
      context.transcriptId,
      vocabularyId,
      result.selectedText,
      toJson(tokens),
      result.startTime,
      result.endTime,
      result.sentence,
      result.contextBefore,
      result.contextAfter,
      result.canonicalForm,
      result.kind,
      result.partOfSpeech,
      result.explanation,
      result.usageNote,
      toJson(result.collocations),
      toJson(result.components),
      result.model,
      result.locale,
      result.subtitleFix ? toJson(result.subtitleFix) : null,
      result.question,
      senseId,
    ],
  );
  const row = await getLookupRow(id, userId);
  if (!row) throw new Error('Failed to save lookup');
  return toWordLookup(row);
}

/** The learner's senses to offer the AI for selected words. */
export async function senseCandidatesFor(tokens: SelectedToken[]): Promise<SenseCandidate[]> {
  return listSenseCandidates(await requireUserId(), tokens);
}

/** The senses of a lookup's entry, to move the lookup to another one. */
export async function listLookupEntrySenses(id: string): Promise<EntrySense[]> {
  const userId = await requireUserId();
  const row = await getLookupRow(id, userId);
  if (!row) throw new Error('Lookup not found');
  return row.vocabulary_id ? listEntrySenses(userId, row.vocabulary_id) : [];
}

/** A lookup result shown for comparison before anything is saved. */
export function previewLookup(result: LookupResult): WordLookup {
  return {
    id: 'preview',
    selectedText: result.selectedText,
    tokens: result.tokens,
    startTime: result.startTime,
    endTime: result.endTime,
    sentence: result.sentence,
    canonicalForm: result.canonicalForm,
    kind: result.kind,
    partOfSpeech: result.partOfSpeech,
    explanation: result.explanation,
    usageNote: result.usageNote,
    collocations: result.collocations,
    components: result.components,
    forms: result.kind === 'word' ? getWordForms(result.canonicalForm) : [],
    model: result.model,
    userEdited: false,
    createdAt: nowIso(),
    subtitleFix: result.subtitleFix,
    question: result.question,
    sense: {
      id: result.sense?.id ?? 'new',
      definition: result.senseDefinition,
      partOfSpeech: result.sense?.partOfSpeech ?? result.partOfSpeech,
      userEdited: false,
      examples: result.sense?.examples ?? 1,
      ordinal: result.sense?.examples ?? 1,
      entrySenses: 0,
    },
  };
}

/** Removes a lexeme row no lookup refers to any more. */
export async function deleteVocabularyIfOrphaned(userId: string, vocabularyId: string) {
  await run(
    `DELETE FROM user_vocabulary
     WHERE id = ? AND user_id = ?
       AND NOT EXISTS (SELECT 1 FROM user_lookups WHERE vocabulary_id = ?)`,
    [vocabularyId, userId, vocabularyId],
  );
}

export async function deleteLookup(id: string): Promise<void> {
  const userId = await requireUserId();
  const row = await getLookupRow(id, userId);
  if (!row) throw new Error('Lookup not found');
  await run('DELETE FROM user_lookups WHERE id = ? AND user_id = ?', [id, userId]);
  if (row.sense_id) await deleteSenseIfOrphaned(userId, row.sense_id);
  if (row.vocabulary_id) await deleteVocabularyIfOrphaned(userId, row.vocabulary_id);
}
