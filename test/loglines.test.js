import test from 'node:test';
import assert from 'node:assert/strict';
import { spans, follow, busy, DAY, HOUR } from '../web/loglines-model.js';

test('each column shows eight times its neighbour', () => {
  assert.deepEqual(spans(DAY), [DAY, 8 * DAY, 64 * DAY, 512 * DAY]);
});

test('every column keeps the window of the one on its left in view', () => {
  const span = spans(DAY), inside = c => c.slice(1).every((v, i) => Math.abs(v - c[i]) <= (span[i + 1] - span[i]) / 2 + 1);
  for (const moved of [0, 1, 2, 3]) {
    const c = [0, 0, 0, 0];
    c[moved] = 900 * DAY;
    const out = follow(c, span, moved);
    assert.equal(out[moved], 900 * DAY);
    assert.ok(inside(out), `column ${moved}`);
  }
  assert.deepEqual(follow([HOUR, 0, 0, 0], span, 0), [HOUR, 0, 0, 0]); // a small move drags nothing along
});

test('busy counts overlapping hours once and leaves out all-day and due items', () => {
  const at = h => new Date(h * HOUR), items = [
    { start: at(0), end: at(6) }, { start: at(3), end: at(9) }, { start: at(20), end: at(30) },
    { start: at(0), end: at(24), allDay: true }, { start: at(0), end: at(24), due: true },
  ];
  assert.equal(busy(items, 0, DAY), 13 / 24);
});
