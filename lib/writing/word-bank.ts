import type { WordBank, WordBankItem } from '@/types/writing';

/** The word bank: what the AI suggests before writing, and which of it the text uses. */

export const MAX_WORD_BANK_ITEMS = 15;

/** Words in an expression that stand for any one to three words ("make up one's mind"). */
const PLACEHOLDERS = new Set([
  "one's",
  'one’s',
  'someone',
  "someone's",
  'somebody',
  'something',
  'sb',
  'sth',
  'oneself',
]);

/** Lowercase words of a text, apostrophes and hyphens inside a word kept. */
export function wordsOf(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+(?:['’-][a-z0-9]+)*/g) ?? []).map((w) =>
    w.replace(/’/g, "'"),
  );
}

type LemmasOf = (word: string) => string[];

function forms(word: string, lemmasOf: LemmasOf): Set<string> {
  return new Set([word, ...lemmasOf(word)]);
}

function sameWord(a: Set<string>, b: Set<string>): boolean {
  for (const form of a) if (b.has(form)) return true;
  return false;
}

/** Whether `pattern` (forms per word, null for a placeholder) appears in `body` from `start`. */
function matchesAt(
  body: Set<string>[],
  pattern: (Set<string> | null)[],
  start: number,
  p = 0,
): boolean {
  if (p === pattern.length) return true;
  const want = pattern[p];
  if (want === null) {
    for (let skip = 1; skip <= 3 && start + skip <= body.length; skip++) {
      if (matchesAt(body, pattern, start + skip, p + 1)) return true;
    }
    return false;
  }
  return (
    start < body.length && sameWord(body[start], want) && matchesAt(body, pattern, start + 1, p + 1)
  );
}

/**
 * Indexes of the items whose expression appears in the text, in any word form ("pitched a tent"
 * for "pitch a tent"). `lemmasOf` gives a word's possible base forms.
 */
export function findUsedItems(body: string, items: WordBankItem[], lemmasOf: LemmasOf): number[] {
  const text = wordsOf(body).map((w) => forms(w, lemmasOf));
  const used: number[] = [];
  items.forEach((item, index) => {
    const pattern = wordsOf(item.expression).map((w) =>
      PLACEHOLDERS.has(w) ? null : forms(w, lemmasOf),
    );
    while (pattern[0] === null) pattern.shift();
    while (pattern.at(-1) === null) pattern.pop();
    if (pattern.length === 0) return;
    for (let i = 0; i < text.length; i++) {
      if (matchesAt(text, pattern, i)) {
        used.push(index);
        return;
      }
    }
  });
  return used;
}

const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** A sense offered to the AI, by its reference ("S3"). */
export interface WordBankSense {
  id: string;
  expression: string;
  definition: string;
}

/**
 * The AI's word bank, checked: items need an expression and a meaning; a reference to one of the
 * learner's senses keeps that sense's own expression and definition; repeats are dropped.
 */
export function cleanWordBank(
  raw: unknown,
  senses: Map<string, WordBankSense>,
  generatedAt: string,
): WordBank {
  const list = Array.isArray(raw) ? raw : [];
  const items: WordBankItem[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const sense = senses.get(text(e.ref, 10).toUpperCase());
    const expression = sense?.expression ?? text(e.expression, 80);
    const meaning = text(e.meaning, 80);
    const key = wordsOf(expression).join(' ');
    if (!key || !meaning || seen.has(key)) continue;
    seen.add(key);
    items.push({
      expression,
      definition: sense?.definition ?? text(e.definition, 200),
      meaning,
      hint: text(e.hint, 120),
      senseId: sense?.id ?? null,
    });
    if (items.length === MAX_WORD_BANK_ITEMS) break;
  }
  return { generatedAt, items };
}

/** A stored word bank, or null when there is none or it cannot be read. */
export function parseWordBank(json: string | null): WordBank | null {
  if (!json) return null;
  try {
    const value = JSON.parse(json) as WordBank;
    return Array.isArray(value?.items) ? value : null;
  } catch {
    return null;
  }
}
