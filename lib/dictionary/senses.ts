import { isFunctionWord, normalizeText, type DictionaryEntry } from '@/lib/dictionary/entries';
import type { DictionaryLookup, LookupKind } from '@/types/lookup';

/**
 * Senses of the learner's entries offered to the AI on a lookup, so the same meaning is filed
 * under the same sense (wip/topics/2026-12-14-senses.md).
 */
export interface SenseCandidate {
  id: string;
  vocabularyId: string;
  canonicalForm: string;
  kind: LookupKind;
  components: string[];
  partOfSpeech: string | null;
  definition: string;
  /** Lookups that are examples of it. */
  examples: number;
}

/** Most senses sent with one lookup. */
export const MAX_SENSE_CANDIDATES = 20;

/**
 * The senses worth offering for a selection whose words could be any of `lemmas` (each word, and
 * its dictionary forms): first the entries that are one of those words, then the multi-word
 * expressions built on one of them (function words do not count), at most `max`.
 */
export function pickSenseCandidates(
  senses: SenseCandidate[],
  lemmas: Iterable<string>,
  max = MAX_SENSE_CANDIDATES,
): SenseCandidate[] {
  const words = new Set([...lemmas].map((w) => normalizeText(w)).filter(Boolean));
  const content = new Set([...words].filter((w) => !w.includes(' ') && !isFunctionWord(w)));
  const exact: SenseCandidate[] = [];
  const containing: SenseCandidate[] = [];
  for (const sense of senses) {
    const key = normalizeText(sense.canonicalForm);
    if (words.has(key)) exact.push(sense);
    else if (
      key.includes(' ') &&
      (sense.components.some((c) => content.has(normalizeText(c))) ||
        key.split(' ').some((w) => content.has(w)))
    ) {
      containing.push(sense);
    }
  }
  return [...exact, ...containing].slice(0, max);
}

/** The reference the AI uses for the n-th candidate (0-based): "S1", "S2", … */
export function senseRef(index: number): string {
  return `S${index + 1}`;
}

/** The candidates as prompt lines: `[S1] run (verb): to move quickly on foot.` */
export function formatSenseCandidates(candidates: SenseCandidate[]): string[] {
  return candidates.map((c, i) => {
    const pos = c.partOfSpeech ? ` (${c.partOfSpeech})` : '';
    const definition = c.definition.trim() || '(no definition written yet)';
    return `[${senseRef(i)}] ${c.canonicalForm}${pos}: ${definition}`;
  });
}

/**
 * The candidate the AI chose for an item, if it is one of the offered senses and belongs to the
 * item's own expression; otherwise null (the item gets a new sense rather than a wrong one).
 */
export function resolveSenseRef(
  ref: string | null | undefined,
  canonicalForm: string,
  candidates: SenseCandidate[],
): SenseCandidate | null {
  const match = /^S(\d+)$/i.exec((ref ?? '').trim());
  if (!match) return null;
  const candidate = candidates[Number(match[1]) - 1];
  if (!candidate) return null;
  return normalizeText(candidate.canonicalForm) === normalizeText(canonicalForm) ? candidate : null;
}

/** One sense met before, with its examples, for the "looked up before" hint. */
export interface SenseSummary {
  /** Null for lookups made before senses (no events can be recorded on them). */
  senseId: string | null;
  canonicalForm: string;
  definition: string;
  partOfSpeech: string | null;
  /** Newest first. */
  examples: DictionaryLookup[];
}

/**
 * The senses of some entries, from their lookups (leaving out `excludeId`), the sense met most
 * recently first. A lookup with no sense is a sense of its own.
 */
export function summarizeSenses(entries: DictionaryEntry[], excludeId?: string): SenseSummary[] {
  const bySense = new Map<string, SenseSummary>();
  for (const entry of entries) {
    for (const lookup of entry.occurrences) {
      if (lookup.id === excludeId) continue;
      const key = lookup.sense ? `sense:${lookup.sense.id}` : `lookup:${lookup.id}`;
      const summary = bySense.get(key);
      if (summary) summary.examples.push(lookup);
      else
        bySense.set(key, {
          senseId: lookup.sense?.id ?? null,
          canonicalForm: entry.canonicalForm,
          definition: lookup.sense?.definition ?? '',
          partOfSpeech: lookup.sense?.partOfSpeech ?? lookup.partOfSpeech,
          examples: [lookup],
        });
    }
  }
  const out = [...bySense.values()];
  for (const s of out) s.examples.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return out.sort((a, b) => b.examples[0].createdAt.localeCompare(a.examples[0].createdAt));
}
