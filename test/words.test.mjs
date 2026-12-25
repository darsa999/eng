import test from 'node:test';
import assert from 'node:assert/strict';
import { baseForms, normalize } from '../public/js/words.js';
test('normalize', () => { assert.equal(normalize('“Don’t,'), "don't"); assert.equal(normalize('(ooh)'), 'ooh'); assert.equal(normalize('—'), ''); });
test('base forms', () => {
  for (const [w, b] of [['stars', 'star'], ['running', 'run'], ['loved', 'love'], ['cries', 'cry'], ['kisses', 'kiss'], ['went', 'go'], ['falling', 'fall'], ["heart's", 'heart']])
    assert.ok(baseForms(w).includes(b), `${w} → ${baseForms(w)}`);
});
