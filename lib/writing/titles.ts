/** Rules for writing-topic titles: one topic per title, compared loosely. */

export const MAX_TITLE_LENGTH = 120;
export const MAX_BRIEF_LENGTH = 4000;

/** A title as stored: one line, single spaces, at most MAX_TITLE_LENGTH characters. */
export function cleanTitle(title: unknown): string {
  if (typeof title !== 'string') return '';
  return title.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_LENGTH).trim();
}

/** What makes two titles the same: case, spacing and punctuation at the ends do not count. */
export function titleKey(title: string): string {
  return cleanTitle(title)
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

/** A stand-in title when the AI cannot give one: the overview's first line. */
export function fallbackTitle(brief: string): string {
  const firstLine = brief.split('\n').find((line) => line.trim()) ?? '';
  return cleanTitle(firstLine) || 'Untitled';
}

/** `title`, or with " (2)", " (3)"… added until it is not one of `taken` (title keys). */
export function freeTitle(title: string, taken: Set<string>): string {
  if (!taken.has(titleKey(title))) return title;
  for (let n = 2; ; n++) {
    const candidate = `${title} (${n})`;
    if (!taken.has(titleKey(candidate))) return candidate;
  }
}
