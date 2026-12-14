import { NextResponse } from 'next/server';
import { deleteLookup, LookupAuthError } from '@/lib/db/lookups';
import { replaceLookupResult, updateLookup } from '@/lib/db/lookup-edits';
import type { LookupEditPayload, LookupReplacement } from '@/types/lookup';

type RouteContext = { params: Promise<{ id: string }> };

function errorResponse(error: unknown) {
  if (error instanceof LookupAuthError) {
    return NextResponse.json({ error: error.message }, { status: 401 });
  }
  const message = error instanceof Error ? error.message : 'Internal server error';
  const status = message === 'Lookup not found' ? 404 : 400;
  console.error('[Lookups API] Error:', message);
  return NextResponse.json({ error: message }, { status });
}

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const body = (await request.json()) as LookupEditPayload & { replaceWith?: LookupReplacement };
    const lookup = body.replaceWith
      ? await replaceLookupResult(id, body.replaceWith)
      : await updateLookup(id, body);
    return NextResponse.json({ lookup });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    await deleteLookup(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return errorResponse(error);
  }
}
