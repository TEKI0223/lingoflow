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
  lookupsMoved: number;
}

/**
 * Re-cuts a YouTube transcript into sentences from per-word timings (stored
 * ones, or freshly fetched from the ASR track), and moves the user's saved
 * word positions (lookups) onto the new segments.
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
    lookupsMoved: lookupUpdates.length,
  };
}
