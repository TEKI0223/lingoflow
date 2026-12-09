import { NextResponse } from 'next/server';
import { listLookupsForVideo } from '@/lib/db/lookups';

export async function GET(request: Request) {
  const videoId = new URL(request.url).searchParams.get('videoId');
  if (!videoId) {
    return NextResponse.json({ error: 'videoId is required' }, { status: 400 });
  }
  const lookups = await listLookupsForVideo(videoId);
  return NextResponse.json({ lookups });
}
