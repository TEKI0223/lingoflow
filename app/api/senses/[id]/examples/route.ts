import { NextResponse } from 'next/server';
import { addSenseExample } from '@/lib/db/sense-events';
import { parsePositions } from '@/lib/utils/subtitle-tokens';
import { MAX_SELECTION_WORDS } from '@/lib/utils/selection-context';
import { senseErrorResponse } from '../../errors';

type RouteContext = { params: Promise<{ id: string }> };

/** POST { videoId, positions, eventId? }: saves the selected words as an example of the sense. */
export async function POST(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const body = (await request.json()) as {
      videoId?: unknown;
      positions?: unknown;
      eventId?: unknown;
    };
    const positions = parsePositions(body.positions, MAX_SELECTION_WORDS);
    if (typeof body.videoId !== 'string' || !positions) {
      return NextResponse.json({ error: 'videoId and positions are required' }, { status: 400 });
    }
    const lookup = await addSenseExample({
      senseId: id,
      videoExtId: body.videoId,
      positions,
      eventId: typeof body.eventId === 'string' ? body.eventId : null,
    });
    return NextResponse.json({ lookup });
  } catch (error) {
    return senseErrorResponse(error);
  }
}
