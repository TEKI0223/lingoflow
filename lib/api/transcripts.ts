import { emitLookupsChange } from '@/lib/dictionary/events';
import type { WordLookup } from '@/types/lookup';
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

export class LineEditRequestError extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
    this.name = 'LineEditRequestError';
  }
}

/** Saves new text for one subtitle line; lookups that moved with it are announced to listeners. */
export async function editTranscriptLine(params: {
  videoId: string;
  index: number;
  expectedText: string;
  text: string;
}): Promise<TranscriptSegment> {
  const res = await fetch('/api/transcripts/line', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new LineEditRequestError(data.error || 'Failed to save the subtitle', data.code);
  for (const lookup of data.lookups as WordLookup[]) emitLookupsChange({ type: 'updated', lookup });
  return data.segment as TranscriptSegment;
}
