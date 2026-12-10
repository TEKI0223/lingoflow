import 'server-only';

import type { InStatement } from '@libsql/client';
import { getCurrentUserId } from '@/lib/auth/current-user';
import { nowIso, parseJson, queryAll, queryOne, runBatch, toJson } from '@/lib/db/client';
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
  const userId = await getCurrentUserId();
  if (!userId) throw new ResegmentError('unauthorized');

  const video = await queryOne<{ id: string; source_type: string }>(
    'SELECT id, source_type FROM videos WHERE video_ext_id = ? LIMIT 1',
    [videoExtId],
  );
  if (!video) throw new ResegmentError('not_found');
  if (video.source_type !== 'youtube') throw new ResegmentError('unsupported');

  const transcript = await queryOne<{
    id: string;
    segments: string;
    quality: string | null;
    words: string | null;
  }>(
    `SELECT id, segments, quality, words FROM transcripts WHERE video_id = ? AND language = 'en'`,
    [video.id],
  );
  if (!transcript) throw new ResegmentError('not_found');

  let words: TimedWord[] = decodeWords(parseJson<unknown>(transcript.words, null));
  if (words.length === 0) {
    const fetched = await fetchSubtitles('youtube', videoExtId, 'en');
    words = fetched.words ?? [];
  }
  if (words.length === 0) throw new ResegmentError('no_word_timings');

  const oldSegments = parseJson<TranscriptSegment[]>(transcript.segments, []);
  const segments = segmentWords(words);
  if (segments.length === 0) throw new ResegmentError('no_word_timings');
  const mapPosition = buildPositionMapper(oldSegments, segments);

  // Work out every position change before writing anything.
  const selectionRows = await queryAll<{
    id: string;
    segment_index: number;
    start_word_index: number;
    end_word_index: number;
  }>(
    `SELECT id, segment_index, start_word_index, end_word_index FROM user_annotations
     WHERE user_id = ? AND transcript_id = ? AND source_mode = 'cc'
       AND segment_index IS NOT NULL AND start_word_index IS NOT NULL AND end_word_index IS NOT NULL`,
    [userId, transcript.id],
  );

  const selectionUpdates: {
    id: string;
    segment_index: number | null;
    start_word_index: number | null;
    end_word_index: number | null;
  }[] = [];
  for (const row of selectionRows) {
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

  const lookupRows = await queryAll<{ id: string; tokens: string }>(
    'SELECT id, tokens FROM user_lookups WHERE user_id = ? AND transcript_id = ?',
    [userId, transcript.id],
  );

  const lookupUpdates: { id: string; tokens: SelectedToken[] }[] = [];
  for (const row of lookupRows) {
    const tokens = parseJson<SelectedToken[]>(row.tokens, []);
    const moved = tokens.map((tok) => {
      const pos = mapPosition(tok);
      return pos ? { ...pos, t: tok.t } : null;
    });
    // Unmapped lookups keep their old tokens: they are re-found by time on load.
    if (tokens.length > 0 && moved.every(Boolean)) {
      lookupUpdates.push({ id: row.id, tokens: moved as SelectedToken[] });
    }
  }

  // The transcript and every moved position change together, or not at all.
  const statements: InStatement[] = [
    {
      sql: `UPDATE transcripts
            SET segments = ?, words = ?, quality = 'subtitle-aligned', status = 'completed', updated_at = ?
            WHERE id = ?`,
      args: [toJson(segments), toJson(encodeWords(words)), nowIso(), transcript.id],
    },
    ...selectionUpdates.map((u) => ({
      sql: `UPDATE user_annotations
            SET segment_index = ?, start_word_index = ?, end_word_index = ? WHERE id = ?`,
      args: [u.segment_index, u.start_word_index, u.end_word_index, u.id],
    })),
    ...lookupUpdates.map((u) => ({
      sql: 'UPDATE user_lookups SET tokens = ? WHERE id = ?',
      args: [toJson(u.tokens), u.id],
    })),
  ];
  await runBatch(statements);

  return {
    segments,
    previousQuality: transcript.quality,
    previousCount: oldSegments.length,
    selectionsMoved: selectionUpdates.filter((u) => u.segment_index !== null).length,
    selectionsDropped: selectionUpdates.filter((u) => u.segment_index === null).length,
    lookupsMoved: lookupUpdates.length,
  };
}
