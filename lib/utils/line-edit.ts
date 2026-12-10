import { getWordTokens, normalizeToken, type SelectedToken } from '@/lib/utils/subtitle-tokens';

/** Longest line a subtitle edit may produce. */
export const MAX_LINE_LENGTH = 500;

/** Collapses whitespace in edited subtitle text. */
export function cleanLineText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Longest-common-subsequence lengths of every pair of suffixes of `a` and `b`. */
function lcsTable(a: string[], b: string[]): number[][] {
  const lcs = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  return lcs;
}

/**
 * Maps each word of a subtitle line before an edit to a word after it, or to null when the word
 * was removed. Unchanged words (compared without case or punctuation) keep their match; words in
 * a changed stretch map in order onto the replacement words, and when the replacement is shorter
 * the extra old words map onto its last word ("quin tilions" → "quintillions").
 */
export function alignLineWords(oldText: string, newText: string): (number | null)[] {
  const a = getWordTokens(oldText).map(normalizeToken);
  const b = getWordTokens(newText).map(normalizeToken);
  const lcs = lcsTable(a, b);

  const map: (number | null)[] = new Array(a.length).fill(null);
  // Old and new ranges since the last unchanged word.
  let gapA = 0;
  let gapB = 0;
  const fillGap = (endA: number, endB: number) => {
    const lenB = endB - gapB;
    for (let k = 0; gapA + k < endA; k++) {
      map[gapA + k] = lenB === 0 ? null : gapB + Math.min(k, lenB - 1);
    }
  };

  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      fillGap(i, j);
      map[i] = j;
      i++;
      j++;
      gapA = i;
      gapB = j;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  fillGap(a.length, b.length);
  return map;
}

/**
 * A saved selection's tokens after one of its lines (`segmentIndex`) was edited. Tokens on other
 * lines are unchanged. Returns null when every selected word on the edited line was removed.
 */
export function migrateLineTokens(
  tokens: SelectedToken[],
  segmentIndex: number,
  oldText: string,
  newText: string,
): SelectedToken[] | null {
  if (!tokens.some((tok) => tok.s === segmentIndex)) return tokens;
  const map = alignLineWords(oldText, newText);
  const newWords = getWordTokens(newText);
  const seen = new Set<number>();
  const out: SelectedToken[] = [];
  for (const tok of tokens) {
    if (tok.s !== segmentIndex) {
      out.push(tok);
      continue;
    }
    const w = map[tok.w];
    if (w === null || w === undefined || seen.has(w)) continue;
    seen.add(w);
    out.push({ s: tok.s, w, t: newWords[w] });
  }
  return out.some((tok) => tok.s === segmentIndex) ? out : null;
}

const LEADING_PUNCTUATION = /^[^\p{L}\p{N}]+/u;
const TRAILING_PUNCTUATION = /[^\p{L}\p{N}]+$/u;

/** Outer punctuation of words `from`..`to` of a line, and the text between it. */
function splitSelectedWords(text: string, from: number, to: number) {
  const words = getWordTokens(text).slice(from, to + 1);
  const joined = words.join(' ');
  const lead = joined.match(LEADING_PUNCTUATION)?.[0] ?? '';
  const rest = joined.slice(lead.length);
  const trail = rest.match(TRAILING_PUNCTUATION)?.[0] ?? '';
  return { lead, inner: rest.slice(0, rest.length - trail.length), trail };
}

/**
 * Words `from`..`to` of a subtitle line as text to edit, without the punctuation around them
 * ("Monday," → "Monday"), so typing a replacement keeps the line's punctuation.
 */
export function selectedWordsText(text: string, from: number, to: number): string {
  return splitSelectedWords(text, from, to).inner;
}

/**
 * The line with words `from`..`to` replaced by `replacement`, keeping the punctuation around
 * them. An empty replacement deletes the words, punctuation included.
 */
export function replaceLineWords(
  text: string,
  from: number,
  to: number,
  replacement: string,
): { text: string; wordCount: number } {
  const words = getWordTokens(text);
  const middle = cleanLineText(replacement);
  const { lead, trail } = splitSelectedWords(text, from, to);
  const inserted = middle ? `${lead}${middle}${trail}` : '';
  const next = cleanLineText(
    [...words.slice(0, from), inserted, ...words.slice(to + 1)].filter(Boolean).join(' '),
  );
  return { text: next, wordCount: getWordTokens(inserted).length };
}

/** Words `from`..`to` of an edited line that differ from the line's original text. */
export interface LineWordChange {
  from: number;
  to: number;
  /** What the original line had in their place ('' when the words were added). */
  original: string;
}

/**
 * The stretches of an edited line that differ from its original (exact words, so case and
 * punctuation changes count). Words that were only deleted are attached to the word before them
 * (or after, at the start), so every change covers at least one word of the current line.
 */
export function diffLineWords(originalText: string, currentText: string): LineWordChange[] {
  const a = getWordTokens(originalText);
  const b = getWordTokens(currentText);
  const lcs = lcsTable(a, b);

  const hunks: { a0: number; a1: number; b0: number; b1: number }[] = [];
  let i = 0;
  let j = 0;
  let gapA = 0;
  let gapB = 0;
  const closeGap = () => {
    if (i > gapA || j > gapB) hunks.push({ a0: gapA, a1: i, b0: gapB, b1: j });
  };
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      closeGap();
      i++;
      j++;
      gapA = i;
      gapB = j;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  i = a.length;
  j = b.length;
  closeGap();

  // Stretches are separated by unchanged words, so a deleted stretch's neighbour is unchanged,
  // unless the previous change already took it (a deletion at the start, attached to word 0).
  const changes: typeof hunks = [];
  for (const h of hunks) {
    const last = changes[changes.length - 1];
    if (h.b1 > h.b0 || b.length === 0) changes.push(h);
    else if (h.b0 === 0) changes.push({ a0: h.a0, a1: h.a1 + 1, b0: 0, b1: 1 });
    else if (last && last.b1 === h.b0) last.a1 = h.a1;
    else changes.push({ a0: h.a0 - 1, a1: h.a1, b0: h.b0 - 1, b1: h.b0 });
  }
  return changes.map((c) => ({
    from: c.b0,
    to: c.b1 - 1,
    original: a.slice(c.a0, c.a1).join(' '),
  }));
}

/** The change covering any of words `from`..`to`, if there is one. */
export function findLineChange(
  changes: LineWordChange[],
  from: number,
  to: number,
): LineWordChange | null {
  return changes.find((c) => c.from <= to && c.to >= from) ?? null;
}

/** The line with one change put back to the original words. */
export function restoreLineChange(currentText: string, change: LineWordChange): string {
  const words = getWordTokens(currentText);
  return [
    ...words.slice(0, change.from),
    ...getWordTokens(change.original),
    ...words.slice(change.to + 1),
  ].join(' ');
}
