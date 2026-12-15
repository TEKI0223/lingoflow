import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { cleanTitle, fallbackTitle, freeTitle, titleKey } from '@/lib/writing/titles';

describe('titles', () => {
  test('a title is one tidy line', () => {
    assert.equal(cleanTitle('  My   Ski\nTrip  '), 'My Ski Trip');
    assert.equal(cleanTitle(42), '');
  });

  test('case, spacing and end punctuation do not make a different title', () => {
    assert.equal(titleKey('My Ski Trip'), titleKey('  my ski  trip. '));
    assert.notEqual(titleKey('My Ski Trip'), titleKey('My Ski Trips'));
  });

  test('the fallback is the first line of the overview', () => {
    assert.equal(fallbackTitle('\n  我的滑雪经历\n第一次去北海道'), '我的滑雪经历');
    assert.equal(fallbackTitle('   '), 'Untitled');
  });

  test('a taken title gets a number', () => {
    const taken = new Set([titleKey('My Ski Trip'), titleKey('My Ski Trip (2)')]);
    assert.equal(freeTitle('my ski trip', taken), 'my ski trip (3)');
    assert.equal(freeTitle('Skiing in Japan', taken), 'Skiing in Japan');
  });
});
