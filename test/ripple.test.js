import test from 'node:test';
import assert from 'node:assert/strict';
import { FRAMES, rippleWay, squares } from '../web/ripple-model.js';

const at = hash => `http://localhost/${hash}`;

test('the ripple plays only between Home and a board', () => {
  assert.equal(rippleWay(at('#/'), at('#/canvas/abc')), 'in');
  assert.equal(rippleWay(at(''), at('#/canvas/abc')), 'in');
  assert.equal(rippleWay(at('#/canvas/abc'), at('#/')), 'out');
  assert.equal(rippleWay(at('#/'), at('#/page/abc')), null);
  assert.equal(rippleWay(at('#/canvas/a'), at('#/canvas/b')), null);
  assert.equal(rippleWay(at('#/calendar'), at('#/')), null);
});

test('it flows down from the top going in, and closes back up coming out', () => {
  for (const [w, h, cell] of [[1440, 900, 16], [375, 812, 12]]) {
    const lowest = way => Array.from({ length: FRAMES }, (_, f) => Math.max(0, ...squares(way, f, w, h, cell).map(s => s[1])));
    const down = lowest('in'), up = lowest('out');
    assert.ok(down[0] < h / 3 && down[FRAMES - 1] > h * 0.8);
    assert.ok(up[0] > h * 0.8 && up[FRAMES - 1] < h / 3);
    for (let f = 0; f < FRAMES; f++) assert.ok(squares('in', f, w, h, cell).length, `frame ${f} draws something`);
  }
});
