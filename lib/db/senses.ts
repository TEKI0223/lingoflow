import 'server-only';

import { newId, nowIso, parseJson, queryAll, queryOne, run, toJson } from '@/lib/db/client';
import { getLemmaCandidates } from '@/lib/lexicon/lemma';
import { pickSenseCandidates, type SenseCandidate } from '@/lib/dictionary/senses';
import { cleanCollocations, type Collocation } from '@/lib/utils/collocations';
import { normalizeToken, type SelectedToken } from '@/lib/utils/subtitle-tokens';
import type { EntrySense, LookupKind } from '@/types/lookup';

/**
 * Senses: entry (user_vocabulary) → sense → example (user_lookups.sense_id).
 * See wip/topics/2026-12-14-senses.md.
 */

const MAX_DEFINITION_LENGTH = 600;

/**
 * The learner's senses worth offering the AI for selected words: entries that are one of the
 * words (or its dictionary forms), then expressions built on them.
 */
export async function listSenseCandidates(
  userId: string,
  tokens: SelectedToken[],
): Promise<SenseCandidate[]> {
  const lemmas = new Set<string>();
  const words = tokens.map((tok) => normalizeToken(tok.t)).filter(Boolean);
  for (const word of words) {
    lemmas.add(word);
    for (const lemma of getLemmaCandidates(word)) lemmas.add(lemma);
  }
  // The selection as a whole, in case it is itself a saved expression.
  if (words.length > 1) lemmas.add(words.join(' '));

  const rows = await queryAll<{
    id: string;
    vocabulary_id: string;
    canonical_form: string;
    kind: LookupKind;
    components: string;
    part_of_speech: string | null;
    definition: string;
    examples: number;
  }>(
    `SELECT s.id, s.vocabulary_id, v.canonical_form, v.kind, v.components, s.part_of_speech,
            s.definition,
            (SELECT COUNT(*) FROM user_lookups l WHERE l.sense_id = s.id) AS examples
     FROM user_senses s JOIN user_vocabulary v ON v.id = s.vocabulary_id
     WHERE s.user_id = ?
     ORDER BY s.created_at`,
    [userId],
  );
  return pickSenseCandidates(
    rows.map((r) => ({
      id: r.id,
      vocabularyId: r.vocabulary_id,
      canonicalForm: r.canonical_form,
      kind: r.kind,
      components: parseJson<string[]>(r.components, []),
      partOfSpeech: r.part_of_speech,
      definition: r.definition,
      examples: Number(r.examples),
    })),
    lemmas,
  );
}

/** A new sense of an entry. */
export async function createSense(
  userId: string,
  vocabularyId: string,
  sense: {
    definition: string;
    partOfSpeech: string | null;
    collocations: Collocation[];
    source: 'ai' | 'user';
  },
): Promise<string> {
  const id = newId();
  await run(
    `INSERT INTO user_senses (id, user_id, vocabulary_id, part_of_speech, definition, collocations, source)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      vocabularyId,
      sense.partOfSpeech,
      sense.definition.trim().slice(0, MAX_DEFINITION_LENGTH),
      toJson(cleanCollocations(sense.collocations)),
      sense.source,
    ],
  );
  return id;
}

/** True if the sense is the user's and belongs to the entry. */
async function senseBelongsTo(userId: string, senseId: string, vocabularyId: string) {
  const row = await queryOne<{ id: string }>(
    'SELECT id FROM user_senses WHERE id = ? AND user_id = ? AND vocabulary_id = ?',
    [senseId, userId, vocabularyId],
  );
  return Boolean(row);
}

/**
 * The sense for an AI result filed under entry `vocabularyId`: the chosen existing sense if it
 * really belongs to that entry, else a new sense with the result's definition and collocations.
 */
export async function senseForResult(
  userId: string,
  vocabularyId: string,
  result: {
    senseId: string | null;
    senseDefinition: string;
    partOfSpeech: string | null;
    collocations: Collocation[];
  },
): Promise<string> {
  if (result.senseId && (await senseBelongsTo(userId, result.senseId, vocabularyId))) {
    return result.senseId;
  }
  return createSense(userId, vocabularyId, {
    definition: result.senseDefinition,
    partOfSpeech: result.partOfSpeech,
    collocations: result.collocations,
    source: 'ai',
  });
}

/**
 * The sense a lookup moves to when the user picks one: an existing sense of the same entry, or a
 * new empty one ('new') for the user to define.
 */
export async function senseChosenByUser(
  userId: string,
  vocabularyId: string,
  senseId: string,
  partOfSpeech: string | null,
): Promise<string> {
  if (senseId !== 'new') {
    if (!(await senseBelongsTo(userId, senseId, vocabularyId))) {
      throw new Error('That sense is not one of this entry');
    }
    return senseId;
  }
  return createSense(userId, vocabularyId, {
    definition: '',
    partOfSpeech,
    collocations: [],
    source: 'user',
  });
}

/** Edits a sense by hand (definition and/or collocations). */
export async function updateSense(
  userId: string,
  senseId: string,
  patch: { definition?: string; collocations?: Collocation[] },
): Promise<void> {
  const sets: string[] = ['updated_at = ?'];
  const args: (string | number)[] = [nowIso()];
  if (patch.definition !== undefined) {
    sets.push('definition = ?', 'user_edited = 1');
    args.push(patch.definition.trim().slice(0, MAX_DEFINITION_LENGTH));
  }
  if (patch.collocations !== undefined) {
    sets.push('collocations = ?');
    args.push(toJson(cleanCollocations(patch.collocations)) ?? '[]');
  }
  await run(`UPDATE user_senses SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`, [
    ...args,
    senseId,
    userId,
  ]);
}

/** The senses of an entry, oldest first, with how many lookups are examples of each. */
export async function listEntrySenses(userId: string, vocabularyId: string): Promise<EntrySense[]> {
  const rows = await queryAll<{
    id: string;
    definition: string;
    part_of_speech: string | null;
    examples: number;
  }>(
    `SELECT s.id, s.definition, s.part_of_speech,
            (SELECT COUNT(*) FROM user_lookups l WHERE l.sense_id = s.id) AS examples
     FROM user_senses s
     WHERE s.user_id = ? AND s.vocabulary_id = ?
     ORDER BY s.created_at`,
    [userId, vocabularyId],
  );
  return rows.map((r) => ({
    id: r.id,
    definition: r.definition,
    partOfSpeech: r.part_of_speech,
    examples: Number(r.examples),
  }));
}

/** Removes a sense no lookup is an example of any more (its events go with it). */
export async function deleteSenseIfOrphaned(userId: string, senseId: string): Promise<void> {
  await run(
    `DELETE FROM user_senses
     WHERE id = ? AND user_id = ?
       AND NOT EXISTS (SELECT 1 FROM user_lookups WHERE sense_id = ?)`,
    [senseId, userId, senseId],
  );
}
