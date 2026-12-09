import { NextResponse } from 'next/server';
import { ResegmentError, resegmentYouTubeTranscript } from '@/lib/db/resegment';

const STATUS: Record<string, number> = {
  unauthorized: 401,
  not_found: 404,
  unsupported: 400,
  no_word_timings: 422,
};

/** Re-cut a YouTube transcript into sentences from per-word timings. */
export async function POST(request: Request) {
  let videoId: unknown;
  try {
    ({ videoId } = await request.json());
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (typeof videoId !== 'string' || !videoId) {
    return NextResponse.json({ error: 'videoId is required' }, { status: 400 });
  }

  try {
    const result = await resegmentYouTubeTranscript(videoId);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ResegmentError) {
      return NextResponse.json(
        { error: error.code, code: error.code },
        { status: STATUS[error.code] },
      );
    }
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('[Transcript Resegment] Failed:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
