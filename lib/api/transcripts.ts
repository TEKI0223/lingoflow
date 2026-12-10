import type { TranscriptSegment } from '@/types/transcript';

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
