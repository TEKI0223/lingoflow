import { NextResponse } from 'next/server';
import { listLookupEntrySenses, LookupAuthError } from '@/lib/db/lookups';

type RouteContext = { params: Promise<{ id: string }> };

/** The senses of the lookup's entry, to move the lookup to another one. */
export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    return NextResponse.json({ senses: await listLookupEntrySenses(id) });
  } catch (error) {
    if (error instanceof LookupAuthError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : 'Internal server error';
    return NextResponse.json(
      { error: message },
      { status: message === 'Lookup not found' ? 404 : 500 },
    );
  }
}
