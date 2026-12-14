import { NextResponse } from 'next/server';
import { deleteSenseEvent } from '@/lib/db/sense-events';
import { senseErrorResponse } from '../../senses/errors';

type RouteContext = { params: Promise<{ id: string }> };

/** Takes a familiarity event back. */
export async function DELETE(_request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    await deleteSenseEvent(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return senseErrorResponse(error);
  }
}
