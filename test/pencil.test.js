import test from 'node:test';
import assert from 'node:assert/strict';
import { wobble, curve, seedOf } from '../web/pencil.js';

test('a pencil line keeps its shape, and stays close to the line it follows', () => {
  const d = wobble([[0, 50], [200, 50]], seedOf('a'));
  assert.equal(d, wobble([[0, 50], [200, 50]], seedOf('a')));
  assert.notEqual(d, wobble([[0, 50], [200, 50]], seedOf('b')));
  const ys = d.slice(1).split('L').map(p => Number(p.split(' ')[1]));
  assert.ok(ys.every(y => Math.abs(y - 50) < 2) && ys.some(y => y !== 50));
  assert.equal(wobble([[1, 1], [1, 1]], 3), '');
  assert.deepEqual(curve([0, 0], [1, 0], [2, 3], [3, 3]).at(-1), [3, 3]);
});
