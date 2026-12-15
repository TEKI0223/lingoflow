import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { chineseRuns, countWords } from '@/lib/writing/text';

describe('writing text', () => {
  test('counts English words, keeping contractions and hyphens whole', () => {
    assert.equal(countWords("I don't like well-known places, 2 of them."), 8);
    assert.equal(countWords('   '), 0);
  });

  test('Chinese does not count as words', () => {
    assert.equal(countWords('I felt 有点紧张 at first'), 4);
  });

  test('finds each stretch of Chinese', () => {
    assert.deepEqual(chineseRuns('I felt 有点紧张 at first, then 放松，自在 later.'), [
      '有点紧张',
      '放松，自在',
    ]);
    assert.deepEqual(chineseRuns('All English.'), []);
  });
});
