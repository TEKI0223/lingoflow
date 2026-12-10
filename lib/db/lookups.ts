import 'server-only';

import { getCurrentUserId } from '@/lib/auth/current-user';
import { newId, nowIso, parseJson, queryAll, queryOne, run, toJson } from '@/lib/db/client';
import { getWordForms } from '@/lib/lexicon/lemma';
import type { LookupResult } from '@/lib/ai/lookup';
import {
  describeSelection,
  MAX_SELECTION_SEGMENT_SPAN,
  MAX_SELECTION_WORDS,
} from '@/lib/utils/selection-context';
import { attachTokenText, parsePositions, type SelectedToken } from '@/lib/utils/subtitle-tokens';
import {
  LOOKUP_KINDS,
  type DictionaryLookup,
  type LookupEditPayload,
  type LookupKind,
  type LookupReplacement,
  MAX_QUESTION_LENGTH,
  type WordLookup,
} from '@/types/lookup';
import { cleanSubtitleFix, type SubtitleFix } from '@/lib/utils/subtitle-fix';
import { cleanCollocations, type Collocation } from '@/lib/utils/collocations';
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
];
const SELECT_LOOKUP = LOOKUP_COLUMNS.map((c) => `l.${c}`).join(', ');

interface LookupRow {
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
}

export interface VideoLookupContext {
  videoId: string;
  title: string | null;
  channelName: string | null;
  transcriptId: string | null;
  segments: TranscriptSegment[];
}

function toWordLookup(row: LookupRow): WordLookup {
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
    collocations: parseJson<Collocation[]>(row.collocations, []),
    components: parseJson<string[]>(row.components, []),
    forms: row.kind === 'word' ? getWordForms(row.canonical_form) : [],
    model: row.model,
    userEdited: Boolean(row.user_edited),
    createdAt: row.created_at,
    subtitleFix: parseJson<SubtitleFix | null>(row.subtitle_fix, null),
    question: row.question,
  };
}

export class LookupAuthError extends Error {
  constructor() {
    super('No user selected');
    this.name = 'LookupAuthError';
  }
}

async function requireUserId(): Promise<string> {
  const userId = await getCurrentUserId();
  if (!userId) throw new LookupAuthError();
  return userId;
}

async function getLookupRow(id: string, userId: string): Promise<LookupRow | null> {
  return queryOne<LookupRow>(
    `SELECT ${SELECT_LOOKUP} FROM user_lookups l WHERE l.id = ? AND l.user_id = ?`,
    [id, userId],
  );
}

