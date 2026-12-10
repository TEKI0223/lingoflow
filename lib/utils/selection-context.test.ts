import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  alignExpression,
  describeSelection,
  MAX_LOOKUP_ITEMS,
  placeExpressions,
} from '@/lib/utils/selection-context';
import { attachTokenText, type TokenPosition } from '@/lib/utils/subtitle-tokens';
import type { TranscriptSegment } from '@/types/transcript';

const segments: TranscriptSegment[] = [
  { text: 'Good evening everyone.', start_time: 0, end_time: 2 },
  { text: 'Let me set the scene', start_time: 2, end_time: 4 },
  { text: 'for what happened next.', start_time: 4, end_time: 6 },
  { text: 'You should pick it up quickly.', start_time: 6, end_time: 8 },
];

const tokens = (positions: TokenPosition[]) => attachTokenText(segments, positions)!;
const words = (sel: { s: number; w: number }[] | null) => sel?.map((t) => `${t.s}:${t.w}`);

describe('describeSelection', () => {
  test('marks the selected words and takes times from the lines it spans', () => {
    const d = describeSelection(
      segments,
      tokens([
        { s: 1, w: 2 },
        { s: 1, w: 3 },
        { s: 1, w: 4 },
      ]),
    );
    assert.equal(d.selectedText, 'set the scene');
    assert.equal(d.sentence, 'Let me set the scene');
    assert.equal(d.markedSentence, 'Let me **set** **the** **scene**');
    assert.equal(d.startTime, 2);
    assert.equal(d.endTime, 4);
    assert.equal(d.contextBefore, 'Good evening everyone.');
    assert.match(d.contextAfter, /^for what happened next\. You should pick it up/);
  });
  test('a selection across lines joins those lines', () => {
    const d = describeSelection(
      segments,
      tokens([
        { s: 1, w: 4 },
        { s: 2, w: 0 },
      ]),
    );
    assert.equal(d.sentence, 'Let me set the scene for what happened next.');
    assert.equal(d.endTime, 6);
  });
});

describe('alignExpression', () => {
  test('extends a single word to the whole idiom', () => {
    const result = alignExpression(segments, tokens([{ s: 1, w: 2 }]), ['set the scene']);
    assert.deepEqual(words(result), ['1:2', '1:3', '1:4']);
  });
  test('allows a gap inside the expression (pick … up)', () => {
    const result = alignExpression(segments, tokens([{ s: 3, w: 2 }]), ['pick', 'up']);
    assert.deepEqual(words(result), ['3:2', '3:4']);
  });
  test('trims a selection that covers too much', () => {
    const sel = tokens([
      { s: 1, w: 1 },
      { s: 1, w: 2 },
      { s: 1, w: 3 },
      { s: 1, w: 4 },
    ]);
    assert.deepEqual(words(alignExpression(segments, sel, ['set the scene'])), [
      '1:2',
      '1:3',
      '1:4',
    ]);
  });
  test('returns null when the expression is already the selection', () => {
    const sel = tokens([
      { s: 1, w: 2 },
      { s: 1, w: 3 },
      { s: 1, w: 4 },
    ]);
    assert.equal(alignExpression(segments, sel, ['set', 'the', 'scene']), null);
  });
  test('returns null when the match shares no word with the selection', () => {
    assert.equal(alignExpression(segments, tokens([{ s: 0, w: 0 }]), ['pick it up']), null);
  });
  test('ignores case and punctuation', () => {
    const result = alignExpression(segments, tokens([{ s: 0, w: 1 }]), ['Good Evening']);
    assert.deepEqual(words(result), ['0:0', '0:1']);
  });
});

describe('placeExpressions', () => {
  const place = (sel: TokenPosition[], expressions: string[][]) =>
    placeExpressions(segments, tokens(sel), expressions).map((p) => words(p.tokens));

  test('one expression: the selection corrected to it', () => {
    assert.deepEqual(place([{ s: 1, w: 2 }], [['set the scene']]), [['1:2', '1:3', '1:4']]);
  });
  test('one expression the AI could not place keeps the selection', () => {
    assert.deepEqual(place([{ s: 1, w: 2 }], [['nonsense']]), [['1:2']]);
  });
  test('separate expressions each get their own words, in subtitle order', () => {
    const sel = [
      { s: 0, w: 1 },
      { s: 3, w: 2 },
    ];
    assert.deepEqual(place(sel, [['pick', 'up'], ['evening']]), [['0:1'], ['3:2', '3:4']]);
  });
  test('a contiguous selection can be split', () => {
    const sel = [
      { s: 3, w: 4 },
      { s: 3, w: 5 },
    ];
    assert.deepEqual(place(sel, [['up'], ['quickly']]), [['3:4'], ['3:5']]);
  });
  test('falls back to the selected words an unplaceable expression names', () => {
    const sel = [
      { s: 0, w: 0 },
      { s: 0, w: 1 },
    ];
    assert.deepEqual(place(sel, [['evening', 'nonsense'], ['nothing']]), [['0:1']]);
  });
  test('drops an expression overlapping an earlier one', () => {
    const sel = [
      { s: 1, w: 2 },
      { s: 1, w: 3 },
      { s: 1, w: 4 },
    ];
    assert.deepEqual(place(sel, [['set the scene'], ['scene']]), [['1:2', '1:3', '1:4']]);
  });
  test("keeps each expression's index", () => {
    const sel = [
      { s: 0, w: 1 },
      { s: 3, w: 2 },
    ];
    const placed = placeExpressions(segments, tokens(sel), [['pick', 'up'], ['evening']]);
    assert.deepEqual(
      placed.map((p) => p.index),
      [1, 0],
    );
  });
  test('never returns nothing, and at most MAX_LOOKUP_ITEMS', () => {
    assert.deepEqual(place([{ s: 0, w: 0 }], []), [['0:0']]);
    const sel = [0, 1, 2, 3, 4].map((w) => ({ s: 3, w }));
    const many = place(sel, [['you'], ['should'], ['pick'], ['it'], ['up']]);
    assert.equal(many.length, MAX_LOOKUP_ITEMS);
  });
});
