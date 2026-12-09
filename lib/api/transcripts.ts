import type { TranscriptSegment } from '@/types/transcript';

export async function saveEnhancedTranscript(
  videoId: string,
  segments: TranscriptSegment[],
): Promise<void> {
  const res = await fetch('/api/transcripts/enhance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ videoId, segments }),
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to save enhanced transcript');
}

export async function uploadTranscript(
  videoId: string,
  segments: TranscriptSegment[],
  language: string = 'en',
): Promise<void> {
  const res = await fetch('/api/transcripts/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ videoId, segments, language }),
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to upload transcript');
}

export interface ResegmentResponse {
  segments: TranscriptSegment[];
  previousQuality: string | null;
  previousCount: number;
  selectionsMoved: number;
  selectionsDropped: number;
  lookupsMoved: number;
}

export class ResegmentRequestError extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
    this.name = 'ResegmentRequestError';
  }
}

/** Re-cut the transcript into sentences from YouTube's per-word timings. */
export async function resegmentTranscript(videoId: string): Promise<ResegmentResponse> {
  const res = await fetch('/api/transcripts/resegment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ videoId }),
  });
  const data = await res.json();
  if (!res.ok) throw new ResegmentRequestError(data.error || 'Failed to resegment', data.code);
  return data as ResegmentResponse;
}
