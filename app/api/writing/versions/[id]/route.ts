import { NextResponse } from 'next/server';
import { deleteLastVersion, saveVersionBody } from '@/lib/db/writing';
import { writingErrorResponse } from '../../errors';

type Params = { params: Promise<{ id: string }> };

/** PUT { body }: saves what was written (autosave). */
export async function PUT(request: Request, { params }: Params) {
  try {
    const body = (await request.json()) as { body?: unknown };
    return NextResponse.json({ updatedAt: await saveVersionBody((await params).id, body.body) });
  } catch (error) {
    return writingErrorResponse(error);
  }
}

/** DELETE: removes the topic's last version (never its only one). */
export async function DELETE(_request: Request, { params }: Params) {
  try {
    await deleteLastVersion((await params).id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return writingErrorResponse(error);
  }
}
