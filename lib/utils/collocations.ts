/** A common expression built on a looked-up word, e.g. "a formidable opponent". */
export interface Collocation {
  /** The English expression. */
  phrase: string;
  /** What it means, in the learner's language (may be empty when added by hand). */
  meaning: string;
}

/** Most collocations kept on one lookup (the AI is asked for at most 3). */
export const MAX_COLLOCATIONS = 8;
const MAX_PHRASE_LENGTH = 120;
const MAX_MEANING_LENGTH = 200;

function squash(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Compares phrases without case, curly apostrophes, extra spaces or trailing punctuation. */
export function collocationKey(phrase: string): string {
  return squash(phrase)
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[.,;!?。，；！？]+$/u, '');
}

/** Collocations from the AI or the client, cleaned: no empty phrases, no repeats, capped. */
export function cleanCollocations(raw: unknown, max = MAX_COLLOCATIONS): Collocation[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Collocation[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const { phrase, meaning } = item as Record<string, unknown>;
    if (typeof phrase !== 'string') continue;
    const p = squash(phrase).slice(0, MAX_PHRASE_LENGTH);
    const key = collocationKey(p);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      phrase: p,
      meaning: typeof meaning === 'string' ? squash(meaning).slice(0, MAX_MEANING_LENGTH) : '',
    });
    if (out.length >= max) break;
  }
  return out;
}

/** Collocations from several lookups as one list, first occurrence of each phrase kept. */
export function mergeCollocations(lists: Collocation[][]): Collocation[] {
  const seen = new Set<string>();
  const out: Collocation[] = [];
  for (const list of lists) {
    for (const c of list) {
      const key = collocationKey(c.phrase);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(c);
    }
  }
  return out;
}

const LINE_SEPARATOR = ' — ';
// Between phrase and meaning when typed: a dash with spaces, an em/en dash, or a colon.
const TYPED_SEPARATOR = /\s+-\s+|\s*[—–]\s*|\s*[:：]\s*/;

/** One collocation per line, "phrase — meaning", for editing as text. */
export function formatCollocationLines(list: Collocation[]): string {
  return list
    .map((c) => (c.meaning ? `${c.phrase}${LINE_SEPARATOR}${c.meaning}` : c.phrase))
    .join('\n');
}

/** Reads the edited lines back; a line without a separator is a phrase with no meaning. */
export function parseCollocationLines(text: string): Collocation[] {
  const items = text.split('\n').map((line) => {
    const match = TYPED_SEPARATOR.exec(line);
    if (!match) return { phrase: line, meaning: '' };
    return {
      phrase: line.slice(0, match.index),
      meaning: line.slice(match.index + match[0].length),
    };
  });
  return cleanCollocations(items);
}
