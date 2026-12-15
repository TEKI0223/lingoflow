import { NextResponse } from 'next/server';
import { createTopic, listTopics } from '@/lib/db/writing';
import { writingErrorResponse } from '../errors';

export async function GET() {
  try {
    return NextResponse.json({ topics: await listTopics() });
  } catch (error) {
    return writingErrorResponse(error);
  }
}

/**
 * POST { brief, notDuplicate? }: a new topic with an English title from the AI, or
 * { duplicate: { id, title } } when the AI finds it is an existing topic.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { brief?: unknown; notDuplicate?: unknown };
    return NextResponse.json(await createTopic(body.brief, body.notDuplicate === true));
  } catch (error) {
    return writingErrorResponse(error);
  }
}
