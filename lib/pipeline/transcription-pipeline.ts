import type { TimedWord, TranscriptSegment } from '@/types/transcript';
import type { VideoSourceType } from '@/types/video';
import { fetchSubtitles } from '@/lib/services/subtitle-fetcher';
import { segmentWords } from '@/lib/utils/word-timing';

export type TranscriptSource =
  | 'subtitle-enhanced' // AI-enhanced (manual action from the study room)
  | 'subtitle-aligned' // ASR captions re-cut into sentences from per-word timings
  | 'subtitle-raw' // subtitles as fetched / uploaded
  | 'audio-transcribed' // no subtitles, used audio transcription (not implemented)
  | 'failed'; // nothing usable

export interface PipelineResult {
  segments: TranscriptSegment[];
  source: TranscriptSource;
  subtitleType: 'manual' | 'auto-generated' | 'none';
  aiEnhanced: boolean;
  /** Per-word timings (ASR tracks only), kept so the transcript can be re-cut later. */
  words?: TimedWord[];
  error?: string;
}

/**
 * Transcription pipeline (DB agnostic). No AI runs here: AI enhancement is a
 * manual action in the study room.
 *
 *   1. Fetch subtitles (YouTube / Bilibili).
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
      aiEnhanced: false,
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
        aiEnhanced: false,
        words: subtitleResult.words,
      };
    }
  }

  return {
    segments: subtitleResult.segments,
    source: 'subtitle-raw',
    subtitleType,
    aiEnhanced: false,
  };
}
