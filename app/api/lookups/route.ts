import { NextResponse } from 'next/server';
import { listAllLookups, listLookupsForVideo, LookupAuthError } from '@/lib/db/lookups';

/**
 * GET /api/lookups?videoId=… lists one video's lookups;
 * GET /api/lookups (no videoId) lists every lookup with its video (pocket dictionary).
 */
export async function GET(request: Request) {
  const videoId = new URL(request.url).searchParams.get('videoId');
  if (videoId) {
    const lookups = await listLookupsForVideo(videoId);
    return NextResponse.json({ lookups });
  }
  try {
    const lookups = await listAllLookups();
    return NextResponse.json({ lookups });
  } catch (error) {
    if (error instanceof LookupAuthError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('[Lookups API] Error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
