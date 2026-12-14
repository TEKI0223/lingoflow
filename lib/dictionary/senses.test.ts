import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  formatSenseCandidates,
  pickSenseCandidates,
  resolveSenseRef,
  summarizeSenses,
  type SenseCandidate,
} from '@/lib/dictionary/senses';
import { buildEntries } from '@/lib/dictionary/entries';
import type { DictionaryLookup, LookupSense } from '@/types/lookup';

function sense(
  id: string,
  canonicalForm: string,
  extra: Partial<SenseCandidate> = {},
): SenseCandidate {
  return {
    id,
    vocabularyId: `v-${canonicalForm}`,
    canonicalForm,
    kind: canonicalForm.includes(' ') ? 'phrasal_verb' : 'word',
    components: canonicalForm.split(' '),
    partOfSpeech: 'verb',
    definition: `definition of ${id}`,
    examples: 1,
    ...extra,
  };
}

const senses = [
  sense('run-out', 'run out of', { components: ['run', 'out', 'of'] }),
  sense('run1', 'run'),
  sense('run2', 'run', { partOfSpeech: 'noun' }),
  sense('ran', 'ran'),
  sense('to-the-point', 'to the point', { kind: 'idiom', components: ['to', 'the', 'point'] }),
  sense('tenure', 'tenure'),
];

describe('pickSenseCandidates', () => {
  test('entries that are the word come first, then expressions built on it', () => {
    const picked = pickSenseCandidates(senses, ['ran', 'run']).map((s) => s.id);
    assert.deepEqual(picked, ['run1', 'run2', 'ran', 'run-out']);
  });

  test('function words do not pull in expressions', () => {
    const picked = pickSenseCandidates(senses, ['to']).map((s) => s.id);
    assert.deepEqual(picked, []);
  });

  test('a selected expression finds itself', () => {
    const picked = pickSenseCandidates(senses, ['to the point']).map((s) => s.id);
    assert.deepEqual(picked, ['to-the-point']);
  });

  test('keeps at most max, exact entries first', () => {
    const picked = pickSenseCandidates(senses, ['run'], 2).map((s) => s.id);
    assert.deepEqual(picked, ['run1', 'run2']);
  });
});

describe('formatSenseCandidates', () => {
  test('numbers the candidates and marks a sense with no definition', () => {
    const lines = formatSenseCandidates([
      sense('a', 'run'),
      sense('b', 'run', { partOfSpeech: null, definition: ' ' }),
    ]);
    assert.deepEqual(lines, [
      '[S1] run (verb): definition of a',
      '[S2] run: (no definition written yet)',
    ]);
  });
});

describe('resolveSenseRef', () => {
  const candidates = [sense('run1', 'run'), sense('run-out', 'run out of')];

  test('returns the chosen candidate when it belongs to the same expression', () => {
    assert.equal(resolveSenseRef('S1', 'run', candidates)?.id, 'run1');
    assert.equal(resolveSenseRef(' s2 ', 'Run out of', candidates)?.id, 'run-out');
  });

  test('a new sense, an unknown ref or another expression gives null', () => {
    assert.equal(resolveSenseRef('', 'run', candidates), null);
    assert.equal(resolveSenseRef('S3', 'run', candidates), null);
    assert.equal(resolveSenseRef('S2', 'run', candidates), null);
    assert.equal(resolveSenseRef('run1', 'run', candidates), null);
  });
});

function lookup(
  id: string,
  createdAt: string,
  sense: Partial<LookupSense> | null,
  canonicalForm = 'run',
) {
  return {
    id,
    selectedText: canonicalForm,
    tokens: [],
    startTime: 0,
    endTime: 1,
    sentence: 's',
    canonicalForm,
    kind: 'word',
    partOfSpeech: 'verb',
    explanation: `explanation ${id}`,
    usageNote: null,
    collocations: [],
    components: [canonicalForm],
    forms: [],
    model: null,
    userEdited: false,
    createdAt,
    subtitleFix: null,
    question: null,
    sense: sense && {
      id: 'x',
      definition: '',
      partOfSpeech: 'verb',
      userEdited: false,
      examples: 1,
      ordinal: 1,
      entrySenses: 1,
      ...sense,
    },
    videoExtId: 'v',
    videoTitle: null,
  } as DictionaryLookup;
}

describe('summarizeSenses', () => {
  const lookups = [
    lookup('a', '2026-12-01T00:00:00Z', { id: 's1', definition: 'to move fast' }),
    lookup('b', '2026-12-03T00:00:00Z', { id: 's2', definition: 'to manage' }),
    lookup('c', '2026-12-05T00:00:00Z', { id: 's1', definition: 'to move fast' }),
    lookup('d', '2026-12-02T00:00:00Z', null),
  ];

  test('groups lookups by sense, the sense met most recently first, examples newest first', () => {
    const senses = summarizeSenses(buildEntries(lookups));
    assert.deepEqual(
      senses.map((s) => [s.senseId, s.definition, s.examples.map((e) => e.id)]),
      [
        ['s1', 'to move fast', ['c', 'a']],
        ['s2', 'to manage', ['b']],
        [null, '', ['d']],
      ],
    );
  });

  test('leaves out the lookup being shown', () => {
    const senses = summarizeSenses(buildEntries(lookups), 'b');
    assert.deepEqual(
      senses.map((s) => s.senseId),
      ['s1', null],
    );
  });
});
