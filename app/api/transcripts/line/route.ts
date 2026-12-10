import { NextResponse } from 'next/server';
import { editTranscriptLine, LineEditError } from '@/lib/db/transcript-lines';

const STATUS = { unauthorized: 401, not_found: 404, conflict: 409, invalid: 400 } as const;

/** Edit the text of one subtitle line: `{ videoId, index, expectedText, text }`. */
export async function PATCH(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const { videoId, index, expectedText, text } = body;
  if (
    typeof videoId !== 'string' ||
    !videoId ||
    !Number.isInteger(index) ||
    (index as number) < 0 ||
    typeof expectedText !== 'string' ||
    typeof text !== 'string'
  ) {
    return NextResponse.json(
      { error: 'videoId, index, expectedText and text are required' },
      { status: 400 },
    );
  }

  try {
    const result = await editTranscriptLine({
      videoExtId: videoId,
      index: index as number,
      expectedText,
      text,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof LineEditError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: STATUS[err.code] },
      );
    }
    console.error('[API: transcript line] Failed to edit line:', err);
    return NextResponse.json({ error: 'Failed to save the subtitle' }, { status: 500 });
  }
}
