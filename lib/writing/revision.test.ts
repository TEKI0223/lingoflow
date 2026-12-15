import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import {
  applyChanges,
  creditFor,
  insertedBy,
  locateChanges,
  segmentText,
  sentenceAround,
  type ChangeDraft,
} from '@/lib/writing/revision';
import type { RevisionUse } from '@/types/writing';

const draft = (original: string, replacement: string): ChangeDraft => ({
  original,
  replacement,
  kind: 'fix',
  expression: replacement,
  definition: '',
  reason: '',
  senseId: null,
});

const BODY = 'I go to the sea. It was my first time to 搭帐篷. I go to bed late.';

describe('revision', () => {
  test('changes go on the first free occurrence, in text order', () => {
    const changes = locateChanges(BODY, [
      draft('搭帐篷', 'pitch a tent'),
      draft('I go', 'I went'),
      draft('I go', 'I went'),
    ]);
    assert.deepEqual(
      changes.map((c) => [c.id, BODY.slice(c.start, c.end), c.replacement]),
      [
        ['c1', 'I go', 'I went'],
        ['c2', '搭帐篷', 'pitch a tent'],
        ['c3', 'I go', 'I went'],
      ],
    );
    assert.equal(changes[2].start, BODY.lastIndexOf('I go'));
  });

  test('changes that do not match, change nothing or overlap are dropped', () => {
    const changes = locateChanges(BODY, [
      draft('to the sea', 'to the seaside'),
      draft('the sea. It', 'the sea, and it'),
      draft('not there', 'x'),
      draft('late', 'late'),
    ]);
    assert.deepEqual(
      changes.map((c) => c.original),
      ['to the sea'],
    );
  });

  test('only accepted changes are made', () => {
    const changes = locateChanges(BODY, [draft('I go', 'I went'), draft('搭帐篷', 'pitch a tent')]);
    changes[1].status = 'accepted';
    changes[0].status = 'rejected';
    assert.equal(
      applyChanges(BODY, changes),
      'I go to the sea. It was my first time to pitch a tent. I go to bed late.',
    );
    changes[0].status = 'accepted';
    assert.equal(applyChanges(BODY, changes).slice(0, 10), 'I went to ');
  });

  test('the text is cut into plain pieces, changes and uses; a change wins over a use', () => {
    const changes = locateChanges('It was a tall order to pitch tent.', [
      draft('pitch tent', 'pitch a tent'),
    ]);
    const use = (start: number, end: number): RevisionUse => ({
      senseId: `s${start}`,
      expression: '',
      definition: '',
      start,
      end,
      hinted: false,
    });
    const segments = segmentText('It was a tall order to pitch tent.', changes, [
      use(9, 19),
      use(23, 28),
    ]);
    assert.deepEqual(segments, [
      { text: 'It was a ' },
      { text: 'tall order', senseId: 's9' },
      { text: ' to ' },
      { text: 'pitch tent', changeId: 'c1' },
      { text: '.' },
    ]);
  });

  test('the sentence around a change', () => {
    const at = BODY.indexOf('搭帐篷');
    assert.equal(sentenceAround(BODY, at, at + 3), 'It was my first time to 搭帐篷.');
  });

  test('a sense the AI put in is inserted; a fix around the learner’s own use is not', () => {
    const changes = locateChanges('I dread to think what would happen. It was hard.', [
      { ...draft('what would happen', 'what would have happened'), senseId: 'dread' },
      { ...draft('hard', 'a tall order'), senseId: 'tall' },
      { ...draft('It was', 'That was'), senseId: 'never-accepted' },
    ]);
    for (const c of changes) if (c.senseId !== 'never-accepted') c.status = 'accepted';
    const used: RevisionUse = {
      senseId: 'dread',
      expression: 'dread to think',
      definition: '',
      start: 2,
      end: 16,
      hinted: false,
    };
    assert.deepEqual(insertedBy(changes, [used]), ['tall']);
  });

  test('credit: once per sense, hinted or not, never for what the AI put in', () => {
    const use = (senseId: string, hinted: boolean): RevisionUse => ({
      senseId,
      expression: '',
      definition: '',
      start: 0,
      end: 0,
      hinted,
    });
    assert.deepEqual(
      creditFor(
        [use('a', false), use('b', true), use('a', false), use('c', false)],
        new Set(['c']),
      ),
      [
        { senseId: 'a', kind: 'used' },
        { senseId: 'b', kind: 'used_hinted' },
      ],
    );
  });
});
