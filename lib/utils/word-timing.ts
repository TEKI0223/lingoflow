import type { StoredWord, TimedWord, TranscriptSegment } from '../../types/transcript';

/**
 * Word-timed subtitles: parse YouTube's json3 caption format (which carries a
 * start time for every word of an ASR track) and cut the word stream into
 * sentence-sized, non-overlapping segments in code, with no AI involved.
 *
 * Kept free of path aliases and runtime imports so it can run anywhere
 * (server, client, or a plain Node script).
 */

// ── json3 parsing ────────────────────────────────────────────────────────

interface Json3Seg {
  utf8?: string;
  tOffsetMs?: number;
}

interface Json3Event {
  tStartMs?: number;
  dDurationMs?: number;
  segs?: Json3Seg[];
}

/** A word is assumed to last at most this long when the next word starts later. */
const MAX_WORD_SECONDS = 1.0;
const NON_SPEECH_RE = /^\[[^\]]*[a-z][^\]]*\]$/i; // [Music], [laughter], [clears throat]

/**
 * Turn a json3 caption document into timed words. Each seg's time is the
 * event start plus its offset; a seg holding several words (manual captions)
 * spreads them evenly until the next seg. Non-speech tags such as [Music] are
 * dropped. Returns [] if the document has no usable words.
 */
