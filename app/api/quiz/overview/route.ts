import { NextResponse } from 'next/server';
import { LookupAuthError } from '@/lib/db/lookups';
import { getQuizOverview } from '@/lib/db/quiz-history';

/** GET: overall quiz progress and the latest answers. */
export async function GET() {
  try {
    return NextResponse.json(await getQuizOverview());
  } catch (error) {
    if (error instanceof LookupAuthError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    console.error('[Quiz API] Error:', error);
    return NextResponse.json({ error: 'Failed to load the quiz' }, { status: 500 });
  }
}
