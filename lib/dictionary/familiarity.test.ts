import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import {
  familiarityScore,
  orderForQuiz,
  quizDueAt,
  type FamiliarityEvent,
  type FamiliarityExample,
} from '@/lib/dictionary/familiarity';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-15T00:00:00Z');
const daysAgo = (n: number) => new Date(NOW - n * DAY).toISOString();
const ev = (kind: FamiliarityEvent['kind'], ago: number, lookupId: string | null = null) => ({
  kind,
  at: daysAgo(ago),
  lookupId,
});
const ex = (id: string, ago: number): FamiliarityExample => ({ id, at: daysAgo(ago) });

describe('familiarityScore', () => {
  test('is 0 for a sense looked up once and never met again', () => {
    assert.equal(familiarityScore([], [ex('l1', 10)], NOW), 0);
  });

  test('a lookup of the same sense again counts as forgetting, more than a click', () => {
    const relookup = familiarityScore([], [ex('l1', 10), ex('l2', 0)], NOW);
    const click = familiarityScore([ev('forgot', 0)], [ex('l1', 10)], NOW);
    assert.equal(relookup, -1.5);
    assert.equal(click, -1);
  });

  test('"forgot" with "add as example" counts once', () => {
    const score = familiarityScore([ev('forgot', 0, 'l2')], [ex('l1', 10), ex('l2', 0)], NOW);
    assert.equal(score, -1);
  });

  test('writing it yourself counts more than remembering; from the word bank, less', () => {
    assert.equal(familiarityScore([ev('used', 0)], [ex('l1', 10)], NOW), 1.5);
    assert.equal(familiarityScore([ev('used_hinted', 0)], [ex('l1', 10)], NOW), 0.5);
  });

  test('older signals count less', () => {
    const recent = familiarityScore([ev('forgot', 0)], [ex('l1', 90)], NOW);
    const old = familiarityScore([ev('forgot', 30)], [ex('l1', 90)], NOW);
    assert.equal(old, recent / 2);
    assert.ok(familiarityScore([ev('remembered', 1)], [ex('l1', 9)], NOW) > 0);
  });
});

describe('quizDueAt', () => {
  test('a sense never met again is due since it was looked up', () => {
    assert.equal(quizDueAt([], [ex('l1', 3)]), NOW - 3 * DAY);
  });

  test('after forgetting, two days; after remembering in a row, longer and longer', () => {
    assert.equal(quizDueAt([ev('forgot', 0)], [ex('l1', 5)]), NOW + 2 * DAY);
    assert.equal(quizDueAt([ev('forgot', 2), ev('remembered', 0)], [ex('l1', 5)]), NOW + 3 * DAY);
    assert.equal(
      quizDueAt([ev('remembered', 4), ev('remembered', 0)], [ex('l1', 5)]),
      NOW + 7 * DAY,
    );
    assert.equal(quizDueAt([], [ex('l1', 5), ex('l2', 0)]), NOW + 2 * DAY);
  });
});

describe('quizDueAt with writing', () => {
  test('writing it yourself counts as remembering; from the word bank does not move the schedule', () => {
    const examples = [ex('l1', 30)];
    assert.equal(quizDueAt([ev('used', 1)], examples), NOW - DAY + 3 * DAY);
    assert.equal(
      quizDueAt([ev('forgot', 5), ev('used_hinted', 1)], examples),
      NOW - 5 * DAY + 2 * DAY,
    );
  });
});

describe('orderForQuiz', () => {
  test('equally known due ones come in random order', () => {
    const same = ['a', 'b', 'c'].map((id) => ({ id, score: 0, dueAt: 0 }));
    const keys: Record<string, number> = { a: 0.9, b: 0.1, c: 0.5 };
    let i = 0;
    const random = () => keys[['a', 'b', 'c'][i++]];
    assert.deepEqual(
      orderForQuiz(same, NOW, random).map((c) => c.id),
      ['b', 'c', 'a'],
    );
  });

  test('due ones first, least known first; then the rest by when they are due', () => {
    const order = orderForQuiz(
      [
        { id: 'later-2', score: -5, dueAt: NOW + 2 * DAY },
        { id: 'due-known', score: 1, dueAt: NOW - DAY },
        { id: 'later-1', score: 3, dueAt: NOW + DAY },
        { id: 'due-weak', score: -2, dueAt: 0 },
      ],
      NOW,
    ).map((c) => c.id);
    assert.deepEqual(order, ['due-weak', 'due-known', 'later-1', 'later-2']);
  });
});
