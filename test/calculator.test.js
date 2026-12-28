import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, press, shown } from '../web/calc-model.js';

const run = keys => shown(keys.split(' ').reduce(press, fresh()));

test('the calculator works left to right, like a pocket one', () => {
  assert.equal(run('1 2 + 3 ='), '15');
  assert.equal(run('2 + 3 × 4 ='), '20');
  assert.equal(run('5 − 9 ='), '-4');
  assert.equal(run('0 . 1 + 0 . 2 ='), '0.3');
  assert.equal(run('1 0 0 0 × 1 0 0 0 ='), '1,000,000');
  assert.equal(run('7 = + = 2'), '2');
  assert.equal(run('9 + C'), '0');
});
