// The colour the phone's bars are given (web/system-bars.js): what is seen at the top edge, veils and all.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, blend } from '../web/system-bars.js';

test('phone bars: the colour at the edge is what the layers there make together', () => {
  assert.deepEqual(parse('rgb(237, 237, 239)'), [237, 237, 239, 1]);
  assert.deepEqual(parse('rgba(0, 0, 0, 0.5)'), [0, 0, 0, .5]);
  assert.deepEqual(parse('color(srgb 1 0 0 / 0.5)'), [255, 0, 0, .5]);
  assert.equal(parse('transparent'), null);
  assert.equal(blend([], [237, 237, 239]), '#EDEDEF');
  assert.equal(blend([[217, 217, 217, 1]], [237, 237, 239]), '#D9D9D9');
  assert.equal(blend([[0, 0, 0, .5]], [237, 237, 239]), '#777778'); // the veil behind a dialog
});
