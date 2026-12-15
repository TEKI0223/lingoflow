import { NextResponse } from 'next/server';
import { recordQuizAnswer } from '@/lib/db/quiz-history';
import { MAX_SELECTION_WORDS } from '@/lib/utils/selection-context';
import { parsePositions } from '@/lib/utils/subtitle-tokens';
import { senseErrorResponse } from '../../senses/errors';

/** POST { senseId, remembered, videoId?, positions? }: records a quiz answer. */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      senseId?: unknown;
      remembered?: unknown;
      videoId?: unknown;
      positions?: unknown;
    };
    if (typeof body.senseId !== 'string' || typeof body.remembered !== 'boolean') {
      return NextResponse.json({ error: 'senseId and remembered are required' }, { status: 400 });
    }
    const id = await recordQuizAnswer({
      senseId: body.senseId,
      remembered: body.remembered,
      videoExtId: typeof body.videoId === 'string' ? body.videoId : null,
      positions: parsePositions(body.positions, MAX_SELECTION_WORDS),
    });
    return NextResponse.json({ id });
  } catch (error) {
    return senseErrorResponse(error);
  }
}
