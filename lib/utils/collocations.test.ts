import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanCollocations,
  formatCollocationLines,
  MAX_COLLOCATIONS,
  mergeCollocations,
  parseCollocationLines,
} from './collocations';

describe('cleanCollocations', () => {
  it('keeps phrase and meaning, squashing spaces', () => {
    assert.deepEqual(
      cleanCollocations([{ phrase: '  a formidable   opponent ', meaning: ' 难对付的 对手 ' }]),
      [{ phrase: 'a formidable opponent', meaning: '难对付的 对手' }],
    );
  });

  it('drops empty phrases, non-objects and repeats (case, apostrophes, trailing dot)', () => {
    assert.deepEqual(
      cleanCollocations([
        { phrase: '', meaning: 'x' },
        null,
        'loose string',
        { phrase: 'in the run-up to', meaning: '在……前夕' },
        { phrase: 'In the run-up to.', meaning: 'dup' },
        { phrase: 'don’t mind', meaning: '' },
        { phrase: "don't mind", meaning: 'dup' },
      ]),
      [
        { phrase: 'in the run-up to', meaning: '在……前夕' },
        { phrase: 'don’t mind', meaning: '' },
      ],
    );
  });

  it('treats a missing meaning as empty and caps the list', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ phrase: `phrase ${i}` }));
    const out = cleanCollocations(many);
    assert.equal(out.length, MAX_COLLOCATIONS);
    assert.equal(out[0].meaning, '');
    assert.equal(cleanCollocations(many, 3).length, 3);
  });

  it('returns nothing for a non-array', () => {
    assert.deepEqual(cleanCollocations('a, b'), []);
    assert.deepEqual(cleanCollocations(undefined), []);
  });
});

describe('mergeCollocations', () => {
  it('keeps the first of each phrase across lists, in order', () => {
    assert.deepEqual(
      mergeCollocations([
        [{ phrase: 'assess the risk', meaning: '评估风险' }],
        [
          { phrase: 'Assess the risk', meaning: 'older' },
          { phrase: 'assess the situation', meaning: '评估形势' },
        ],
      ]),
      [
        { phrase: 'assess the risk', meaning: '评估风险' },
        { phrase: 'assess the situation', meaning: '评估形势' },
      ],
    );
  });
});

describe('collocation lines', () => {
  it('formats one per line and reads them back', () => {
    const list = [
      { phrase: 'during his tenure', meaning: '在他任期内' },
      { phrase: 'tenure as manager', meaning: '' },
    ];
    const text = formatCollocationLines(list);
    assert.equal(text, 'during his tenure — 在他任期内\ntenure as manager');
    assert.deepEqual(parseCollocationLines(text), list);
  });

  it('accepts a spaced hyphen, en dash or colon as the separator, but not a hyphen in a word', () => {
    assert.deepEqual(
      parseCollocationLines(
        'run-up - 前期\nkeep possession–保持控球\nliaise with sb：与某人联络\n\n',
      ),
      [
        { phrase: 'run-up', meaning: '前期' },
        { phrase: 'keep possession', meaning: '保持控球' },
        { phrase: 'liaise with sb', meaning: '与某人联络' },
      ],
    );
  });
});
