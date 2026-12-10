import { stripPunctuation } from '@/lib/utils/format';
import type { TranscriptSegment } from '@/types/transcript';

/**
 * Word-position helpers for subtitle selections. A word's position is its
 * segment index plus its index among the segment's non-whitespace tokens —
 * the same rule CC mode uses (`text.split(/(\s+)/)`), so positions agree
 * across modes and between client and server.
 */

export interface TokenPosition {
  /** Segment index. */
  s: number;
  /** Word index among the segment's non-whitespace tokens. */
  w: number;
}

export interface SelectedToken extends TokenPosition {
  /** The raw token text at that position when it was selected. */
  t: string;
}

export function splitSegmentTokens(text: string): string[] {
  return text.split(/(\s+)/);
}

export function getWordTokens(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

export function positionKey(s: number, w: number): string {
  return `${s}-${w}`;
}

export function comparePositions(a: TokenPosition, b: TokenPosition): number {
  return a.s - b.s || a.w - b.w;
}

export function normalizeToken(token: string): string {
  return stripPunctuation(token).toLowerCase();
}

/** Validates `{s, w}` positions from a request body. */
export function parsePositions(value: unknown, maxWords: number): TokenPosition[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > maxWords) return null;
  const out: TokenPosition[] = [];
  for (const item of value) {
    const { s, w } = (item ?? {}) as { s?: unknown; w?: unknown };
    if (!Number.isInteger(s) || !Number.isInteger(w) || (s as number) < 0 || (w as number) < 0) {
      return null;
    }
    out.push({ s: s as number, w: w as number });
  }
  return out;
}

/** All word positions from `a` to `b` inclusive (either order), across segments. */
export function expandRange(
  segments: TranscriptSegment[],
  a: TokenPosition,
  b: TokenPosition,
): TokenPosition[] {
  const [start, end] = comparePositions(a, b) <= 0 ? [a, b] : [b, a];
  const out: TokenPosition[] = [];
  for (let s = start.s; s <= end.s; s++) {
    const count = getWordTokens(segments[s]?.text ?? '').length;
    const from = s === start.s ? start.w : 0;
    const to = s === end.s ? end.w : count - 1;
    for (let w = from; w <= to && w < count; w++) out.push({ s, w });
  }
  return out;
}

/** Sorts, de-duplicates and attaches token text. Returns null if any position is out of range. */
export function attachTokenText(
  segments: TranscriptSegment[],
  positions: TokenPosition[],
): SelectedToken[] | null {
  const seen = new Set<string>();
  const out: SelectedToken[] = [];
  for (const pos of [...positions].sort(comparePositions)) {
    const key = positionKey(pos.s, pos.w);
    if (seen.has(key)) continue;
    seen.add(key);
    const token = getWordTokens(segments[pos.s]?.text ?? '')[pos.w];
    if (token === undefined) return null;
    out.push({ s: pos.s, w: pos.w, t: token });
  }
  return out;
}

/** True when `b` is the word right after `a` (possibly at the start of the next segment). */
export function isAdjacent(
  segments: TranscriptSegment[],
  a: TokenPosition,
  b: TokenPosition,
): boolean {
  if (a.s === b.s) return b.w === a.w + 1;
  if (b.s !== a.s + 1 || b.w !== 0) return false;
  return a.w === getWordTokens(segments[a.s]?.text ?? '').length - 1;
}

/** Display text for a selection: punctuation trimmed, gaps shown as "…". */
export function buildSelectionText(segments: TranscriptSegment[], tokens: SelectedToken[]): string {
  let text = '';
  tokens.forEach((tok, i) => {
    const word = stripPunctuation(tok.t) || tok.t;
    if (i === 0) text = word;
    else text += (isAdjacent(segments, tokens[i - 1], tok) ? ' ' : ' … ') + word;
  });
  return text;
}

function tokensMatch(segments: TranscriptSegment[], tokens: SelectedToken[]): boolean {
  return tokens.every(
    (tok) =>
      normalizeToken(getWordTokens(segments[tok.s]?.text ?? '')[tok.w] ?? '') ===
      normalizeToken(tok.t),
  );
}

/**
 * Re-finds a saved selection in the current transcript. Positions are used as-is
 * when the words still match; otherwise (e.g. after subtitles were re-enhanced
 * or re-uploaded) a contiguous selection is searched for near its saved time.
 */
export function resolveTokenPositions(
  segments: TranscriptSegment[],
  tokens: SelectedToken[],
  time: { start: number; end: number },
): SelectedToken[] | null {
  if (tokens.length === 0) return null;
  if (tokensMatch(segments, tokens)) return tokens;

  const contiguous = tokens.every((tok, i) => i === 0 || isAdjacent(segments, tokens[i - 1], tok));
  // Discontiguous selections can't be relocated reliably.
  if (!contiguous) return null;

  const wanted = tokens.map((tok) => normalizeToken(tok.t));
  const slack = 2;
  for (let s = 0; s < segments.length; s++) {
    const seg = segments[s];
    if (seg.end_time < time.start - slack || seg.start_time > time.end + slack) continue;

    // Flatten words from this segment onward so a match may cross into the next ones.
    const flat: TokenPosition[] = [];
    for (let k = s; k < segments.length && flat.length < wanted.length + 64; k++) {
      getWordTokens(segments[k].text).forEach((_, w) => flat.push({ s: k, w }));
    }
    const firstSegWords = getWordTokens(seg.text).length;
    for (let start = 0; start < firstSegWords; start++) {
      const window = flat.slice(start, start + wanted.length);
      if (window.length < wanted.length) break;
      const ok = window.every(
        (pos, i) => normalizeToken(getWordTokens(segments[pos.s].text)[pos.w] ?? '') === wanted[i],
      );
      if (ok) {
        return window.map((pos) => ({
          ...pos,
          t: getWordTokens(segments[pos.s].text)[pos.w],
        }));
      }
    }
  }
  return null;
}
