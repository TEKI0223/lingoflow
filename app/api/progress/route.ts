import { NextResponse } from 'next/server';
import { saveProgress } from '@/lib/db/progress';

/**
 * POST { videoId, position, duration? }: where the current user is in a video (by its external
 * id). Sent every few seconds while watching, and with sendBeacon when the page is left.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      videoId?: unknown;
      position?: unknown;
      duration?: unknown;
    };
    const position = Number(body.position);
    if (typeof body.videoId !== 'string' || !Number.isFinite(position) || position < 0) {
      return NextResponse.json({ error: 'videoId and position are required' }, { status: 400 });
    }
    const duration = Number(body.duration);
    await saveProgress(
      body.videoId,
      position,
      Number.isFinite(duration) && duration > 0 ? duration : null,
    );
    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('[Progress API] Error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
