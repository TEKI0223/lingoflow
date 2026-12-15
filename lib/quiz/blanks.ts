import { normalizeToken, type SelectedToken } from '@/lib/utils/subtitle-tokens';

/** A word of the quiz sentence: shown as is, or a blank the learner types. */
export type QuizWord =
  | { text: string; blank: false }
  | { text: string; blank: true; answer: string };

const EDGE_PUNCT = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u;

/**
 * The sentence of an example with the looked-up words blanked. Positions count words from the
 * first line of the selection, which is where the sentence starts; words on later lines are found
 * by their text, after the previous blank. Punctuation around a word stays visible.
 */
export function blankSentence(sentence: string, tokens: SelectedToken[]): QuizWord[] {
  const words = sentence.split(/\s+/).filter(Boolean);
  const blanks = new Set<number>();
  const firstLine = tokens[0]?.s;
  let from = 0;
  for (const token of tokens) {
    const wanted = normalizeToken(token.t);
    let index = -1;
    if (token.s === firstLine && normalizeToken(words[token.w] ?? '') === wanted) index = token.w;
    else {
      for (let i = from; i < words.length; i++) {
        if (!blanks.has(i) && normalizeToken(words[i]) === wanted) {
          index = i;
          break;
        }
      }
    }
    if (index < 0) continue;
    blanks.add(index);
    from = index + 1;
  }
  const out: QuizWord[] = [];
  words.forEach((word, i) => {
    if (!blanks.has(i)) {
      out.push({ text: word, blank: false });
      return;
    }
    const [, before, core, after] = word.match(EDGE_PUNCT) ?? ['', '', word, ''];
    if (before) out.push({ text: before, blank: false });
    out.push({ text: core, blank: true, answer: core });
    if (after) out.push({ text: after, blank: false });
  });
  return out;
}

/** Whether a typed word matches (case and punctuation ignored). */
export function isRightSpelling(typed: string, answer: string): boolean {
  return normalizeToken(typed.trim()) === normalizeToken(answer) && typed.trim() !== '';
}

/** Where a question answered "forgot" comes back in the same round: after this many others. */
export const REPEAT_AFTER = 3;

/** The queue with a question put back `after` places later (at the end if the queue is shorter). */
export function requeue<T>(queue: T[], item: T, after = REPEAT_AFTER): T[] {
  const at = Math.min(after, queue.length);
  return [...queue.slice(0, at), item, ...queue.slice(at)];
}
