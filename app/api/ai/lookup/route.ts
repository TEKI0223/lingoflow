import { NextResponse } from 'next/server';
import { AI_FEATURE_DISABLED_ERROR, AI_FEATURES } from '@/lib/ai/features';
import { lookupSelection } from '@/lib/ai/lookup';
import { ClaudeCliError } from '@/lib/ai/claude-cli';
import { createLookup, getVideoLookupContext, LookupAuthError } from '@/lib/db/lookups';
import { attachTokenText, type TokenPosition } from '@/lib/utils/subtitle-tokens';

const MAX_WORDS = 30;
const MAX_SEGMENT_SPAN = 4;

function parsePositions(value: unknown): TokenPosition[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_WORDS) return null;
  const out: TokenPosition[] = [];
  for (const item of value) {
    const { s, w } = (item ?? {}) as { s?: unknown; w?: unknown };
    if (!Number.isInteger(s) || !Number.isInteger(w) || (s as number) < 0 || (w as number) < 0) {
      return null;
    }
    out.push({ s: s as number, w: w as number });
  }
  return out;
}

/** Looks up selected subtitle words with AI and saves the result. */
export async function POST(request: Request) {
  if (!AI_FEATURES.lookup) {
    return NextResponse.json(
      { error: AI_FEATURE_DISABLED_ERROR, code: AI_FEATURE_DISABLED_ERROR },
      { status: 403 },
    );
  }
  try {
    const body = (await request.json()) as {
      videoId?: unknown;
      positions?: unknown;
      locale?: unknown;
      modelId?: unknown;
    };

    if (typeof body.videoId !== 'string' || !body.videoId) {
      return NextResponse.json({ error: 'videoId is required' }, { status: 400 });
    }
    const positions = parsePositions(body.positions);
    if (!positions) {
      return NextResponse.json(
        { error: `positions must be 1–${MAX_WORDS} {s, w} word positions` },
        { status: 400 },
      );
    }

    const context = await getVideoLookupContext(body.videoId);
    if (!context || context.segments.length === 0) {
      return NextResponse.json({ error: 'No transcript found for this video' }, { status: 404 });
    }

    const tokens = attachTokenText(context.segments, positions);
    if (!tokens) {
      return NextResponse.json(
        { error: 'Selection does not match the saved transcript. Reload the page and try again.' },
        { status: 409 },
      );
    }
    if (tokens[tokens.length - 1].s - tokens[0].s >= MAX_SEGMENT_SPAN) {
      return NextResponse.json(
        { error: 'Selection spans too many subtitle lines' },
        { status: 400 },
      );
    }

    const result = await lookupSelection({
      segments: context.segments,
      tokens,
      videoTitle: context.title,
      channelName: context.channelName,
      locale: typeof body.locale === 'string' ? body.locale : 'zh',
      modelId: typeof body.modelId === 'string' ? body.modelId : undefined,
    });

    const lookup = await createLookup({ context, tokens, result });
    return NextResponse.json({ lookup });
  } catch (error) {
    if (error instanceof LookupAuthError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('[Lookup API] Error:', message);
    return NextResponse.json(
      { error: message },
      { status: error instanceof ClaudeCliError ? 502 : 500 },
    );
  }
}
