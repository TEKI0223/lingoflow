import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { cleanWordBank, findUsedItems, parseWordBank, wordsOf } from '@/lib/writing/word-bank';
import type { WordBankItem } from '@/types/writing';

const LEMMAS: Record<string, string[]> = {
  pitched: ['pitch'],
  minds: ['mind'],
  made: ['make'],
  went: ['go'],
};
const lemmasOf = (word: string) => LEMMAS[word] ?? [];

const item = (expression: string): WordBankItem => ({
  expression,
  definition: '',
  meaning: 'x',
  hint: '',
  senseId: null,
});

describe('word bank', () => {
  test('words keep apostrophes and hyphens', () => {
    assert.deepEqual(wordsOf('Make up one’s mind, well-known!'), [
      'make',
      'up',
      "one's",
      'mind',
      'well-known',
    ]);
  });

  test('an expression counts as used in any word form', () => {
    const items = [item('pitch a tent'), item('go camping'), item('downpour')];
    assert.deepEqual(
      findUsedItems('I pitched a tent and later went camping again.', items, lemmasOf),
      [0, 1],
    );
  });

  test('placeholders stand for one to three words', () => {
    const items = [item("make up one's mind")];
    assert.deepEqual(findUsedItems('She finally made up her mind.', items, lemmasOf), [0]);
    assert.deepEqual(findUsedItems('He made up his own little mind.', items, lemmasOf), [0]);
    assert.deepEqual(findUsedItems('They made up a story.', items, lemmasOf), []);
  });

  test('words must be next to each other', () => {
    assert.deepEqual(
      findUsedItems('I pitched the old tent.', [item('pitch a tent')], lemmasOf),
      [],
    );
  });

  test('cleaning keeps a sense’s own wording and drops repeats and empty items', () => {
    const senses = new Map([
      ['S1', { id: 'sense-1', expression: 'pitch', definition: 'to put up a tent' }],
    ]);
    const bank = cleanWordBank(
      [
        {
          ref: 's1',
          expression: 'Pitch!',
          definition: 'AI words',
          meaning: '搭（帐篷）',
          hint: 'pitch a tent',
        },
        {
          ref: '',
          expression: 'downpour',
          definition: 'heavy rain',
          meaning: '倾盆大雨',
          hint: '',
        },
        { ref: '', expression: 'Downpour', definition: 'again', meaning: '重复', hint: '' },
        { ref: '', expression: 'drizzle', definition: 'light rain', meaning: '', hint: '' },
        'junk',
      ],
      senses,
      '2026-12-15T00:00:00.000Z',
    );
    assert.deepEqual(
      bank.items.map((i) => [i.expression, i.definition, i.senseId]),
      [
        ['pitch', 'to put up a tent', 'sense-1'],
        ['downpour', 'heavy rain', null],
      ],
    );
  });

  test('a stored word bank that cannot be read is none', () => {
    assert.equal(parseWordBank(null), null);
    assert.equal(parseWordBank('{bad'), null);
    assert.equal(parseWordBank('{"items":[]}')?.items.length, 0);
  });
});
