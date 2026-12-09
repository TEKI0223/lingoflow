import { NextResponse } from 'next/server';
import { AI_FEATURE_DISABLED_ERROR, AI_FEATURES } from '@/lib/ai/features';
import { explainTextVocabulary } from '@/lib/ai/services';

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Internal server error';
}

export async function POST(request: Request) {
  if (!AI_FEATURES.explain) {
    return NextResponse.json(
      { error: AI_FEATURE_DISABLED_ERROR, code: AI_FEATURE_DISABLED_ERROR },
      { status: 403 },
    );
  }
  try {
    const { text, wordsToExplain, locale = 'zh', modelId } = await request.json();

    if (!text || typeof text !== 'string') {
      return NextResponse.json({ error: 'Text content is required' }, { status: 400 });
    }

    if (!Array.isArray(wordsToExplain) || wordsToExplain.length === 0) {
      return NextResponse.json(
        { error: 'wordsToExplain array is required and must not be empty' },
        { status: 400 },
      );
    }

    const definitions = await explainTextVocabulary(
      text,
      wordsToExplain,
      locale,
      typeof modelId === 'string' ? modelId : undefined,
    );
    return NextResponse.json({ definitions });
  } catch (error) {
    const message = getErrorMessage(error);
    console.error('[Explain API] Error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
