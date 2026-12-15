import { NextResponse } from 'next/server';
import { deleteTopic, getTopic, updateTopic } from '@/lib/db/writing';
import { writingErrorResponse } from '../../errors';

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const topic = await getTopic((await params).id);
    if (!topic) return NextResponse.json({ error: 'Topic not found' }, { status: 404 });
    return NextResponse.json({ topic });
  } catch (error) {
    return writingErrorResponse(error);
  }
}

/** PATCH { title?, brief? }: a title already used by another topic is refused (409). */
export async function PATCH(request: Request, { params }: Params) {
  try {
    const body = (await request.json()) as { title?: unknown; brief?: unknown };
    return NextResponse.json(await updateTopic((await params).id, body));
  } catch (error) {
    return writingErrorResponse(error);
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    await deleteTopic((await params).id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return writingErrorResponse(error);
  }
}
