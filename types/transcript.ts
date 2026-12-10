export interface TranscriptSegment {
  start_time: number;
  end_time: number;
  text: string;
  /** Set on lines edited by hand: the text before the first edit (to show and restore it). */
  original_text?: string;
}

/** One spoken word with its own timing (seconds), from YouTube's ASR track. */
export interface TimedWord {
  text: string;
  start: number;
  end: number;
}

/** Compact storage form of a TimedWord: [text, startMs, endMs]. */
export type StoredWord = [string, number, number];

export type TranscriptStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface Transcript {
  id: string;
  videoId: string;
  language: string;
  segments: TranscriptSegment[];
  status: TranscriptStatus;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}
