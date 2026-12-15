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

const WORD = /[a-z0-9]+(?:['’-][a-z0-9]+)*/gi;

/** Lowercase words of a text, apostrophes and hyphens inside a word kept. */
export function wordsOf(text: string): string[] {
  return [...text.matchAll(WORD)].map((m) => m[0].toLowerCase().replace(/’/g, "'"));
}

/** The words of a text with where each starts and ends. */
function wordSpans(text: string): { word: string; start: number; end: number }[] {
  return [...text.matchAll(WORD)].map((m) => ({
    word: m[0].toLowerCase().replace(/’/g, "'"),
    start: m.index,
    end: m.index + m[0].length,
  }));
}

type LemmasOf = (word: string) => string[];

function forms(word: string, lemmasOf: LemmasOf): Set<string> {
  return new Set([word, ...lemmasOf(word)]);
}

function sameWord(a: Set<string>, b: Set<string>): boolean {
  for (const form of a) if (b.has(form)) return true;
  return false;
}

/**
 * Where `pattern` (forms per word, null for a placeholder) appears in `body` from word `start`:
 * the index after its last word, or -1.
 */
function matchEnd(
  body: Set<string>[],
  pattern: (Set<string> | null)[],
  start: number,
  p = 0,
): number {
  if (p === pattern.length) return start;
  const want = pattern[p];
  if (want === null) {
    for (let skip = 1; skip <= 3 && start + skip <= body.length; skip++) {
      const end = matchEnd(body, pattern, start + skip, p + 1);
      if (end >= 0) return end;
    }
    return -1;
  }
  return start < body.length && sameWord(body[start], want)
    ? matchEnd(body, pattern, start + 1, p + 1)
    : -1;
}

/** A text prepared for finding expressions in it (word forms worked out once). */
export interface PreparedText {
  spans: { start: number; end: number }[];
  forms: Set<string>[];
}

export function prepareText(body: string, lemmasOf: LemmasOf): PreparedText {
  const spans = wordSpans(body);
  return { spans, forms: spans.map((s) => forms(s.word, lemmasOf)) };
}

/**
 * Where an expression first appears in the text, in any word form ("pitched a tent" for "pitch a
 * tent"): character offsets, or null. `lemmasOf` gives a word's possible base forms.
 */
export function findExpression(
  text: PreparedText,
  expression: string,
  lemmasOf: LemmasOf,
): { start: number; end: number } | null {
  const pattern = wordsOf(expression).map((w) => (PLACEHOLDERS.has(w) ? null : forms(w, lemmasOf)));
  while (pattern[0] === null) pattern.shift();
  while (pattern.at(-1) === null) pattern.pop();
  if (pattern.length === 0) return null;
  for (let i = 0; i < text.forms.length; i++) {
    const end = matchEnd(text.forms, pattern, i);
    if (end >= 0) return { start: text.spans[i].start, end: text.spans[end - 1].end };
  }
  return null;
}

/** Indexes of the word bank items whose expression appears in the text, in any word form. */
export function findUsedItems(body: string, items: WordBankItem[], lemmasOf: LemmasOf): number[] {
  const text = prepareText(body, lemmasOf);
  return items.flatMap((item, index) =>
    findExpression(text, item.expression, lemmasOf) ? [index] : [],
  );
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
