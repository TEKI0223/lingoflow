import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { applySubtitleFix, cleanSubtitleFix, locateSubtitleFix } from './subtitle-fix';

const seg = (text: string) => ({ start_time: 0, end_time: 1, text });

describe('cleanSubtitleFix', () => {
  test('keeps a real correction, trimmed', () => {
    assert.deepEqual(cleanSubtitleFix(' liazes ', 'liaises'), {
      wrong: 'liazes',
      correct: 'liaises',
    });
  });

  test('drops empty, non-string, case-only and punctuation-only suggestions', () => {
    assert.equal(cleanSubtitleFix('', ''), null);
    assert.equal(cleanSubtitleFix('liazes', ''), null);
    assert.equal(cleanSubtitleFix(undefined, 'x'), null);
    assert.equal(cleanSubtitleFix('monday', 'Monday'), null);
    assert.equal(cleanSubtitleFix('well,', 'well.'), null);
  });

  test('drops suggestions covering too many words', () => {
    assert.equal(cleanSubtitleFix('a b c d e f g h i', 'x'), null);
  });
});

describe('locateSubtitleFix', () => {
  const segments = [seg('he liazes with the players'), seg('and he liazes, again')];

  test('finds the wrong words on the lookup line, ignoring case and punctuation', () => {
    assert.deepEqual(locateSubtitleFix(segments, [{ s: 1, w: 2 }], 'Liazes'), {
      s: 1,
      from: 2,
      to: 2,
    });
  });

  test('picks the run nearest to the lookup and only searches its lines', () => {
    assert.deepEqual(locateSubtitleFix(segments, [{ s: 0, w: 1 }], 'liazes'), {
      s: 0,
      from: 1,
      to: 1,
    });
    assert.equal(locateSubtitleFix(segments, [{ s: 0, w: 4 }], 'again'), null);
  });

  test('multi-word runs, and gone once the line is fixed', () => {
    const lines = [seg('about five quin tilions of them')];
    assert.deepEqual(locateSubtitleFix(lines, [{ s: 0, w: 2 }], 'quin tilions'), {
      s: 0,
      from: 2,
      to: 3,
    });
    assert.equal(
      locateSubtitleFix([seg('about five quintillions of them')], [{ s: 0, w: 2 }], 'quin tilions'),
      null,
    );
  });
});

describe('applySubtitleFix', () => {
  test('replaces the words and keeps the line punctuation', () => {
    assert.equal(
      applySubtitleFix('and he liazes, again', 2, 2, 'liaises'),
      'and he liaises, again',
    );
    assert.equal(
      applySubtitleFix('and he liazes, again', 2, 2, 'liaises,'),
      'and he liaises, again',
    );
    assert.equal(
      applySubtitleFix('about five quin tilions of them', 2, 3, 'quintillions'),
      'about five quintillions of them',
    );
  });
});
