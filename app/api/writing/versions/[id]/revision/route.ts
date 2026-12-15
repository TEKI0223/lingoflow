import { NextResponse } from 'next/server';
import { AI_FEATURES } from '@/lib/ai/features';
import { generateRevision, saveRevision } from '@/lib/db/writing-revision';
import { writingDisabledResponse, writingErrorResponse } from '../../../errors';

type Params = { params: Promise<{ id: string }> };

/** POST: the AI revises the newest version (one AI call); nothing in the text changes yet. */
export async function POST(_request: Request, { params }: Params) {
  if (!AI_FEATURES.writing) return writingDisabledResponse();
  try {
    return NextResponse.json({ revision: await generateRevision((await params).id) });
  } catch (error) {
    return writingErrorResponse(error);
  }
}

/** PUT { decisions: { [changeId]: 'accepted' | 'rejected' } }: saves the reviewed revision. */
export async function PUT(request: Request, { params }: Params) {
  try {
    const body = (await request.json()) as { decisions?: unknown };
    const decisions =
      body.decisions && typeof body.decisions === 'object'
        ? (body.decisions as Record<string, unknown>)
        : {};
    return NextResponse.json(await saveRevision((await params).id, decisions));
  } catch (error) {
    return writingErrorResponse(error);
  }
}
