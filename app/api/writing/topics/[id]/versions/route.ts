import { NextResponse } from 'next/server';
import { addVersion } from '@/lib/db/writing';
import { writingErrorResponse } from '../../../errors';

/** POST { copyLast }: a new version after the last, empty or a copy of the last. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = (await request.json()) as { copyLast?: unknown };
    return NextResponse.json({
      version: await addVersion((await params).id, body.copyLast === true),
    });
  } catch (error) {
    return writingErrorResponse(error);
  }
}
