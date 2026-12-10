import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildVideoModeHref, parseVideoEntryMode, parseWatchLayout } from './study-mode-routing';

test('parseVideoEntryMode: fill and the removed scribe open fill', () => {
  assert.equal(parseVideoEntryMode('fill'), 'fill');
  assert.equal(parseVideoEntryMode('scribe'), 'fill');
});

test('parseVideoEntryMode: old cc / cinema values and junk open watch mode', () => {
  assert.equal(parseVideoEntryMode('cc'), 'watch');
  assert.equal(parseVideoEntryMode('cinema'), 'watch');
  assert.equal(parseVideoEntryMode('watch'), 'watch');
  assert.equal(parseVideoEntryMode('junk'), 'watch');
  assert.equal(parseVideoEntryMode(null), 'watch');
  assert.equal(parseVideoEntryMode(undefined), 'watch');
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
  assert.equal(buildVideoModeHref('abc_123-xyz', 'fill', 10), '/video/abc_123-xyz?mode=fill');
});