export function parseJson3Words(doc: unknown): TimedWord[] {
  const events = (doc as { events?: Json3Event[] } | null)?.events;
  if (!Array.isArray(events)) return [];

  // Flatten to timed chunks first so each chunk knows when the next begins.
  const chunks: { text: string; start: number; eventEnd: number }[] = [];
  for (const ev of events) {
    if (!Array.isArray(ev.segs) || typeof ev.tStartMs !== 'number') continue;
    const eventEnd = (ev.tStartMs + (ev.dDurationMs ?? 0)) / 1000;
    for (const seg of ev.segs) {
      const text = (seg.utf8 ?? '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      chunks.push({ text, start: (ev.tStartMs + (seg.tOffsetMs ?? 0)) / 1000, eventEnd });
    }
  }
  chunks.sort((a, b) => a.start - b.start);

  const words: TimedWord[] = [];
  chunks.forEach((chunk, i) => {
    if (NON_SPEECH_RE.test(chunk.text)) return;
    const next = chunks[i + 1];
    const limit = Math.max(
      chunk.start,
      Math.min(next ? next.start : chunk.eventEnd, chunk.eventEnd),
    );
    const parts = chunk.text.split(' ');
    const step = parts.length > 1 ? (limit - chunk.start) / parts.length : 0;
    parts.forEach((text, k) => {
      const start = chunk.start + step * k;
      words.push({ text, start: round(start), end: round(start) });
    });
  });

  // A word ends when the next one starts, capped so long pauses stay visible.
  for (let i = 0; i < words.length; i++) {
    const next = words[i + 1];
    const cap = words[i].start + MAX_WORD_SECONDS;
    words[i].end = round(next ? Math.min(next.start, cap) : cap);
  }
  return words;
}

function round(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}

export function encodeWords(words: TimedWord[]): StoredWord[] {
  return words.map((w) => [w.text, Math.round(w.start * 1000), Math.round(w.end * 1000)]);
}

export function decodeWords(stored: unknown): TimedWord[] {
  if (!Array.isArray(stored)) return [];
  return stored
    .filter((w): w is StoredWord => Array.isArray(w) && typeof w[0] === 'string')
    .map(([text, s, e]) => ({ text, start: s / 1000, end: e / 1000 }));
}

// ── Segmentation ─────────────────────────────────────────────────────────

export interface SegmentOptions {
  /** Split sentences longer than this many words. */
  maxWords: number;
  /** Split sentences longer than this many seconds. */
  maxSeconds: number;
  /** Never leave a piece shorter than this when splitting a long sentence. */
  minWords: number;
}

export const DEFAULT_SEGMENT_OPTIONS: SegmentOptions = {
  maxWords: 22,
  maxSeconds: 9,
  minWords: 4,
};

const SENTENCE_END_RE = /[.!?…]["'”’)\]]*$/;
const CLAUSE_END_RE = /[,;:—–]["'”’)\]]*$|^-+$/;
const ABBREVIATIONS = new Set([
  'mr.',
  'mrs.',
  'ms.',
  'dr.',
  'prof.',
  'st.',
  'vs.',
  'e.g.',
  'i.e.',
  'jr.',
  'sr.',
  'no.',
  'approx.',
]);
// Words a long sentence can be split in front of.
const SPLIT_BEFORE = new Set([
  'and',
  'but',
  'so',
  'because',
  'cause',
  "'cause",
  'which',
  'when',
  'if',
  'or',
  'while',
  'although',
  'though',
  'whereas',
  'then',
  'where',
  'who',
  'until',
  'unless',
]);

function endsSentence(word: string): boolean {
  if (!SENTENCE_END_RE.test(word)) return false;
  const lower = word.toLowerCase();
  if (ABBREVIATIONS.has(lower)) return false;
  return !/^[a-z]\.$/i.test(word); // initials like "J."
}

function gapAfter(words: TimedWord[], i: number): number {
  const next = words[i + 1];
  return next ? Math.max(0, next.start - words[i].end) : 0;
}

/** True if the track has real punctuation (recent YouTube ASR does). */
export function hasPunctuation(words: TimedWord[]): boolean {
  if (words.length < 50) return words.some((w) => SENTENCE_END_RE.test(w.text));
  const ends = words.filter((w) => SENTENCE_END_RE.test(w.text)).length;
  return ends / words.length > 1 / 60;
}

/**
 * Cut a word stream into subtitle segments:
 *  1. break at sentence-ending punctuation (or at long pauses when the track
 *     has no punctuation);
 *  2. split sentences that are too long at the best point (comma, pause,
 *     conjunction, close to the middle);
 *  3. glue stray fragments onto a neighbour.
 * Every segment's times come straight from its first and last word.
 */
export function segmentWords(
  words: TimedWord[],
  options: Partial<SegmentOptions> = {},
): TranscriptSegment[] {
  const opts = { ...DEFAULT_SEGMENT_OPTIONS, ...options };
  if (words.length === 0) return [];

  const punctuated = hasPunctuation(words);
  const hardPause = punctuated ? 2.0 : 0.8;

  // 1. Sentences as [start, end] word ranges (end inclusive).
  const sentences: [number, number][] = [];
  let from = 0;
  for (let i = 0; i < words.length; i++) {
    const last = i === words.length - 1;
    if (last || (punctuated && endsSentence(words[i].text)) || gapAfter(words, i) >= hardPause) {
      sentences.push([from, i]);
      from = i + 1;
    }
  }

  // 2. Split long sentences.
  const pieces: [number, number][] = [];
  const tooLong = (a: number, b: number) =>
    b - a + 1 > opts.maxWords || words[b].end - words[a].start > opts.maxSeconds;
  const split = (a: number, b: number) => {
    const n = b - a + 1;
    if (!tooLong(a, b) || n < opts.minWords * 2) {
      pieces.push([a, b]);
      return;
    }
    let best = -1;
    let bestScore = -Infinity;
    for (let i = a + opts.minWords - 1; i <= b - opts.minWords; i++) {
      const word = words[i].text;
      const next = words[i + 1].text.toLowerCase().replace(/[^a-z']/g, '');
      let score = 0;
      if (endsSentence(word)) score += 4;
      else if (CLAUSE_END_RE.test(word)) score += 3;
      if (SPLIT_BEFORE.has(next)) score += 2;
      score += Math.min(gapAfter(words, i), 1.5) * 4;
      score -= (Math.abs(i - a + 1 - n / 2) / n) * 3;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    split(a, best);
    split(best + 1, b);
  };
  sentences.forEach(([a, b]) => split(a, b));

  // 3. Merge fragments (< 3 words, no sentence end) into a neighbour when the
  // result still fits, preferring the following piece.
  const merged: [number, number][] = [];
  for (let k = 0; k < pieces.length; k++) {
    const [a, b] = pieces[k];
    const fragment = b - a + 1 < 3 && !endsSentence(words[b].text);
    const next = pieces[k + 1];
    if (fragment && next && gapAfter(words, b) < 1 && !tooLong(a, next[1])) {
      pieces[k + 1] = [a, next[1]];
      continue;
    }
    const prev = merged[merged.length - 1];
    if (fragment && prev && gapAfter(words, prev[1]) < 1 && !tooLong(prev[0], b)) {
      prev[1] = b;
      continue;
    }
    merged.push([a, b]);
  }

  return merged.map(([a, b], k) => {
    // Give very short segments at least 0.3s, without running into the next one.
    const nextStart = k + 1 < merged.length ? words[merged[k + 1][0]].start : Infinity;
    const minEnd = Math.min(words[a].start + 0.3, nextStart);
    return {
      text: words
        .slice(a, b + 1)
        .map((w) => w.text)
        .join(' '),
      start_time: words[a].start,
      end_time: round(Math.max(words[b].end, minEnd)),
    };
  });
}
