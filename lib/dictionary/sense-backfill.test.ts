import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  buildBackfillPrompt,
  readBackfillAnswer,
  type BackfillEntry,
} from '@/lib/dictionary/sense-backfill';

const entries: BackfillEntry[] = [
  {
    vocabularyId: 'v-run',
    canonicalForm: 'run',
    kind: 'word',
    senses: [{ id: 'sense-run-1', definition: 'to move fast on foot', partOfSpeech: 'verb' }],
    examples: [
      {
        id: 'l1',
        selectedText: 'runs',
        sentence: 'She runs a café.',
        explanation: '经营',
        partOfSpeech: 'verb',
      },
      {
        id: 'l2',
        selectedText: 'ran',
        sentence: 'He ran home.',
        explanation: '跑',
        partOfSpeech: null,
      },
    ],
  },
  {
    vocabularyId: 'v-tenure',
    canonicalForm: 'tenure',
    kind: 'word',
    senses: [],
    examples: [
      {
        id: 'l3',
        selectedText: 'tenure',
        sentence: 'During his tenure…',
        explanation: '任期',
        partOfSpeech: 'noun',
      },
    ],
  },
];

describe('buildBackfillPrompt', () => {
  test('lists each entry with references for its senses and examples', () => {
    const prompt = buildBackfillPrompt(entries);
    assert.match(prompt, /## E1: run \(word\)/);
    assert.match(prompt, /Existing sense \[E1\.S1\] \(verb\): to move fast on foot/);
    assert.match(prompt, /Example \[E1\.x2\] selected "ran" in: He ran home\./);
    assert.match(prompt, /meaning noted then: 经营 \(verb\)/);
    assert.match(prompt, /## E2: tenure \(word\)/);
  });
});

describe('readBackfillAnswer', () => {
  test('reuses an existing sense, makes new ones, and files each example once', () => {
    const out = readBackfillAnswer(entries, {
      entries: [
        {
          entry: 'E1',
          senses: [
            {
              ref: '',
              definition: 'to manage a business',
              part_of_speech: 'verb',
              examples: ['E1.x1'],
            },
            { ref: 'E1.S1', definition: '', part_of_speech: 'verb', examples: ['E1.x2', 'E1.x1'] },
          ],
        },
        {
          entry: 'E2',
          senses: [
            {
              ref: '',
              definition: 'the time someone holds a job',
              part_of_speech: 'noun',
              examples: ['E2.x1'],
            },
          ],
        },
      ],
    });
    assert.deepEqual(out, [
      {
        vocabularyId: 'v-run',
        senseId: null,
        definition: 'to manage a business',
        partOfSpeech: 'verb',
        lookupIds: ['l1'],
      },
      {
        vocabularyId: 'v-run',
        senseId: 'sense-run-1',
        definition: '',
        partOfSpeech: 'verb',
        lookupIds: ['l2'],
      },
      {
        vocabularyId: 'v-tenure',
        senseId: null,
        definition: 'the time someone holds a job',
        partOfSpeech: 'noun',
        lookupIds: ['l3'],
      },
    ]);
  });

  test('ignores unknown entries, examples of another entry and new senses with no definition', () => {
    const out = readBackfillAnswer(entries, {
      entries: [
        {
          entry: 'E9',
          senses: [{ ref: '', definition: 'x', part_of_speech: '', examples: ['E9.x1'] }],
        },
        {
          entry: 'E2',
          senses: [{ ref: '', definition: 'x', part_of_speech: '', examples: ['E1.x1'] }],
        },
        {
          entry: 'E1',
          senses: [{ ref: '', definition: ' ', part_of_speech: '', examples: ['E1.x1'] }],
        },
        {
          entry: 'E1',
          senses: [{ ref: 'E1.S1', definition: '', part_of_speech: '', examples: ['E1.x1'] }],
        },
      ],
    });
    assert.deepEqual(out, [
      {
        vocabularyId: 'v-run',
        senseId: 'sense-run-1',
        definition: '',
        partOfSpeech: null,
        lookupIds: ['l1'],
      },
    ]);
  });
});
