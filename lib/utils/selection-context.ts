import {
  buildSelectionText,
  getWordTokens,
  normalizeToken,
  positionKey,
  splitSegmentTokens,
  type SelectedToken,
} from '@/lib/utils/subtitle-tokens';
import type { TranscriptSegment } from '@/types/transcript';

// Context gathered on each side of the selection: at least this many
// subtitle segments, extended until at least this many characters.
const CONTEXT_MIN_SEGMENTS = 2;
const CONTEXT_MIN_CHARS = 300;
const CONTEXT_MAX_SEGMENTS = 10;

/** A selection may span at most this many subtitle lines. */
export const MAX_SELECTION_SEGMENT_SPAN = 4;
/** And contain at most this many words. */
export const MAX_SELECTION_WORDS = 30;

export interface SelectionDescription {
  selectedText: string;
  /** Subtitle text of the lines the selection spans. */
  sentence: string;
  /** The same lines with the selected words wrapped in **bold**. */
  markedSentence: string;
  contextBefore: string;
  contextAfter: string;
  startTime: number;
  endTime: number;
}

function collectContext(segments: TranscriptSegment[], from: number, step: 1 | -1): string {
  const parts: string[] = [];
  let chars = 0;
  for (
    let s = from;
    s >= 0 && s < segments.length && parts.length < CONTEXT_MAX_SEGMENTS;
    s += step
  ) {
    if (parts.length >= CONTEXT_MIN_SEGMENTS && chars >= CONTEXT_MIN_CHARS) break;
    const text = segments[s].text.trim();
    if (!text) continue;
    parts.push(text);
    chars += text.length;
  }
  return (step === -1 ? parts.reverse() : parts).join(' ');
}

/** Everything about a selection that comes from the transcript alone (no AI). */
export function describeSelection(
  segments: TranscriptSegment[],
  tokens: SelectedToken[],
): SelectionDescription {
  const firstSeg = tokens[0].s;
  const lastSeg = tokens[tokens.length - 1].s;
  const selected = new Set(tokens.map((t) => positionKey(t.s, t.w)));
  const plain: string[] = [];
  const marked: string[] = [];
  for (let s = firstSeg; s <= lastSeg; s++) {
    const text = segments[s].text.trim();
    plain.push(text);
    let w = 0;
    marked.push(
      splitSegmentTokens(text)
        .map((tok) => {
          if (/^\s*$/.test(tok)) return tok;
          return selected.has(positionKey(s, w++)) ? `**${tok}**` : tok;
        })
        .join(''),
    );
  }
  return {
    selectedText: buildSelectionText(segments, tokens),
    sentence: plain.join(' '),
    markedSentence: marked.join(' '),
    contextBefore: collectContext(segments, firstSeg - 1, -1),
    contextAfter: collectContext(segments, lastSeg + 1, 1),
    startTime: segments[firstSeg].start_time,
    endTime: segments[lastSeg].end_time,
  };
}

/** Most words allowed between two words of one expression ("pick it up", "take … into account"). */
const MAX_EXPRESSION_GAP = 4;

/**
 * Finds the words of an expression (as the AI named them, in order) in the
 * subtitles around a selection, so the selection can be corrected to cover
 * the whole expression and nothing else. The match must share at least one
 * word with the selection; among several, the one sharing most words wins,
 * then the most compact. Returns null when there is no such match, or when
 * the match is the selection itself.
 */
export function alignExpression(
  segments: TranscriptSegment[],
  selection: SelectedToken[],
  expressionWords: string[],
): SelectedToken[] | null {
  const wanted = expressionWords
    .flatMap((w) => getWordTokens(w))
    .map(normalizeToken)
    .filter(Boolean);
  if (wanted.length === 0 || wanted.length > MAX_SELECTION_WORDS) return null;

  // Search the selected lines plus one line on each side.
  const from = Math.max(0, selection[0].s - 1);
  const to = Math.min(segments.length - 1, selection[selection.length - 1].s + 1);
  const flat: SelectedToken[] = [];
  for (let s = from; s <= to; s++) {
    getWordTokens(segments[s].text).forEach((t, w) => flat.push({ s, w, t }));
  }
  const norm = flat.map((tok) => normalizeToken(tok.t));
  const selectedKeys = new Set(selection.map((t) => positionKey(t.s, t.w)));

  let best: { idx: number[]; overlap: number; span: number } | null = null;
  const consider = (idx: number[]) => {
    const overlap = idx.filter((i) => selectedKeys.has(positionKey(flat[i].s, flat[i].w))).length;
    if (overlap === 0) return;
    const span = idx[idx.length - 1] - idx[0];
    if (!best || overlap > best.overlap || (overlap === best.overlap && span < best.span)) {
      best = { idx: [...idx], overlap, span };
    }
  };
  const search = (k: number, idx: number[]) => {
    if (k === wanted.length) return consider(idx);
    const start = k === 0 ? 0 : idx[k - 1] + 1;
    const end =
      k === 0 ? norm.length - 1 : Math.min(norm.length - 1, idx[k - 1] + 1 + MAX_EXPRESSION_GAP);
    for (let i = start; i <= end; i++) {
      if (norm[i] !== wanted[k]) continue;
      idx.push(i);
      search(k + 1, idx);
      idx.pop();
    }
  };
  search(0, []);

  const found = best as { idx: number[] } | null;
  if (!found) return null;
  const tokens = found.idx.map((i) => flat[i]);
  if (tokens[tokens.length - 1].s - tokens[0].s >= MAX_SELECTION_SEGMENT_SPAN) return null;
  const same =
    tokens.length === selection.length &&
    tokens.every((t, i) => t.s === selection[i].s && t.w === selection[i].w);
  return same ? null : tokens;
}
