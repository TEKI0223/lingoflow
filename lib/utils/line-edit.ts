import { getWordTokens, normalizeToken, type SelectedToken } from '@/lib/utils/subtitle-tokens';

/** Longest line a subtitle edit may produce. */
export const MAX_LINE_LENGTH = 500;

/** Collapses whitespace in edited subtitle text. */
export function cleanLineText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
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

  // Longest common subsequence table, filled from the end.
  const lcs = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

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
