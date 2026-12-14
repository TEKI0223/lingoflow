import { NextResponse } from 'next/server';
import { recordSenseEvent } from '@/lib/db/sense-events';
import { senseErrorResponse } from '../../errors';
import { parsePositions } from '@/lib/utils/subtitle-tokens';
import { MAX_SELECTION_WORDS } from '@/lib/utils/selection-context';
import type { SenseEventKind } from '@/types/lookup';

type RouteContext = { params: Promise<{ id: string }> };

/** POST { kind: 'forgot' | 'remembered', videoId?, positions? }: records a familiarity event. */
export async function POST(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const body = (await request.json()) as {
      kind?: unknown;
      videoId?: unknown;
      positions?: unknown;
    };
    const eventId = await recordSenseEvent({
      senseId: id,
      kind: body.kind as SenseEventKind,
      videoExtId: typeof body.videoId === 'string' ? body.videoId : null,
      positions: parsePositions(body.positions, MAX_SELECTION_WORDS),
    });
    return NextResponse.json({ id: eventId });
  } catch (error) {
    return senseErrorResponse(error);
  }
}
