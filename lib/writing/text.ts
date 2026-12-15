/** Counts shown under the writing editor. */

const CJK = /[㐀-鿿豈-﫿]/;

/** English words (letters and digits, with ' and - inside a word). */
export function countWords(text: string): number {
  return text.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length ?? 0;
}

/** Stretches of Chinese still in the text, e.g. words the writer did not know in English yet. */
export function chineseRuns(text: string): string[] {
  return text.match(new RegExp(`${CJK.source}(?:[\\s，、]*${CJK.source})*`, 'g')) ?? [];
}
