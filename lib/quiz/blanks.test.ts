import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { blankSentence, isRightSpelling, requeue } from '@/lib/quiz/blanks';

const shown = (words: ReturnType<typeof blankSentence>) =>
  words.map((w) => (w.blank ? `[${w.answer}]` : w.text)).join(' ');

describe('blankSentence', () => {
  test('blanks the selected words, keeping punctuation visible', () => {
    const words = blankSentence("It's like we've come full circle, isn't it?", [
      { s: 9, w: 3, t: 'come' },
      { s: 9, w: 4, t: 'full' },
      { s: 9, w: 5, t: 'circle,' },
    ]);
    assert.equal(shown(words), "It's like we've [come] [full] [circle] , isn't it?");
  });

  test('finds words on a later line by their text', () => {
    const words = blankSentence('we need to take that into account now', [
      { s: 1, w: 3, t: 'take' },
      { s: 2, w: 2, t: 'account' },
    ]);
    assert.equal(shown(words), 'we need to [take] that into [account] now');
  });

  test('falls back to the text when the position no longer matches', () => {
    const words = blankSentence('so the play was foul play', [{ s: 0, w: 1, t: 'play' }]);
    assert.equal(shown(words), 'so the [play] was foul play');
  });
});

test('isRightSpelling ignores case and punctuation, not an empty answer', () => {
  assert.ok(isRightSpelling(' Circle ', 'circle'));
  assert.ok(!isRightSpelling('circel', 'circle'));
  assert.ok(!isRightSpelling('', ''));
});

test('requeue puts a question back a few places later', () => {
  assert.deepEqual(requeue(['b', 'c', 'd', 'e'], 'a'), ['b', 'c', 'd', 'a', 'e']);
  assert.deepEqual(requeue(['b'], 'a'), ['b', 'a']);
});
