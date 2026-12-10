import type { TimedWord, TranscriptSegment } from '@/types/transcript';
import type { VideoSourceType } from '@/types/video';
import { fetchSubtitles } from '@/lib/services/subtitle-fetcher';
import { segmentWords } from '@/lib/utils/word-timing';

export type TranscriptSource =
  | 'subtitle-enhanced' // polished by AI earlier (that feature was removed 12-10; old ones remain)
  | 'subtitle-aligned' // ASR captions re-cut into sentences from per-word timings
  | 'subtitle-raw' // subtitles as fetched / uploaded
  | 'audio-transcribed' // no subtitles, used audio transcription (not implemented)
  | 'failed'; // nothing usable

export interface PipelineResult {
  segments: TranscriptSegment[];
  source: TranscriptSource;
  subtitleType: 'manual' | 'auto-generated' | 'none';
  /** Per-word timings (ASR tracks only), stored with the transcript. */
  words?: TimedWord[];
  error?: string;
}

/**
 * Transcription pipeline (DB agnostic). No AI runs here.
 *
 *   1. Fetch subtitles (YouTube).
 *   2. If the track is YouTube ASR, the fetcher also returns per-word timings;
 *      re-cut those into sentence segments in code ('subtitle-aligned').
 *      Otherwise keep the fetched cues ('subtitle-raw').
 */
export async function runTranscriptionPipeline(
  sourceType: VideoSourceType,
  videoId: string,
  preferredLang: string = 'en',
): Promise<PipelineResult> {
  const subtitleResult = await fetchSubtitles(sourceType, videoId, preferredLang);
  const subtitleType = subtitleResult.source;

  if (subtitleResult.segments.length === 0) {
    return {
      segments: [],
      source: 'failed',
      subtitleType: 'none',
      error: 'No subtitles available for this video.',
    };
  }

  if (subtitleResult.words && subtitleResult.words.length > 0) {
    const segments = segmentWords(subtitleResult.words);
    if (segments.length > 0) {
      return {
        segments,
        source: 'subtitle-aligned',
        subtitleType,
        words: subtitleResult.words,
      };
    }
  }

  return {
    segments: subtitleResult.segments,
    source: 'subtitle-raw',
    subtitleType,
  };
}
