import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  decodeWords,
  encodeWords,
  hasPunctuation,
  parseJson3Words,
  segmentWords,
} from '@/lib/utils/word-timing';
import type { TimedWord } from '@/types/transcript';

/** Words spoken one every 0.3 s, with optional pauses (seconds) before given indexes. */
function speak(text: string, pauses: Record<number, number> = {}): TimedWord[] {
  let t = 0;
  return text.split(' ').map((word, i) => {
    t += pauses[i] ?? 0;
    const w = { text: word, start: t, end: t + 0.3 };
    t += 0.3;
    return w;
  });
}

describe('parseJson3Words', () => {
  test('times each word from its event start plus offset and drops [Music]', () => {
    const words = parseJson3Words({
      events: [
        {
          tStartMs: 1000,
          dDurationMs: 2000,
          segs: [{ utf8: 'hello' }, { utf8: ' world', tOffsetMs: 400 }],
        },
        { tStartMs: 3000, dDurationMs: 1000, segs: [{ utf8: '[Music]' }] },
        { tStartMs: 4000, dDurationMs: 1000, segs: [{ utf8: '\n' }] },
      ],
    });
    assert.deepEqual(
      words.map((w) => [w.text, w.start]),
      [
        ['hello', 1],
        ['world', 1.4],
      ],
    );
    assert.equal(words[0].end, 1.4); // ends when the next word starts
  });
  test('spreads a multi-word seg evenly until the next seg', () => {
    const words = parseJson3Words({
      events: [
        { tStartMs: 0, dDurationMs: 4000, segs: [{ utf8: 'one two three four' }] },
        { tStartMs: 2000, dDurationMs: 1000, segs: [{ utf8: 'five' }] },
      ],
    });
    assert.deepEqual(
      words.map((w) => w.start),
      [0, 0.5, 1, 1.5, 2],
    );
  });
  test('returns [] for anything that is not a json3 document', () => {
    assert.deepEqual(parseJson3Words(null), []);
    assert.deepEqual(parseJson3Words({ events: 'x' }), []);
  });
});

test('encodeWords / decodeWords round-trip in milliseconds', () => {
  const words = [{ text: 'hi', start: 1.234, end: 1.5 }];
  assert.deepEqual(encodeWords(words), [['hi', 1234, 1500]]);
  assert.deepEqual(decodeWords(encodeWords(words)), words);
  assert.deepEqual(decodeWords('nope'), []);
});

describe('segmentWords', () => {
  test('cuts at sentence ends but not after abbreviations', () => {
    const segs = segmentWords(speak('I met Dr. Smith today. He was very kind to me.'));
    assert.deepEqual(
      segs.map((s) => s.text),
      ['I met Dr. Smith today.', 'He was very kind to me.'],
    );
  });
  test('segment times come from the first and last word', () => {
    const [first, second] = segmentWords(speak('This is the first one. And this is the second.'));
    assert.equal(first.start_time, 0);
    assert.equal(first.end_time, 1.5);
    assert.equal(second.start_time, 1.5);
  });
  test('without punctuation, long pauses end a segment', () => {
    const words = speak('so we went home then it started raining hard', { 4: 1.2 });
    assert.equal(hasPunctuation(words), false);
    assert.deepEqual(
      segmentWords(words).map((s) => s.text),
      ['so we went home', 'then it started raining hard'],
    );
  });
  test('splits a sentence that is too long, at a comma or conjunction near the middle', () => {
    const text =
      'We spent the whole morning walking around the old town looking at the shops, and then we sat down by the river for a long lunch together.';
    const segs = segmentWords(speak(text));
    assert.ok(segs.length >= 2);
    assert.ok(segs.every((s) => s.text.split(' ').length <= 22));
    assert.equal(segs[0].text.endsWith('shops,'), true);
    assert.equal(segs.map((s) => s.text).join(' '), text);
  });
  test('never drops or reorders words', () => {
    const text = 'Yes. No. Maybe so. Okay then, let us go and see what happens next week.';
    assert.equal(
      segmentWords(speak(text))
        .map((s) => s.text)
        .join(' '),
      text,
    );
  });
});
