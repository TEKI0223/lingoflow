import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { getDbAccess } from '@/lib/supabase/access';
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
  type WordLookup,
} from '@/types/lookup';
import type { TranscriptSegment } from '@/types/transcript';

const LOOKUP_COLUMNS =
  'id, selected_text, tokens, start_time, end_time, sentence, canonical_form, kind, part_of_speech, explanation, usage_note, components, model, user_edited, created_at, vocabulary_id';

interface LookupRow {
  id: string;
  selected_text: string;
  tokens: SelectedToken[];
  start_time: number;
  end_time: number;
  sentence: string;
  canonical_form: string;
  kind: LookupKind;
  part_of_speech: string | null;
  explanation: string;
  usage_note: string | null;
  components: string[] | null;
  model: string | null;
  user_edited: boolean;
  created_at: string;
  vocabulary_id: string | null;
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
    tokens: Array.isArray(row.tokens) ? row.tokens : [],
    startTime: row.start_time,
    endTime: row.end_time,
    sentence: row.sentence,
    canonicalForm: row.canonical_form,
    kind: row.kind,
    partOfSpeech: row.part_of_speech,
    explanation: row.explanation,
    usageNote: row.usage_note,
    components: row.components ?? [],
    forms: row.kind === 'word' ? getWordForms(row.canonical_form) : [],
    model: row.model,
    userEdited: row.user_edited,
    createdAt: row.created_at,
  };
}

async function requireAccess() {
  const access = await getDbAccess();
  if (!access?.userId) throw new LookupAuthError();
  return access as { db: SupabaseClient; userId: string };
}

export class LookupAuthError extends Error {
  constructor() {
    super('Not signed in');
    this.name = 'LookupAuthError';
  }
}

/** Video row, its English transcript, and metadata needed to run a lookup. */
export async function getVideoLookupContext(
  videoExtId: string,
): Promise<VideoLookupContext | null> {
  const { db } = await requireAccess();
  const { data: video } = await db
    .from('videos')
    .select('id, title, channel_name')
    .eq('video_ext_id', videoExtId)
    .single();
  if (!video) return null;

  const { data: transcript } = await db
    .from('transcripts')
    .select('id, segments')
    .eq('video_id', video.id)
    .eq('language', 'en')
    .eq('status', 'completed')
    .maybeSingle();

  return {
    videoId: video.id,
    title: video.title,
    channelName: video.channel_name,
    transcriptId: transcript?.id ?? null,
    segments: (transcript?.segments as TranscriptSegment[] | undefined) ?? [],
  };
}

/**
 * Returns the user's lexeme row for a canonical form, creating it if needed.
 * Never overwrites an existing explanation (CC/Scribe mode reads it).
 */
async function ensureVocabulary(
  db: SupabaseClient,
  userId: string,
  entry: { canonicalForm: string; kind: LookupKind; components: string[]; explanation: string },
): Promise<string | null> {
  const select = () =>
    db
      .from('user_vocabulary')
      .select('id, kind, components')
      .eq('user_id', userId)
      .eq('canonical_form', entry.canonicalForm)
      .maybeSingle();

  const { data: existing } = await select();
  if (existing) {
    const patch: Record<string, unknown> = {};
    if ((!existing.components || existing.components.length === 0) && entry.components.length) {
      patch.components = entry.components;
    }
    if (existing.kind === 'word' && entry.kind !== 'word') patch.kind = entry.kind;
    if (Object.keys(patch).length) {
      await db.from('user_vocabulary').update(patch).eq('id', existing.id);
    }
    return existing.id;
  }

  const { data: inserted, error } = await db
    .from('user_vocabulary')
    .insert({
      user_id: userId,
      canonical_form: entry.canonicalForm,
      explanation: entry.explanation,
      kind: entry.kind,
      components: entry.components,
    })
    .select('id')
    .single();

  if (inserted) return inserted.id;
  // Lost a race with a concurrent insert of the same canonical form.
  if (error?.code === '23505') return (await select()).data?.id ?? null;
  console.error('[DB: Lookups] Failed to create vocabulary entry:', error);
  return null;
}

export async function listLookupsForVideo(videoExtId: string): Promise<WordLookup[]> {
  const access = await getDbAccess();
  if (!access?.userId) return [];
  const { db, userId } = access;

  const { data: video } = await db
    .from('videos')
    .select('id')
    .eq('video_ext_id', videoExtId)
    .maybeSingle();
  if (!video) return [];

  const { data, error } = await db
    .from('user_lookups')
    .select(LOOKUP_COLUMNS)
    .eq('user_id', userId)
    .eq('video_id', video.id)
    .order('start_time', { ascending: true });

  if (error) {
    console.error('[DB: Lookups] Failed to list lookups:', error);
    return [];
  }
  return (data as LookupRow[]).map(toWordLookup);
}

/** Every lookup the user has made, across all videos, newest first (pocket dictionary). */
export async function listAllLookups(): Promise<DictionaryLookup[]> {
  const { db, userId } = await requireAccess();
  const { data, error } = await db
    .from('user_lookups')
    .select(`${LOOKUP_COLUMNS}, videos(video_ext_id, title)`)
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(`Failed to list lookups: ${error.message}`);
  type Row = LookupRow & {
    videos: { video_ext_id: string; title: string | null } | null;
  };
  return (data as unknown as Row[])
    .filter((row) => row.videos)
    .map((row) => ({
      ...toWordLookup(row),
      videoExtId: row.videos!.video_ext_id,
      videoTitle: row.videos!.title,
    }));
}

