import 'server-only';

import { getDbAccess } from '@/lib/supabase/access';
import { fetchSubtitles } from '@/lib/services/subtitle-fetcher';
import { buildPositionMapper } from '@/lib/utils/position-mapper';
import type { SelectedToken } from '@/lib/utils/subtitle-tokens';
import { decodeWords, encodeWords, segmentWords } from '@/lib/utils/word-timing';
import type { TimedWord, TranscriptSegment } from '@/types/transcript';

export type ResegmentErrorCode = 'unauthorized' | 'not_found' | 'unsupported' | 'no_word_timings';

export class ResegmentError extends Error {
  constructor(public code: ResegmentErrorCode) {
    super(code);
    this.name = 'ResegmentError';
  }
}

export interface ResegmentResult {
  segments: TranscriptSegment[];
  previousQuality: string | null;
  previousCount: number;
  /** CC-mode word selections moved to their new positions / that could not be found. */
  selectionsMoved: number;
  selectionsDropped: number;
  lookupsMoved: number;
}

/**
 * Re-cuts a YouTube transcript into sentences from per-word timings (stored
 * ones, or freshly fetched from the ASR track), and moves the user's saved
 * word positions (CC selections and lookups) onto the new segments.
 */
export async function resegmentYouTubeTranscript(videoExtId: string): Promise<ResegmentResult> {
  const access = await getDbAccess();
  if (!access?.userId) throw new ResegmentError('unauthorized');
  const { db, userId } = access;

  const { data: video } = await db
    .from('videos')
    .select('id, source_type')
    .eq('video_ext_id', videoExtId)
    .maybeSingle();
  if (!video) throw new ResegmentError('not_found');
  if (video.source_type !== 'youtube') throw new ResegmentError('unsupported');

  const { data: transcript } = await db
    .from('transcripts')
    .select('id, segments, quality, words')
    .eq('video_id', video.id)
    .eq('language', 'en')
    .maybeSingle();
  if (!transcript) throw new ResegmentError('not_found');

  let words: TimedWord[] = decodeWords(transcript.words);
  if (words.length === 0) {
    const fetched = await fetchSubtitles('youtube', videoExtId, 'en');
    words = fetched.words ?? [];
  }
  if (words.length === 0) throw new ResegmentError('no_word_timings');

  const oldSegments = (transcript.segments ?? []) as TranscriptSegment[];
  const segments = segmentWords(words);
  if (segments.length === 0) throw new ResegmentError('no_word_timings');
  const mapPosition = buildPositionMapper(oldSegments, segments);

  // Work out every position change before writing anything.
  const { data: selectionRows } = await db
    .from('user_annotations')
    .select('id, segment_index, start_word_index, end_word_index')
    .eq('user_id', userId)
    .eq('transcript_id', transcript.id)
    .eq('source_mode', 'cc')
    .not('segment_index', 'is', null)
    .not('start_word_index', 'is', null)
    .not('end_word_index', 'is', null);

  const selectionUpdates: {
    id: string;
    segment_index: number | null;
    start_word_index: number | null;
    end_word_index: number | null;
  }[] = [];
  for (const row of selectionRows ?? []) {
    const start = mapPosition({ s: row.segment_index, w: row.start_word_index });
    const end = mapPosition({ s: row.segment_index, w: row.end_word_index });
    const span = row.end_word_index - row.start_word_index;
    // CC selections live inside one segment; keep them only if they still do.
    if (start && end && start.s === end.s && end.w - start.w === span) {
      selectionUpdates.push({
        id: row.id,
        segment_index: start.s,
        start_word_index: start.w,
        end_word_index: end.w,
      });
    } else {
      // Hide it from CC mode rather than pointing at the wrong words; the
      // saved word and its meaning are kept.
      selectionUpdates.push({
        id: row.id,
        segment_index: null,
        start_word_index: null,
        end_word_index: null,
      });
    }
  }

  const { data: lookupRows } = await db
    .from('user_lookups')
    .select('id, tokens')
    .eq('user_id', userId)
    .eq('transcript_id', transcript.id);

  const lookupUpdates: { id: string; tokens: SelectedToken[] }[] = [];
  for (const row of lookupRows ?? []) {
    const tokens = (row.tokens ?? []) as SelectedToken[];
    const moved = tokens.map((tok) => {
      const pos = mapPosition(tok);
      return pos ? { ...pos, t: tok.t } : null;
    });
    // Unmapped lookups keep their old tokens: they are re-found by time on load.
    if (tokens.length > 0 && moved.every(Boolean)) {
      lookupUpdates.push({ id: row.id, tokens: moved as SelectedToken[] });
    }
  }

  const { error: updateError } = await db
    .from('transcripts')
    .update({
      segments,
      words: encodeWords(words),
      quality: 'subtitle-aligned',
      status: 'completed',
      updated_at: new Date().toISOString(),
    })
    .eq('id', transcript.id);
  if (updateError) throw new Error(`Failed to save transcript: ${updateError.message}`);

  for (const update of selectionUpdates) {
    const { id, ...fields } = update;
    const { error } = await db.from('user_annotations').update(fields).eq('id', id);
    if (error) console.error('[Resegment] Failed to move selection', id, error.message);
  }
  for (const update of lookupUpdates) {
    const { error } = await db
      .from('user_lookups')
      .update({ tokens: update.tokens })
      .eq('id', update.id);
    if (error) console.error('[Resegment] Failed to move lookup', update.id, error.message);
  }

  return {
    segments,
    previousQuality: transcript.quality,
    previousCount: oldSegments.length,
    selectionsMoved: selectionUpdates.filter((u) => u.segment_index !== null).length,
    selectionsDropped: selectionUpdates.filter((u) => u.segment_index === null).length,
    lookupsMoved: lookupUpdates.length,
  };
}
