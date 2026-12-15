import { NextResponse } from 'next/server';
import { AI_FEATURES } from '@/lib/ai/features';
import { regenerateTitle } from '@/lib/db/writing';
import { writingDisabledResponse, writingErrorResponse } from '../../../errors';

/** POST: a new English title from the topic's overview (one AI call). */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!AI_FEATURES.writing) return writingDisabledResponse();
  try {
    return NextResponse.json({ title: await regenerateTitle((await params).id) });
  } catch (error) {
    return writingErrorResponse(error);
  }
}
