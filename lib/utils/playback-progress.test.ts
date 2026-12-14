import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { progressFraction, resumePosition } from '@/lib/utils/playback-progress';

describe('resumePosition', () => {
  test('resumes from the middle', () => {
    assert.equal(resumePosition(120, 600), 120);
  });
  test('starts over near the start or the end, or when the position is unusable', () => {
    assert.equal(resumePosition(2, 600), 0);
    assert.equal(resumePosition(597, 600), 0);
    assert.equal(resumePosition(Number.NaN, 600), 0);
  });
  test('resumes when the duration is not known', () => {
    assert.equal(resumePosition(120, 0), 120);
  });
});

describe('progressFraction', () => {
  test('is the share watched, at most 1', () => {
    assert.equal(progressFraction(150, 600), 0.25);
    assert.equal(progressFraction(700, 600), 1);
  });
  test('is null when nothing was watched or the duration is not known', () => {
    assert.equal(progressFraction(0, 600), null);
    assert.equal(progressFraction(null, 600), null);
    assert.equal(progressFraction(120, null), null);
  });
});
