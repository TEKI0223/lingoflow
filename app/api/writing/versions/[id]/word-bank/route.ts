import { NextResponse } from 'next/server';
import { AI_FEATURES } from '@/lib/ai/features';
import { getVersionBody } from '@/lib/db/writing';
import { generateWordBank, usedItems } from '@/lib/db/writing-word-bank';
import { writingDisabledResponse, writingErrorResponse } from '../../../errors';

/** POST: a word bank from the AI for the topic's newest version (one AI call). */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!AI_FEATURES.writing) return writingDisabledResponse();
  try {
    const { id } = await params;
    const wordBank = await generateWordBank(id);
    return NextResponse.json({ wordBank, used: usedItems(await getVersionBody(id), wordBank) });
  } catch (error) {
    return writingErrorResponse(error);
  }
}