export async function createLookup(params: {
  context: VideoLookupContext;
  tokens: SelectedToken[];
  result: LookupResult;
}): Promise<WordLookup> {
  const { db, userId } = await requireAccess();
  const { context, tokens, result } = params;

  const vocabularyId = await ensureVocabulary(db, userId, {
    canonicalForm: result.canonicalForm,
    kind: result.kind,
    components: result.components,
    explanation: result.explanation,
  });

  const { data, error } = await db
    .from('user_lookups')
    .insert({
      user_id: userId,
      video_id: context.videoId,
      transcript_id: context.transcriptId,
      vocabulary_id: vocabularyId,
      selected_text: result.selectedText,
      tokens,
      start_time: result.startTime,
      end_time: result.endTime,
      sentence: result.sentence,
      context_before: result.contextBefore,
      context_after: result.contextAfter,
      canonical_form: result.canonicalForm,
      kind: result.kind,
      part_of_speech: result.partOfSpeech,
      explanation: result.explanation,
      usage_note: result.usageNote,
      components: result.components,
      model: result.model,
      locale: result.locale,
    })
    .select(LOOKUP_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(`Failed to save lookup: ${error?.message ?? 'unknown error'}`);
  }
  return toWordLookup(data as LookupRow);
}

/** Columns for a lookup moved onto other words of its video's transcript. */
async function relocateLookup(
  db: SupabaseClient,
  id: string,
  rawPositions: unknown,
): Promise<Record<string, unknown>> {
  const positions = parsePositions(rawPositions, MAX_SELECTION_WORDS);
  if (!positions) throw new Error(`Select 1–${MAX_SELECTION_WORDS} words`);

  const { data: lookupRow } = await db
    .from('user_lookups')
    .select('video_id')
    .eq('id', id)
    .single();
  const { data: transcript } = await db
    .from('transcripts')
    .select('id, segments')
    .eq('video_id', lookupRow?.video_id)
    .eq('language', 'en')
    .eq('status', 'completed')
    .maybeSingle();
  const segments = (transcript?.segments as TranscriptSegment[] | undefined) ?? [];

  const tokens = attachTokenText(segments, positions);
  if (!tokens) throw new Error('Selection does not match the saved transcript');
  if (tokens[tokens.length - 1].s - tokens[0].s >= MAX_SELECTION_SEGMENT_SPAN) {
    throw new Error('Selection spans too many subtitle lines');
  }
  const d = describeSelection(segments, tokens);
  return {
    tokens,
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
  const { db, userId } = await requireAccess();

  const { data: current } = await db
    .from('user_lookups')
    .select(LOOKUP_COLUMNS)
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  if (!current) throw new Error('Lookup not found');
  const row = current as LookupRow;

  const patch: Record<string, unknown> = {
    user_edited: true,
    updated_at: new Date().toISOString(),
  };

  const explanation = cleanText(payload.explanation, 4000);
  if (explanation !== undefined) {
    if (!explanation) throw new Error('Explanation cannot be empty');
    patch.explanation = explanation;
  }
  if (payload.usageNote !== undefined) {
    patch.usage_note = cleanText(payload.usageNote, 2000) || null;
  }
  if (payload.partOfSpeech !== undefined) {
    patch.part_of_speech = cleanText(payload.partOfSpeech, 80) || null;
  }
  if (payload.positions !== undefined) {
    Object.assign(patch, await relocateLookup(db, id, payload.positions));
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
    patch.vocabulary_id = await ensureVocabulary(db, userId, {
      canonicalForm: nextCanonical,
      kind,
      components: row.components ?? [],
      explanation: (patch.explanation as string | undefined) ?? row.explanation,
    });
  }

  const { data, error } = await db
    .from('user_lookups')
    .update(patch)
    .eq('id', id)
    .eq('user_id', userId)
    .select(LOOKUP_COLUMNS)
    .single();
  if (error || !data) throw new Error(`Failed to update lookup: ${error?.message ?? 'unknown'}`);

  if (row.vocabulary_id && patch.vocabulary_id && patch.vocabulary_id !== row.vocabulary_id) {
    await deleteVocabularyIfOrphaned(db, userId, row.vocabulary_id);
  }
  return toWordLookup(data as LookupRow);
}

/** Removes a lexeme row nothing refers to any more (no lookups, no CC/Scribe annotations). */
async function deleteVocabularyIfOrphaned(
  db: SupabaseClient,
  userId: string,
  vocabularyId: string,
) {
  const [{ count: lookupCount }, { count: annotationCount }] = await Promise.all([
    db
      .from('user_lookups')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('vocabulary_id', vocabularyId),
    db
      .from('user_annotations')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('vocabulary_id', vocabularyId),
  ]);
  if ((lookupCount ?? 1) === 0 && (annotationCount ?? 1) === 0) {
    await db.from('user_vocabulary').delete().eq('id', vocabularyId).eq('user_id', userId);
  }
}

export async function deleteLookup(id: string): Promise<void> {
  const { db, userId } = await requireAccess();
  const { data, error } = await db
    .from('user_lookups')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .select('vocabulary_id')
    .maybeSingle();
  if (error) throw new Error(`Failed to delete lookup: ${error.message}`);
  if (!data) throw new Error('Lookup not found');
  if (data.vocabulary_id) await deleteVocabularyIfOrphaned(db, userId, data.vocabulary_id);
}
