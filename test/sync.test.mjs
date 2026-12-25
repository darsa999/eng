import test from 'node:test';
import assert from 'node:assert/strict';
import { pickTiming, isTapped } from '../public/js/sync.js';
import { fromLrclib, applyTaps } from '../public/js/lyrics.js';

const rec = (id, duration, times) => ({ id, duration, syncedLyrics: times.map((t, i) => `[00:${t.toFixed(2).padStart(5, '0')}] line number ${'abcd'[i]}`).join('\n') });
const album = [5, 10, 15, 20], live = [9, 13, 16, 19];
const records = [rec(1, 40, album), rec(2, 40.4, album), rec(3, 60, album), rec(4, 8, album), rec(5, 44, live), rec(6, 44.1, live)];
const song = { ...fromLrclib(records[0]), duration: 40 };

test('picks the timing made for the recording being played', () => {
  const r = pickTiming(records, song, 44.5);
  assert.equal(r.state, 'found');
  assert.deepEqual(r.lines.map((l) => l.s), live);
});
test('keeps a timing that already fits', () => assert.equal(pickTiming(records, song, 41).state, 'ok'));
test('does not trust a copied timing with a wrong length', () => assert.equal(pickTiming(records, song, 60).state, 'none'));
test('ignores other songs', () => {
  const other = { ...rec(9, 60, album), syncedLyrics: '[00:01.00] something else\n[00:04.00] entirely' };
  assert.equal(pickTiming([other], song, 60).state, 'none');
});
test('recognises times tapped by the user', () => {
  assert.equal(isTapped(song), false);
  assert.equal(isTapped({ sync: 'line', lines: applyTaps(song.lines, [1.23456789, 3.3333333, 5.1, 7.2]) }), true);
});
