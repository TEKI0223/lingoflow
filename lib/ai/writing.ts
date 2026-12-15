import 'server-only';

import { generateAIJson } from '@/lib/ai/client';
import { cleanTitle } from '@/lib/writing/titles';

/** The writing page's AI calls use Sonnet (quality over speed; 12-15 decision). */
const WRITING_MODEL_ID = 'claude-cli-sonnet';

const TITLE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    duplicate_of: { type: 'string' },
  },
  required: ['title', 'duplicate_of'],
  additionalProperties: false,
};

export interface TopicTitleResult {
  title: string;
  /** The id of an existing topic that is the same topic, if any. */
  duplicateOf: string | null;
}

/**
 * One formal English title for a writing topic described in the learner's overview (often in
 * Chinese). Also says whether an existing topic is the same one, unless told it is not.
 */
export async function suggestTopicTitle(input: {
  brief: string;
  existing: { id: string; title: string }[];
  /** The learner said it is not one of the existing topics. */
  notDuplicate?: boolean;
}): Promise<TopicTitleResult> {
  const existingLines = input.existing.map((t) => `- [${t.id}] ${t.title}`).join('\n');
  const prompt = [
    'A learner of English keeps a set of writing topics and writes new versions of each over time.',
    'Here is their overview of a topic (it may be in Chinese, and may be a whole outline):',
    '',
    input.brief,
    '',
    'Give ONE formal English title for this topic: concise (usually 3 to 8 words), natural, in',
    'title case, describing the whole topic rather than one detail. No quotation marks.',
    '',
    input.existing.length
      ? input.notDuplicate
        ? `The learner says it is a different topic from these, so the title must clearly differ from them:\n${existingLines}`
        : `Their existing topics:\n${existingLines}\n\nIf the overview is really the same topic as one of these (the same subject told another way), put that topic's id (the text in brackets) in duplicate_of; otherwise leave duplicate_of empty. Different aspects of a subject are different topics.`
      : 'They have no topics yet; leave duplicate_of empty.',
  ].join('\n');
  const { data } = await generateAIJson<{ title?: unknown; duplicate_of?: unknown }>(prompt, {
    modelId: WRITING_MODEL_ID,
    schema: TITLE_SCHEMA,
  });
  const duplicateId = typeof data.duplicate_of === 'string' ? data.duplicate_of.trim() : '';
  const duplicate = input.notDuplicate
    ? undefined
    : input.existing.find((t) => t.id === duplicateId);
  return { title: cleanTitle(data.title), duplicateOf: duplicate?.id ?? null };
}
