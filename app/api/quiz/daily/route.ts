import { NextResponse } from 'next/server';
import { LookupAuthError } from '@/lib/db/lookups';
import { claimDailyQuiz, listQuizItems } from '@/lib/db/quiz';

/** Questions for the quiz shown on the first play of the day. */
const DAILY_QUESTIONS = 3;

/**
 * POST on pressing play: on the first play of the day, a few questions (and the day is marked);
 * later the same day, none.
 */
export async function POST() {
  try {
    const items = (await claimDailyQuiz()) ? await listQuizItems(DAILY_QUESTIONS) : [];
    return NextResponse.json({ items });
  } catch (error) {
    if (error instanceof LookupAuthError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    console.error('[Quiz API] Error:', error);
    return NextResponse.json({ error: 'Failed to load the quiz' }, { status: 500 });
  }
}
