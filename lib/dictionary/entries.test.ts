import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEntries,
  entryToShowOnOpen,
  findExpressionsContaining,
  searchEntries,
} from './entries';
import type { DictionaryLookup } from '@/types/lookup';

function lookup(over: Partial<DictionaryLookup>): DictionaryLookup {
  return {
    id: over.id ?? 'l1',
    selectedText: 'formidable',
    tokens: [],
    startTime: 0,
    endTime: 1,
    sentence: 'a formidable side',
    canonicalForm: 'formidable',
    kind: 'word',
    partOfSpeech: 'adjective',
    explanation: '令人敬畏的',
    usageNote: null,
    collocations: [],
    components: ['formidable'],
    forms: [],
    model: null,
    userEdited: false,
    createdAt: '2026-12-10T00:00:00.000Z',
    subtitleFix: null,
    sense: null,
    question: null,
    videoExtId: 'v1',
    videoTitle: null,
    ...over,
  };
}

describe('dictionary collocations', () => {
  const entries = buildEntries([
    lookup({
      id: 'old',
      createdAt: '2026-12-09T00:00:00.000Z',
      collocations: [
        { phrase: 'A formidable opponent', meaning: 'older wording' },
        { phrase: 'a formidable task', meaning: '艰巨的任务' },
      ],
    }),
    lookup({
      id: 'new',
      createdAt: '2026-12-10T00:00:00.000Z',
      collocations: [{ phrase: 'a formidable opponent', meaning: '难对付的对手' }],
    }),
    lookup({ id: 'other', canonicalForm: 'tenure', selectedText: 'tenure', explanation: '任期' }),
  ]);

  it('merges an entry’s collocations, newest first, each phrase once', () => {
    const formidable = entries.find((e) => e.key === 'formidable');
    assert.deepEqual(formidable?.collocations, [
      { phrase: 'a formidable opponent', meaning: '难对付的对手' },
      { phrase: 'a formidable task', meaning: '艰巨的任务' },
    ]);
    assert.deepEqual(entries.find((e) => e.key === 'tenure')?.collocations, []);
  });

  it('finds an entry by a collocation phrase or its meaning', () => {
    assert.deepEqual(
      searchEntries(entries, 'Formidable Task').map((e) => e.key),
      ['formidable'],
    );
    assert.deepEqual(
      searchEntries(entries, '艰巨').map((e) => e.key),
      ['formidable'],
    );
  });
});

describe('findExpressionsContaining', () => {
  const entries = buildEntries([
    lookup({
      id: 'expr',
      canonicalForm: 'be accustomed to',
      selectedText: 'accustomed to',
      kind: 'phrase',
      components: ['accustom', 'to'],
      createdAt: '2026-12-08T00:00:00.000Z',
    }),
    lookup({
      id: 'scene',
      canonicalForm: 'set the scene',
      selectedText: 'set the scene',
      kind: 'idiom',
      components: ['set', 'scene'],
      createdAt: '2026-12-09T00:00:00.000Z',
    }),
    lookup({ id: 'word', canonicalForm: 'scene', selectedText: 'scene' }),
  ]);
  const keys = (text: string) => findExpressionsContaining(entries, text).map((e) => e.key);

  it('finds an expression by a word of its headword or selected text', () => {
    assert.deepEqual(keys('Accustomed,'), ['be accustomed to']);
  });

  it('finds an expression by a component lemma', () => {
    assert.deepEqual(keys('accustom'), ['be accustomed to']);
  });

  it('lists only expressions, not a word entry of the same word', () => {
    assert.deepEqual(keys('scene'), ['set the scene']);
  });

  it('finds nothing for function words, several words or no match', () => {
    assert.deepEqual(keys('to'), []);
    assert.deepEqual(keys('the'), []);
    assert.deepEqual(keys('accustomed to'), []);
    assert.deepEqual(keys('custom'), []);
  });
});

describe('entryToShowOnOpen', () => {
  const entries = buildEntries([
    lookup({ id: 'a', canonicalForm: 'tenure', createdAt: '2026-12-10T00:00:00.000Z' }),
    lookup({ id: 'b', canonicalForm: 'liaise', createdAt: '2026-12-11T00:00:00.000Z' }),
    lookup({ id: 'c', canonicalForm: 'formidable', createdAt: '2026-12-12T00:00:00.000Z' }),
  ]);

  it('opens the newest new entry instead of the one left open', () => {
    assert.equal(
      entryToShowOnOpen(entries, new Set(['liaise', 'formidable']), 'tenure'),
      'formidable',
    );
    assert.equal(entryToShowOnOpen(entries, new Set(['liaise']), 'tenure'), 'liaise');
  });

  it('keeps the entry left open (or the list) when nothing is new', () => {
    assert.equal(entryToShowOnOpen(entries, new Set(), 'tenure'), 'tenure');
    assert.equal(entryToShowOnOpen(entries, new Set(), null), null);
  });
});
