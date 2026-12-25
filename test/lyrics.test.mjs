import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../public/js/lyrics.js';

const file = `version: '1.0'
metadata:
  title: Test
lines:
- text: It's a test
  start_ms: 1000
  end_ms: 2500
  words:
  - text: 'It''s '
    start_ms: 1000
  - text: 'a '
    start_ms: 1400
  - text: te
    start_ms: 1600
  - text: st
    start_ms: 2000
- text: ''
  start_ms: 3000
- text: "Say \\"hi\\""
  start_ms: 5000
  end_ms: 6000
plain: |
  - text: ignored
`;

test('lyricsfile: joins syllables, unquotes, keeps gaps', () => {
  const { sync, lines } = L.fromLrclib({ hasWordSync: true, lyricsfile: file });
  assert.equal(sync, 'word');
  assert.deepEqual(lines.map((l) => l.t), ["It's a test", 'Say "hi"']);
  assert.deepEqual(lines[0].w, [{ t: "It's", s: 1, e: 1.4 }, { t: 'a', s: 1.4, e: 1.6 }, { t: 'test', s: 1.6, e: 2.5 }]);
  assert.equal(lines[1].gap, true);
  assert.equal(lines[1].w.length, 2);
});

test('lrc: estimated words stay ordered and before the next line', () => {
  const { sync, lines } = L.fromText('[00:10.00]one beautiful day\n[00:11.00]next one\n[00:12.50]\n[01:00.00]end');
  assert.equal(sync, 'line');
  assert.equal(lines.length, 3);
  for (const l of lines) l.w.forEach((w, i) => { assert.ok(w.e > w.s); if (i) assert.ok(w.s >= l.w[i - 1].e - 1e-9); });
  assert.ok(lines[0].e <= 11.0001);
  assert.ok(lines[1].e <= 12.5001);
  assert.equal(lines[2].gap, true);
});

test('enhanced lrc', () => {
  const { sync, lines } = L.fromText('[00:01.00]<00:01.00>big <00:01.50>dog\n[00:03.00]<00:03.00>ok');
  assert.equal(sync, 'word');
  assert.equal(lines[0].w[1].s, 1.5);
});

test('plain text and taps', () => {
  const { sync, lines } = L.fromText('a b\n\nc d');
  assert.equal(sync, 'none');
  const timed = L.applyTaps(lines, [2, 4]);
  assert.equal(timed[1].s, 4);
  assert.equal(timed[1].gap, true);
  assert.equal(L.indexAt(timed, 3.9), 0);
  assert.equal(L.indexAt(timed, 1), -1);
});

test('youtube links', () => {
  const id = 'abcdefghi_1';
  for (const u of [`https://www.youtube.com/watch?v=${id}`, `https://youtu.be/${id}?si=x`, `https://m.youtube.com/watch?app=x&v=${id}&t=3`, `https://youtube.com/shorts/${id}`])
    assert.equal(L.youtubeId(u), id);
  assert.equal(L.youtubeId('some song'), null);
  assert.equal(L.cleanVideoTitle('Band - Song (Official Video) [4K]'), 'Band - Song');
});
