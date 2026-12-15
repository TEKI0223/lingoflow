import { NextResponse } from 'next/server';
import { AI_FEATURE_DISABLED_ERROR } from '@/lib/ai/features';
import { LookupAuthError } from '@/lib/db/lookups';
import { WritingError } from '@/lib/db/writing';

/** The JSON error response of the writing routes. */
export function writingErrorResponse(error: unknown) {
  if (error instanceof LookupAuthError) {
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
  if (error instanceof WritingError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  const message = error instanceof Error ? error.message : 'Internal server error';
  console.error('[Writing API] Error:', message);
  return NextResponse.json({ error: message }, { status: 500 });
}

export function writingDisabledResponse() {
  return NextResponse.json(
    { error: AI_FEATURE_DISABLED_ERROR, code: AI_FEATURE_DISABLED_ERROR },
    { status: 403 },
  );
}
