import test from 'node:test';
import assert from 'node:assert/strict';
import { tagPath } from '../web/text-tag-model.js';

const line = (x0, x1, i) => ({ x0, x1, y0: i * 20, y1: (i + 1) * 20 });
const sweeps = d => [...d.matchAll(/A\S+ \S+ 0 0 (\d)/g)].map(m => +m[1]);

test('one line is a box with four outside corners', () => {
  assert.deepEqual(sweeps(tagPath([line(0, 80, 0)])), [1, 1, 1, 1]);
});

test('a shorter line under a longer one has inside corners, rounded too', () => {
  const s = sweeps(tagPath([line(0, 100, 0), line(0, 60, 1)]));
  assert.equal(s.length, 6);
  assert.equal(s.filter(x => x === 0).length, 1);
});

test('a step too small to round is evened out', () => {
  assert.equal(tagPath([line(0, 100, 0), line(0, 95, 1)]), tagPath([line(0, 100, 0), line(0, 100, 1)]));
});
