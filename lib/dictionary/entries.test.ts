import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildEntries, searchEntries } from './entries';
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
