import { createClient } from '@/lib/supabase/server';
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
 * Reads a cached transcript from the `transcripts` table via the video's
 * external ID (e.g. YouTube video ID stored in videos.video_ext_id).
 */
export async function getTranscriptByVideoExtId(
  videoExtId: string,
  lang: string = 'en',
): Promise<TranscriptCacheEntry | null> {
  try {
    const supabase = await createClient();

    // Join videos → transcripts using video_ext_id
    const { data, error } = await supabase
      .from('transcripts')
      .select('id, segments, quality, videos!inner(video_ext_id)')
      .eq('videos.video_ext_id', videoExtId)
      .eq('language', lang)
      .eq('status', 'completed')
      .in('quality', CACHEABLE_QUALITIES)
      .order('quality', { ascending: false }) // alphabetical: 'subtitle-raw' < 'subtitle-enhanced'
      .limit(5); // get all qualities, we'll pick best manually

    if (error || !data || data.length === 0) return null;

    // Pick highest-quality entry
    const best = data.reduce((prev, curr) => {
      const prevRank = QUALITY_RANK[prev.quality ?? ''] ?? -1;
      const currRank = QUALITY_RANK[curr.quality ?? ''] ?? -1;
      return currRank > prevRank ? curr : prev;
    });

    return {
      transcriptId: best.id,
      segments: best.segments as TranscriptSegment[],
      quality: best.quality as TranscriptSource,
    };
  } catch {
    return null;
  }
}

/**
 * Writes or upgrades a transcript entry in the `transcripts` table.
 * - If a lower-quality entry exists, upgrades it in-place (UPDATE).
 * - If no entry exists, inserts a new one.
 *
 * This function is intentionally fire-and-forget (non-blocking) in some contexts,
 * but returns a Promise so the caller can await it if strict ordering is needed.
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
  const wordsColumn = words && words.length > 0 ? { words: encodeWords(words) } : {};

  try {
    const supabase = await createClient();

    if (existingTranscriptId) {
      // Only upgrade — never overwrite a higher-quality transcript with a lower one
      const { data: existing } = await supabase
        .from('transcripts')
        .select('quality')
        .eq('id', existingTranscriptId)
        .single();

      if (
        existing &&
        (QUALITY_RANK[existing.quality ?? ''] ?? -1) > (QUALITY_RANK[quality] ?? -1)
      ) {
        console.log(
          `[DB: Transcript] Skipping write — existing quality "${existing.quality}" is better than "${quality}"`,
        );
        return;
      }

      const { error: updateError } = await supabase
        .from('transcripts')
        .update({
          segments,
          ...wordsColumn,
          quality,
          status: 'completed',
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingTranscriptId);
      if (updateError) console.error('[DB: Transcript] Failed to update transcript:', updateError);
      return;
    }

    // Find the video's internal UUID first
    const { data: video } = await supabase
      .from('videos')
      .select('id')
      .eq('video_ext_id', videoExtId)
      .single();

    if (!video) return; // Video not in DB yet — skip caching for now

    // Insert new transcript row (upsert on video_id + language)
    const { error: upsertError } = await supabase.from('transcripts').upsert(
      {
        video_id: video.id,
        language: lang,
        segments,
        ...wordsColumn,
        quality,
        status: 'completed',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'video_id,language' },
    );
    if (upsertError) console.error('[DB: Transcript] Failed to save transcript:', upsertError);
  } catch (err) {
    console.error('[DB: Transcript] Failed to upsert transcript:', err);
  }
}
