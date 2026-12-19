import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breakdown, tokens } from '../web/context-math.js';

test('tokens: about four characters each, rounded up', () => {
  assert.equal(tokens(''), 0); assert.equal(tokens('abcd'), 1); assert.equal(tokens('abcde'), 2);
});

test('breakdown: used, reply reserve and free add up to the limit', () => {
  const b = breakdown([{ tokens: 1000 }, { tokens: 500 }], 8192, 800);
  assert.deepEqual([b.used, b.reserve, b.free, b.over], [1500, 800, 5892, false]);
  assert.equal(b.used + b.reserve + b.free, 8192);
});

test('breakdown: over the limit is flagged, free never goes negative; no limit means no free figure', () => {
  const o = breakdown([{ tokens: 7900 }], 8192, 800);
  assert.equal(o.over, true); assert.equal(o.free, 0);
  assert.equal(breakdown([{ tokens: 10 }], null, 800).free, null);
});
