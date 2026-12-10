import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCenteredSubtitleRows, getCurrentLineIndex } from './subtitle-rows';

const segs = [0, 2, 4, 6, 8].map((t) => ({ start_time: t, end_time: t + 1.5, text: `line ${t}` }));

test('getCurrentLineIndex: the playing line, or the next one between lines', () => {
  assert.equal(getCurrentLineIndex(segs, 2, 4.5), 2);
  assert.equal(getCurrentLineIndex(segs, -1, 5.8), 3);
  assert.equal(getCurrentLineIndex(segs, -1, 99), 4);
});

test('getCurrentLineIndex: ↑/↓ offset stays inside the transcript', () => {
  assert.equal(getCurrentLineIndex(segs, 2, 4.5, -1), 1);
  assert.equal(getCurrentLineIndex(segs, 2, 4.5, -9), 0);
  assert.equal(getCurrentLineIndex(segs, 2, 4.5, 9), 4);
});

test('getCenteredSubtitleRows: three lines around the current one, clamped at the ends', () => {
  assert.deepEqual(
    getCenteredSubtitleRows(segs, 2, 4.5).map((r) => r.index),
    [1, 2, 3],
  );
  assert.deepEqual(
    getCenteredSubtitleRows(segs, 0, 0.5).map((r) => r.index),
    [0, 1, 2],
  );
  assert.deepEqual(
    getCenteredSubtitleRows(segs, 2, 4.5, 5).map((r) => r.index),
    [2, 3, 4],
  );
  assert.deepEqual(getCenteredSubtitleRows([], -1, 0), []);
});
