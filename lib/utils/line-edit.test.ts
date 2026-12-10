import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  alignLineWords,
  cleanLineText,
  migrateLineTokens,
  replaceLineWords,
  selectedWordsText,
} from '@/lib/utils/line-edit';

describe('cleanLineText', () => {
  test('collapses whitespace and trims', () => {
    assert.equal(cleanLineText('  a   b\n c '), 'a b c');
  });
});

describe('alignLineWords', () => {
  test('identical lines map one to one', () => {
    assert.deepEqual(alignLineWords('one two three', 'one two three'), [0, 1, 2]);
  });

  test('case and punctuation changes keep the match', () => {
    assert.deepEqual(alignLineWords('hello world', 'Hello, world.'), [0, 1]);
  });

  test('a replaced word maps onto its replacement', () => {
    assert.deepEqual(
      alignLineWords('about five quintilions of them', 'about five quintillions of them'),
      [0, 1, 2, 3, 4],
    );
  });

  test('two words merged into one both map onto it', () => {
    assert.deepEqual(alignLineWords('the quin tilions are', 'the quintillions are'), [0, 1, 1, 2]);
  });

  test('one word split into two maps onto the first', () => {
    assert.deepEqual(alignLineWords('a cannot b', 'a can not b'), [0, 1, 3]);
  });

  test('an inserted word shifts the words after it', () => {
    assert.deepEqual(alignLineWords('I went there', 'I really went there'), [0, 2, 3]);
  });

  test('a removed word maps to null', () => {
    assert.deepEqual(alignLineWords('I I went there', 'I went there'), [0, null, 1, 2]);
  });

  test('emptied line maps everything to null', () => {
    assert.deepEqual(alignLineWords('a b', ''), [null, null]);
  });
});

describe('migrateLineTokens', () => {
  const tok = (s: number, w: number, t: string) => ({ s, w, t });

  test('tokens on other lines are left alone', () => {
    const tokens = [tok(3, 1, 'x')];
    assert.equal(migrateLineTokens(tokens, 5, 'a b', 'a c b'), tokens);
  });

  test('a looked-up word that was corrected follows the correction', () => {
    assert.deepEqual(
      migrateLineTokens(
        [tok(2, 2, 'quintilions')],
        2,
        'five or quintilions',
        'five or quintillions',
      ),
      [tok(2, 2, 'quintillions')],
    );
  });

  test('positions shift when a word is inserted before the selection', () => {
    assert.deepEqual(
      migrateLineTokens(
        [tok(0, 1, 'set'), tok(0, 2, 'the')],
        0,
        'to set the scene',
        'just to set the scene',
      ),
      [tok(0, 2, 'set'), tok(0, 3, 'the')],
    );
  });

  test('a selection spanning two lines keeps its part on the other line', () => {
    assert.deepEqual(
      migrateLineTokens([tok(4, 3, 'pick'), tok(5, 0, 'up')], 4, 'and then we pick', 'and we pick'),
      [tok(4, 2, 'pick'), tok(5, 0, 'up')],
    );
  });

  test('merged words collapse into one token', () => {
    assert.deepEqual(
      migrateLineTokens(
        [tok(1, 1, 'quin'), tok(1, 2, 'tilions')],
        1,
        'the quin tilions',
        'the quintillions',
      ),
      [tok(1, 1, 'quintillions')],
    );
  });

  test('returns null when every selected word on the line was removed', () => {
    assert.equal(migrateLineTokens([tok(0, 1, 'um')], 0, 'so um yes', 'so yes'), null);
  });
});

describe('selectedWordsText', () => {
  test('drops the punctuation around the selected words', () => {
    assert.equal(selectedWordsText('Effectively their Monday, our driver', 2, 2), 'Monday');
    assert.equal(selectedWordsText('he said "hello there." and left', 2, 3), 'hello there');
  });

  test('keeps punctuation inside the selection', () => {
    assert.equal(selectedWordsText('first, second, third', 0, 1), 'first, second');
  });
});

describe('replaceLineWords', () => {
  test('replaces one word and keeps its punctuation', () => {
    assert.deepEqual(replaceLineWords('their Monday, our driver', 1, 1, 'Tuesday'), {
      text: 'their Tuesday, our driver',
      wordCount: 1,
    });
  });

  test('replaces a phrase with a different number of words', () => {
    assert.deepEqual(replaceLineWords('about five quin tilions of them', 2, 3, 'quintillions'), {
      text: 'about five quintillions of them',
      wordCount: 1,
    });
    assert.deepEqual(replaceLineWords('we gonna go', 1, 1, 'are going to'), {
      text: 'we are going to go',
      wordCount: 3,
    });
  });

  test('keeps quotes and the full stop around a phrase', () => {
    assert.equal(
      replaceLineWords('he said "hello there." and left', 2, 3, 'hi').text,
      'he said "hi." and left',
    );
  });

  test('an empty replacement deletes the words with their punctuation', () => {
    assert.deepEqual(replaceLineWords('so um, yes', 1, 1, '  '), { text: 'so yes', wordCount: 0 });
  });
});
