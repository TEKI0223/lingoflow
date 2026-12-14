import { NextResponse } from 'next/server';
import { LookupAuthError } from '@/lib/db/lookups';
import { SenseEventError } from '@/lib/db/sense-events';

/** The JSON error response of the senses routes. */
export function senseErrorResponse(error: unknown) {
  if (error instanceof LookupAuthError) {
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
  const message = error instanceof Error ? error.message : 'Internal server error';
  console.error('[Senses API] Error:', message);
  return NextResponse.json(
    { error: message },
    { status: error instanceof SenseEventError ? 400 : 500 },
  );
}
