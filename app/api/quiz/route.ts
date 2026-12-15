import { NextResponse } from 'next/server';
import { LookupAuthError } from '@/lib/db/lookups';
import { listQuizItems } from '@/lib/db/quiz';

const MAX_LIMIT = 20;

/** GET ?limit=5&exclude=id,id: the next quiz questions, leaving out the senses already asked. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number(params.get('limit')) || 5));
  const exclude = (params.get('exclude') ?? '').split(',').filter(Boolean);
  try {
    return NextResponse.json({ items: await listQuizItems(limit, exclude) });
  } catch (error) {
    if (error instanceof LookupAuthError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    console.error('[Quiz API] Error:', error);
    return NextResponse.json({ error: 'Failed to load the quiz' }, { status: 500 });
  }
}
