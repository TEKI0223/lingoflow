import { replaceLineWords } from '@/lib/utils/line-edit';
import { getWordTokens, normalizeToken, type TokenPosition } from '@/lib/utils/subtitle-tokens';
import type { TranscriptSegment } from '@/types/transcript';

/** A likely transcription error the AI noticed while looking a word up. */
export interface SubtitleFix {
  /** The wrong words, as they appear in the subtitle line. */
  wrong: string;
  /** What was actually said. */
  correct: string;
}

/** Most words a suggested fix may cover. */
export const MAX_FIX_WORDS = 8;

const OUTER_PUNCTUATION = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

/** Words compared without case or punctuation (empty tokens dropped). */
function normalizedWords(text: string): string[] {
  return getWordTokens(text).map(normalizeToken).filter(Boolean);
}

/**
 * The AI's suggestion cleaned up, or null when there is none worth showing: empty, too long, or
 * only a case/punctuation difference.
 */
export function cleanSubtitleFix(wrong: unknown, correct: unknown): SubtitleFix | null {
  if (typeof wrong !== 'string' || typeof correct !== 'string') return null;
  const w = wrong.replace(/\s+/g, ' ').trim();
  const c = correct.replace(/\s+/g, ' ').trim();
  const wn = normalizedWords(w);
  const cn = normalizedWords(c);
  if (wn.length === 0 || cn.length === 0) return null;
  if (wn.length > MAX_FIX_WORDS || cn.length > MAX_FIX_WORDS * 2) return null;
  if (wn.join(' ') === cn.join(' ')) return null;
  return { wrong: w, correct: c };
}

/**
 * Where the wrong words are in the lookup's line(s): the run of words (compared without case or
 * punctuation) nearest to the lookup's first word. Null when they are not there (any more).
 */
export function locateSubtitleFix(
  segments: TranscriptSegment[],
  tokens: TokenPosition[],
  wrong: string,
): { s: number; from: number; to: number } | null {
  const target = normalizedWords(wrong);
  if (target.length === 0 || tokens.length === 0) return null;
  const first = tokens[0];
  const last = tokens[tokens.length - 1];

  let best: { s: number; from: number; to: number; distance: number } | null = null;
  for (let s = first.s; s <= last.s; s++) {
    const words = getWordTokens(segments[s]?.text ?? '').map(normalizeToken);
    for (let from = 0; from + target.length <= words.length; from++) {
      if (!target.every((word, k) => words[from + k] === word)) continue;
      const distance =
        Math.abs(s - first.s) * 1000 + Math.abs(from - (s === first.s ? first.w : 0));
      if (!best || distance < best.distance) {
        best = { s, from, to: from + target.length - 1, distance };
      }
    }
  }
  return best && { s: best.s, from: best.from, to: best.to };
}

/** The line with the wrong words (`from`..`to`) replaced, keeping the punctuation around them. */
export function applySubtitleFix(text: string, from: number, to: number, correct: string): string {
  return replaceLineWords(text, from, to, correct.replace(OUTER_PUNCTUATION, '')).text;
}
