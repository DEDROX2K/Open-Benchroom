import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeNotes, stack, tiles, lens, unlens, GAP, WIDE, wireRoutes } from '../web/notes-model.js';

test('the later change wins, and a deleted note stays deleted', () => {
  const mine = [{ id: 'a', created: 1, updated: 5, deleted: true }, { id: 'b', created: 2, updated: 2, text: 'mine' }];
  const theirs = [{ id: 'a', created: 1, updated: 3, text: 'old' }, { id: 'b', created: 2, updated: 4, text: 'theirs' }];
  assert.deepEqual(mergeNotes(mine, theirs).map(n => [n.id, n.deleted, n.text]), [['b', undefined, 'theirs'], ['a', true, undefined]]);
});

test('many notes go round for ever without overlapping; a few are shown once', () => {
  const heights = [100, 240, 80, 120, 200, 60, 90, 130, 70, 150], wall = stack(heights);
  assert.ok(wall.endless);
  const seen = tiles(wall, 9000, -7000, 1, 800, 600); // however far you have pushed it
  assert.ok(seen.some(t => Math.abs(t.x) < WIDE && Math.abs(t.y) < 240), 'the middle is never empty');
  for (const a of seen) for (const b of seen) {
    if (a !== b && a.x === b.x && a.y < b.y) assert.ok(b.y - a.y >= a.h + GAP - 1e-6);
  }
  const few = stack([100, 100]);
  assert.equal(tiles(few, 0, 0, 1, 800, 600).length, 2);
  assert.equal(tiles(stack([]), 0, 0, 1, 800, 600).length, 0);
});

test('the lens bulges the middle, pulls the edges in, and can be undone for a press', () => {
  assert.deepEqual(lens(300, 200, 700, 0), [300, 200]);
  assert.ok(lens(10, 0, 700, 1)[0] > 10 && lens(700, 0, 700, 1)[0] < 700);
  for (const [x, y] of [[0, 0], [120, -90], [400, 300]]) {
    const back = unlens(...lens(x, y, 700, 1), 700, 1);
    assert.ok(Math.hypot(back[0] - x, back[1] - y) < 1e-6);
  }
  assert.equal(unlens(2000, 0, 700, 1), null);
});

test('wires on one side of a card each have their own end', () => {
  const card = (x, y) => ({ x, y, w: 200, h: 110 }), a = card(0, 0), b = card(248, 0), c = card(248, 200), d = card(248, 400);
  const ends = wireRoutes([{ a, b }, { a, b: c }, { a, b: d }], 48).map(points => points[0][1]);
  assert.equal(new Set(ends).size, 3);
  assert.deepEqual(wireRoutes([{ a, b }], 48)[0], [[200, 55], [248, 55]]);
});
