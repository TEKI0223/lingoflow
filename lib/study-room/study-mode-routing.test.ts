import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVideoModeHref,
  parseStudyMode,
  parseVideoEntryMode,
  parseWatchLayout,
} from './study-mode-routing';

test('parseStudyMode: only scribe and fill stay in the study room', () => {
  assert.equal(parseStudyMode('scribe'), 'scribe');
  assert.equal(parseStudyMode('fill'), 'fill');
  assert.equal(parseStudyMode('cc'), null);
  assert.equal(parseStudyMode(undefined), null);
});

test('parseVideoEntryMode: old cc / cinema values open watch mode', () => {
  assert.equal(parseVideoEntryMode('cc'), 'watch');
  assert.equal(parseVideoEntryMode('cinema'), 'watch');
  assert.equal(parseVideoEntryMode(null), 'watch');
  assert.equal(parseVideoEntryMode('watch'), 'watch');
  assert.equal(parseVideoEntryMode('fill'), 'fill');
});

test('parseWatchLayout defaults to theater', () => {
  assert.equal(parseWatchLayout('list'), 'list');
  assert.equal(parseWatchLayout('theater'), 'theater');
  assert.equal(parseWatchLayout('junk'), 'theater');
  assert.equal(parseWatchLayout(null), 'theater');
});

test('buildVideoModeHref', () => {
  assert.equal(buildVideoModeHref('abc_123-xyz', 'watch'), '/video/abc_123-xyz');
  assert.equal(buildVideoModeHref('abc_123-xyz', 'watch', 61.9), '/video/abc_123-xyz?t=61');
  assert.equal(buildVideoModeHref('abc_123-xyz', 'watch', -3), '/video/abc_123-xyz?t=0');
  assert.equal(buildVideoModeHref('abc_123-xyz', 'scribe', 10), '/video/abc_123-xyz?mode=scribe');
});
