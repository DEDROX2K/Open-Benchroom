import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pieFrame } from '../web/pie-loader.js';

test('the loading pie starts empty, is whole after one turn and empty again after two', () => {
  assert.equal(pieFrame(0).fill, '');
  assert.match(pieFrame(12).fill, /^M-50 0A/);
  assert.deepEqual(pieFrame(24), pieFrame(0));
});
