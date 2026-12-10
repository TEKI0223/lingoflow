import { NextResponse } from 'next/server';
import { getLatestClaudeQuota } from '@/lib/ai/claude-cli';

/** The Claude subscription's usage as of the last CLI call (no new call is made). */
export function GET() {
  return NextResponse.json({ quota: getLatestClaudeQuota() });
}
