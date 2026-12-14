import { NextResponse } from 'next/server';
import { AI_FEATURE_DISABLED_ERROR, AI_FEATURES } from '@/lib/ai/features';
import { lookupSelection } from '@/lib/ai/lookup';
import { ClaudeCliError, getLatestClaudeQuota } from '@/lib/ai/claude-cli';
import {
  createLookup,
  getVideoLookupContext,
  LookupAuthError,
  previewLookup,
  senseCandidatesFor,
} from '@/lib/db/lookups';
import { attachTokenText, parsePositions } from '@/lib/utils/subtitle-tokens';
import { MAX_SELECTION_SEGMENT_SPAN, MAX_SELECTION_WORDS } from '@/lib/utils/selection-context';

/** Looks up selected subtitle words with AI and saves the results (or only returns one). */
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
      question?: unknown;
      /** true: explain the selection as one expression, never split it. */
      single?: unknown;
      /** false: return the result for comparison without saving it (re-query; always single). */
      save?: unknown;
    };

    if (typeof body.videoId !== 'string' || !body.videoId) {
      return NextResponse.json({ error: 'videoId is required' }, { status: 400 });
    }
    const positions = parsePositions(body.positions, MAX_SELECTION_WORDS);
    if (!positions) {
      return NextResponse.json(
        { error: `positions must be 1–${MAX_SELECTION_WORDS} {s, w} word positions` },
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
    if (tokens[tokens.length - 1].s - tokens[0].s >= MAX_SELECTION_SEGMENT_SPAN) {
      return NextResponse.json(
        { error: 'Selection spans too many subtitle lines' },
        { status: 400 },
      );
    }

    const preview = body.save === false;
    const results = await lookupSelection({
      segments: context.segments,
      tokens,
      videoTitle: context.title,
      channelName: context.channelName,
      locale: typeof body.locale === 'string' ? body.locale : 'zh',
      modelId: typeof body.modelId === 'string' ? body.modelId : undefined,
      question: typeof body.question === 'string' ? body.question : null,
      single: preview || body.single === true,
      senseCandidates: await senseCandidatesFor(tokens),
    });

    // The subscription's usage after this call, shown on the lookup card.
    const quota = getLatestClaudeQuota();
    if (preview) return NextResponse.json({ preview: previewLookup(results[0]), quota });
    // One saved lookup per expression the AI explained (several when it split the selection).
    const lookups = [];
    for (const result of results) {
      lookups.push(await createLookup({ context, tokens: result.tokens, result }));
    }
    return NextResponse.json({ lookups, quota });
  } catch (error) {
    if (error instanceof LookupAuthError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('[Lookup API] Error:', message);
    return NextResponse.json(
      { error: message, quota: getLatestClaudeQuota() },
      { status: error instanceof ClaudeCliError ? 502 : 500 },
    );
  }
}
