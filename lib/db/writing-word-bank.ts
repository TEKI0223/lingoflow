import 'server-only';

import { nowIso, queryOne, run } from '@/lib/db/client';
import { requireUserId } from '@/lib/db/lookups';
import { loadQuizCandidates } from '@/lib/db/quiz';
import { WritingError } from '@/lib/db/writing';
import { suggestWordBank } from '@/lib/ai/writing';
import { senseRef } from '@/lib/dictionary/senses';
import { getLemmaCandidates } from '@/lib/lexicon/lemma';
import {
  cleanWordBank,
  findUsedItems,
  MAX_WORD_BANK_ITEMS,
  type WordBankSense,
} from '@/lib/writing/word-bank';
import type { WordBank } from '@/types/writing';

/** Most senses offered to the AI, the least known first (about 25 tokens each). */
const MAX_OFFERED_SENSES = 400;
const MAX_DEFINITION_LENGTH = 120;

/** Which word bank items the text uses (any word form). */
export function usedItems(body: string, bank: WordBank | null): number[] {
  return bank ? findUsedItems(body, bank.items, getLemmaCandidates) : [];
}

/**
 * Asks the AI for a word bank for the topic's newest version and saves it there (replacing one
 * made before). The learner's senses go along, the least known first.
 */
export async function generateWordBank(versionId: string): Promise<WordBank> {
  const userId = await requireUserId();
  const version = await queryOne<{
    topic_id: string;
    number: number;
    title: string;
    brief: string;
    last: number;
  }>(
    `SELECT v.topic_id, v.number, t.title, t.brief,
            (SELECT MAX(number) FROM user_writing_versions WHERE topic_id = v.topic_id) AS last
     FROM user_writing_versions v JOIN user_writing_topics t ON t.id = v.topic_id
     WHERE v.id = ? AND t.user_id = ?`,
    [versionId, userId],
  );
  if (!version) throw new WritingError('Version not found', 404);
  if (Number(version.number) !== Number(version.last)) {
    throw new WritingError('Only the newest version gets a word bank', 400);
  }
  const previous = await queryOne<{ body: string }>(
    'SELECT body FROM user_writing_versions WHERE topic_id = ? AND number = ?',
    [version.topic_id, Number(version.number) - 1],
  );

  const candidates = (await loadQuizCandidates(userId))
    .sort((a, b) => a.score - b.score)
    .slice(0, MAX_OFFERED_SENSES);
  const senses = new Map<string, WordBankSense>();
  const senseLines = candidates.map((c, i) => {
    const ref = senseRef(i);
    const definition = c.sense.definition.trim().slice(0, MAX_DEFINITION_LENGTH);
    senses.set(ref, { id: c.id, expression: c.sense.expression, definition });
    return `[${ref}] ${c.sense.expression}: ${definition}`;
  });

  const raw = await suggestWordBank({
    title: version.title,
    brief: version.brief,
    previousBody: previous?.body ?? '',
    senseLines,
    maxItems: MAX_WORD_BANK_ITEMS,
  });
  const bank = cleanWordBank(raw, senses, nowIso());
  if (bank.items.length === 0) throw new Error('The model returned no word bank');
  await run('UPDATE user_writing_versions SET word_bank = ? WHERE id = ?', [
    JSON.stringify(bank),
    versionId,
  ]);
  return bank;
}
