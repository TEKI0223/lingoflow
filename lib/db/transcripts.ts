import 'server-only';

import { nowIso, newId, parseJson, queryAll, queryOne, run, toJson } from '@/lib/db/client';
import type { TimedWord, TranscriptSegment } from '@/types/transcript';
import type { TranscriptSource } from '@/lib/pipeline/transcription-pipeline';
import { encodeWords } from '@/lib/utils/word-timing';

// Only these quality levels are worth caching
const CACHEABLE_QUALITIES: TranscriptSource[] = [
  'subtitle-raw',
  'subtitle-aligned',
  'subtitle-enhanced',
  'audio-transcribed',
];

// Quality priority: higher index = better quality
const QUALITY_RANK: Record<string, number> = {
  'subtitle-raw': 0,
  'subtitle-aligned': 1,
  'audio-transcribed': 1,
  'subtitle-enhanced': 2,
};

export interface TranscriptCacheEntry {
  transcriptId: string;
  segments: TranscriptSegment[];
  quality: TranscriptSource;
}

/**
 * Reads a cached transcript via the video's external ID (e.g. YouTube video ID).
 */
export async function getTranscriptByVideoExtId(
  videoExtId: string,
  lang: string = 'en',
): Promise<TranscriptCacheEntry | null> {
  try {
    const rows = await queryAll<{ id: string; segments: string; quality: string | null }>(
      `SELECT t.id, t.segments, t.quality
       FROM transcripts t JOIN videos v ON v.id = t.video_id
       WHERE v.video_ext_id = ? AND t.language = ? AND t.status = 'completed'
         AND t.quality IN (${CACHEABLE_QUALITIES.map(() => '?').join(', ')})`,
      [videoExtId, lang, ...CACHEABLE_QUALITIES],
    );
    if (rows.length === 0) return null;

    // Pick highest-quality entry
    const best = rows.reduce((prev, curr) =>
      (QUALITY_RANK[curr.quality ?? ''] ?? -1) > (QUALITY_RANK[prev.quality ?? ''] ?? -1)
        ? curr
        : prev,
    );

    return {
      transcriptId: best.id,
      segments: parseJson<TranscriptSegment[]>(best.segments, []),
      quality: best.quality as TranscriptSource,
    };
  } catch (err) {
    console.error('[DB: Transcript] Failed to read transcript:', err);
    return null;
  }
}

/**
 * Writes or upgrades a transcript entry.
 * - If a lower-quality entry exists, upgrades it in-place (UPDATE).
 * - If no entry exists, inserts a new one.
 */
export async function upsertTranscript(
  videoExtId: string,
  lang: string = 'en',
  quality: TranscriptSource,
  segments: TranscriptSegment[],
  existingTranscriptId?: string,
  words?: TimedWord[],
): Promise<void> {
  if (!CACHEABLE_QUALITIES.includes(quality) || segments.length === 0) return;
  // Only overwrite stored word timings when we have new ones.
  const wordsJson = words && words.length > 0 ? toJson(encodeWords(words)) : null;

  try {
    if (existingTranscriptId) {
      // Only upgrade — never overwrite a higher-quality transcript with a lower one
      const existing = await queryOne<{ quality: string | null }>(
        'SELECT quality FROM transcripts WHERE id = ?',
        [existingTranscriptId],
      );
      if (
        existing &&
        (QUALITY_RANK[existing.quality ?? ''] ?? -1) > (QUALITY_RANK[quality] ?? -1)
      ) {
        console.log(
          `[DB: Transcript] Skipping write — existing quality "${existing.quality}" is better than "${quality}"`,
        );
        return;
      }

      await run(
        `UPDATE transcripts
         SET segments = ?, words = COALESCE(?, words), quality = ?, status = 'completed', updated_at = ?
         WHERE id = ?`,
        [toJson(segments), wordsJson, quality, nowIso(), existingTranscriptId],
      );
      return;
    }

    const video = await queryOne<{ id: string }>(
      'SELECT id FROM videos WHERE video_ext_id = ? LIMIT 1',
      [videoExtId],
    );
    if (!video) return; // Video not in DB yet — skip caching for now

    await run(
      `INSERT INTO transcripts (id, video_id, language, segments, words, quality, status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'completed', ?)
       ON CONFLICT (video_id, language) DO UPDATE SET
         segments = excluded.segments,
         words = COALESCE(excluded.words, transcripts.words),
         quality = excluded.quality,
         status = 'completed',
         updated_at = excluded.updated_at`,
      [newId(), video.id, lang, toJson(segments), wordsJson, quality, nowIso()],
    );
  } catch (err) {
    console.error('[DB: Transcript] Failed to upsert transcript:', err);
  }
}
