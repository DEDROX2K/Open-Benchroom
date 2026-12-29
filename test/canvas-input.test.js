import test from 'node:test';
import assert from 'node:assert/strict';
import { wheelMove } from '../web/canvas-input.js';

const wheel = (more) => ({ deltaMode: 0, deltaX: 0, deltaY: 0, wheelDeltaY: 0, ctrlKey: false, metaKey: false, shiftKey: false, ...more });

test('canvas wheel: a trackpad moves and pinches as in Figma; a mouse wheel zooms', () => {
  assert.deepEqual(wheelMove(wheel({ deltaX: 6, deltaY: 14, wheelDeltaY: -42 }), 1000), { dx: 6, dy: 14 });
  assert.ok(wheelMove(wheel({ deltaY: -4.5, ctrlKey: true }), 2000).zoom > 1);
  assert.equal(wheelMove(wheel({ deltaY: 100, wheelDeltaY: -120 }), 3000).zoom, 1 / 1.15);
  assert.deepEqual(wheelMove(wheel({ deltaY: 100, wheelDeltaY: -120, shiftKey: true }), 4000), { dx: 100, dy: 0 });
  // a swipe that happens to hit a whole notch half way stays a swipe
  wheelMove(wheel({ deltaY: 3, wheelDeltaY: -9 }), 5000);
  assert.deepEqual(wheelMove(wheel({ deltaY: 40, wheelDeltaY: -120 }), 5050), { dx: 0, dy: 40 });
});
