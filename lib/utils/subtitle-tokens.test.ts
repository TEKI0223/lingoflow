import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  attachTokenText,
  buildSelectionText,
  expandRange,
  isAdjacent,
  parsePositions,
  resolveTokenPositions,
} from '@/lib/utils/subtitle-tokens';
import type { TranscriptSegment } from '@/types/transcript';

const seg = (text: string, start: number, end: number): TranscriptSegment => ({
  text,
  start_time: start,
  end_time: end,
});

const segments = [
  seg('Hello there, my  friend.', 0, 2),
  seg("Let's set the scene", 2, 4),
  seg('for tonight.', 4, 5),
];

describe('parsePositions', () => {
  test('accepts valid {s, w} lists', () => {
    assert.deepEqual(parsePositions([{ s: 1, w: 0 }], 30), [{ s: 1, w: 0 }]);
  });
  test('rejects empty, too long, negative or non-integer input', () => {
    assert.equal(parsePositions([], 30), null);
    assert.equal(parsePositions('x', 30), null);
    assert.equal(
      parsePositions(
        [
          { s: 0, w: 0 },
          { s: 0, w: 1 },
        ],
        1,
      ),
      null,
    );
    assert.equal(parsePositions([{ s: -1, w: 0 }], 30), null);
    assert.equal(parsePositions([{ s: 0.5, w: 0 }], 30), null);
    assert.equal(parsePositions([null], 30), null);
  });
});

describe('attachTokenText', () => {
  test('sorts, de-duplicates and ignores repeated whitespace when counting words', () => {
    assert.deepEqual(
      attachTokenText(segments, [
        { s: 0, w: 3 },
        { s: 0, w: 2 },
        { s: 0, w: 3 },
      ]),
      [
        { s: 0, w: 2, t: 'my' },
        { s: 0, w: 3, t: 'friend.' },
      ],
    );
  });
  test('returns null for a position outside the transcript', () => {
    assert.equal(attachTokenText(segments, [{ s: 0, w: 4 }]), null);
    assert.equal(attachTokenText(segments, [{ s: 9, w: 0 }]), null);
  });
});

describe('ranges and adjacency', () => {
  test('expandRange crosses segments in either direction', () => {
    assert.deepEqual(expandRange(segments, { s: 2, w: 0 }, { s: 1, w: 2 }), [
      { s: 1, w: 2 },
      { s: 1, w: 3 },
      { s: 2, w: 0 },
    ]);
  });
  test('isAdjacent knows the last word of a line is next to the first of the following one', () => {
    assert.equal(isAdjacent(segments, { s: 1, w: 3 }, { s: 2, w: 0 }), true);
    assert.equal(isAdjacent(segments, { s: 1, w: 2 }, { s: 2, w: 0 }), false);
    assert.equal(isAdjacent(segments, { s: 1, w: 1 }, { s: 1, w: 2 }), true);
  });
  test('buildSelectionText trims punctuation and marks gaps', () => {
    const tokens = attachTokenText(segments, [
      { s: 1, w: 1 },
      { s: 1, w: 2 },
      { s: 1, w: 3 },
    ])!;
    assert.equal(buildSelectionText(segments, tokens), 'set the scene');
    const gapped = attachTokenText(segments, [
      { s: 0, w: 0 },
      { s: 0, w: 3 },
    ])!;
    assert.equal(buildSelectionText(segments, gapped), 'Hello … friend');
  });
});

describe('resolveTokenPositions', () => {
  const saved = [
    { s: 1, w: 1, t: 'set' },
    { s: 1, w: 2, t: 'the' },
    { s: 1, w: 3, t: 'scene' },
  ];
  test('keeps positions that still match', () => {
    assert.equal(resolveTokenPositions(segments, saved, { start: 2, end: 4 }), saved);
  });
  test('finds a contiguous selection again after the subtitles were re-cut', () => {
    const recut = [
      seg('Hello there, my friend. We will', 0, 3),
      seg('set the scene for tonight.', 3, 5),
    ];
    assert.deepEqual(resolveTokenPositions(recut, saved, { start: 2, end: 4 }), [
      { s: 1, w: 0, t: 'set' },
      { s: 1, w: 1, t: 'the' },
      { s: 1, w: 2, t: 'scene' },
    ]);
  });
  test('gives up on discontiguous selections that no longer match', () => {
    const recut = [seg('totally different words here', 0, 5)];
    assert.equal(resolveTokenPositions(recut, [saved[0], saved[2]], { start: 0, end: 5 }), null);
  });
});