/** The video's English transcript (segments), if it has one. */
async function getEnglishTranscript(videoId: string) {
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
async function ensureVocabulary(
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
       FROM user_lookups l JOIN videos v ON v.id = l.video_id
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
     FROM user_lookups l JOIN videos v ON v.id = l.video_id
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

  const id = newId();
  await run(
    `INSERT INTO user_lookups (
       id, user_id, video_id, transcript_id, vocabulary_id, selected_text, tokens, start_time,
       end_time, sentence, context_before, context_after, canonical_form, kind, part_of_speech,
       explanation, usage_note, collocations, components, model, locale, subtitle_fix, question)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
    ],
  );
  const row = await getLookupRow(id, userId);
  if (!row) throw new Error('Failed to save lookup');
  return toWordLookup(row);
}

/** Columns for a lookup moved onto other words of its video's transcript. */
async function relocateLookup(id: string, rawPositions: unknown): Promise<Record<string, unknown>> {
  const positions = parsePositions(rawPositions, MAX_SELECTION_WORDS);
  if (!positions) throw new Error(`Select 1–${MAX_SELECTION_WORDS} words`);

  const lookup = await queryOne<{ video_id: string }>(
    'SELECT video_id FROM user_lookups WHERE id = ?',
    [id],
  );
  const transcript = lookup ? await getEnglishTranscript(lookup.video_id) : null;
  const segments = transcript?.segments ?? [];

  const tokens = attachTokenText(segments, positions);
  if (!tokens) throw new Error('Selection does not match the saved transcript');
  if (tokens[tokens.length - 1].s - tokens[0].s >= MAX_SELECTION_SEGMENT_SPAN) {
    throw new Error('Selection spans too many subtitle lines');
  }
  const d = describeSelection(segments, tokens);
  return {
    tokens: toJson(tokens),
    transcript_id: transcript?.id ?? null,
    selected_text: d.selectedText,
    sentence: d.sentence,
    context_before: d.contextBefore,
    context_after: d.contextAfter,
    start_time: d.startTime,
    end_time: d.endTime,
  };
}

function cleanText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.trim().slice(0, max);
}

export async function updateLookup(id: string, payload: LookupEditPayload): Promise<WordLookup> {
  const userId = await requireUserId();
  const row = await getLookupRow(id, userId);
  if (!row) throw new Error('Lookup not found');

  // Setting or clearing the subtitle fix alone is not an edit of the lookup.
  const patch: Record<string, unknown> = { updated_at: nowIso() };
  if (Object.keys(payload).some((key) => key !== 'subtitleFix')) patch.user_edited = 1;
  if (payload.subtitleFix !== undefined)
    patch.subtitle_fix = subtitleFixColumn(payload.subtitleFix);

  const explanation = cleanText(payload.explanation, 4000);
  if (explanation !== undefined) {
    if (!explanation) throw new Error('Explanation cannot be empty');
    patch.explanation = explanation;
  }
  if (payload.usageNote !== undefined) {
    patch.usage_note = cleanText(payload.usageNote, 2000) || null;
  }
  if (payload.collocations !== undefined) {
    patch.collocations = toJson(cleanCollocations(payload.collocations));
  }
  if (payload.partOfSpeech !== undefined) {
    patch.part_of_speech = cleanText(payload.partOfSpeech, 80) || null;
  }
  if (payload.question !== undefined) {
    patch.question = cleanText(payload.question, MAX_QUESTION_LENGTH) || null;
  }
  if (payload.positions !== undefined) {
    Object.assign(patch, await relocateLookup(id, payload.positions));
  }

  const canonicalForm = cleanText(payload.canonicalForm, 200);
  const kind =
    payload.kind && (LOOKUP_KINDS as readonly string[]).includes(payload.kind)
      ? payload.kind
      : row.kind;
  if (canonicalForm === '') throw new Error('Canonical form cannot be empty');

  const nextCanonical = canonicalForm ?? row.canonical_form;
  if (nextCanonical !== row.canonical_form || kind !== row.kind) {
    patch.canonical_form = nextCanonical;
    patch.kind = kind;
    patch.vocabulary_id = await ensureVocabulary(userId, {
      canonicalForm: nextCanonical,
      kind,
      components: parseJson<string[]>(row.components, []),
      explanation: (patch.explanation as string | undefined) ?? row.explanation,
    });
  }

  const columns = Object.keys(patch);
  await run(
    `UPDATE user_lookups SET ${columns.map((c) => `${c} = ?`).join(', ')}
     WHERE id = ? AND user_id = ?`,
    [...columns.map((c) => patch[c] as string | number | null), id, userId],
  );

  if (row.vocabulary_id && patch.vocabulary_id && patch.vocabulary_id !== row.vocabulary_id) {
    await deleteVocabularyIfOrphaned(userId, row.vocabulary_id);
  }
  const updated = await getLookupRow(id, userId);
  if (!updated) throw new Error('Lookup not found');
  return toWordLookup(updated);
}

/** The subtitle_fix column for a fix sent by the client (cleaned), or null. */
function subtitleFixColumn(fix: unknown): string | null {
  if (!fix || typeof fix !== 'object') return null;
  const { wrong, correct } = fix as Record<string, unknown>;
  const clean = cleanSubtitleFix(wrong, correct);
  return clean ? toJson(clean) : null;
}

/**
 * Puts a re-query's result in place of a saved lookup's content (the user chose it after
 * comparing). Keeps the id and creation time; it is the AI's text again, so not user-edited.
 */
export async function replaceLookupResult(
  id: string,
  replacement: LookupReplacement,
): Promise<WordLookup> {
  const userId = await requireUserId();
  const row = await getLookupRow(id, userId);
  if (!row) throw new Error('Lookup not found');

  const explanation = cleanText(replacement.explanation, 4000);
  const canonicalForm = cleanText(replacement.canonicalForm, 200);
  if (!explanation) throw new Error('Explanation cannot be empty');
  if (!canonicalForm) throw new Error('Canonical form cannot be empty');
  const kind = (LOOKUP_KINDS as readonly string[]).includes(replacement.kind)
    ? replacement.kind
    : row.kind;
  const components = Array.isArray(replacement.components)
    ? replacement.components.filter((c): c is string => typeof c === 'string').slice(0, 20)
    : [];

  const patch: Record<string, unknown> = {
    ...(await relocateLookup(id, replacement.positions)),
    canonical_form: canonicalForm,
    kind,
    part_of_speech: cleanText(replacement.partOfSpeech, 80) || null,
    explanation,
    usage_note: cleanText(replacement.usageNote, 2000) || null,
    collocations: toJson(cleanCollocations(replacement.collocations)),
    components: toJson(components),
    model: cleanText(replacement.model, 120) || null,
    subtitle_fix: subtitleFixColumn(replacement.subtitleFix),
    user_edited: 0,
    updated_at: nowIso(),
    vocabulary_id: await ensureVocabulary(userId, { canonicalForm, kind, components, explanation }),
  };

  const columns = Object.keys(patch);
  await run(
    `UPDATE user_lookups SET ${columns.map((c) => `${c} = ?`).join(', ')}
     WHERE id = ? AND user_id = ?`,
    [...columns.map((c) => patch[c] as string | number | null), id, userId],
  );
  if (row.vocabulary_id && patch.vocabulary_id !== row.vocabulary_id) {
    await deleteVocabularyIfOrphaned(userId, row.vocabulary_id);
  }
  const updated = await getLookupRow(id, userId);
  if (!updated) throw new Error('Lookup not found');
  return toWordLookup(updated);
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
  };
}

/** Removes a lexeme row no lookup refers to any more. */
async function deleteVocabularyIfOrphaned(userId: string, vocabularyId: string) {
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
  if (row.vocabulary_id) await deleteVocabularyIfOrphaned(userId, row.vocabulary_id);
}
