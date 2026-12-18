import { test } from 'node:test';
import assert from 'node:assert/strict';
import { radialSpot, linkPoints, HUB } from '../web/canvas/layout.js';

const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

test('the first thought goes below the hub, clear of it', () => {
  const p = radialSpot({ nodes: [], edges: [], w: 460, h: 90 });
  assert.ok(p.y > HUB.y + HUB.h, 'below the hub');
  assert.ok(!overlap({ ...p, w: 460, h: 90 }, HUB));
});

test('a growing conversation never overlaps, spreads sideways and flows down', () => {
  const nodes = [], edges = [];
  const add = (parent, w, h) => {
    const p = radialSpot({ nodes, edges, parent, w, h });
    const n = { id: `n${nodes.length}`, ...p, w, h };
    assert.ok(!nodes.some(o => overlap(n, o)), `node ${n.id} overlaps`);
    assert.ok(!overlap(n, HUB), `node ${n.id} overlaps the hub`);
    nodes.push(n); if (parent) edges.push({ from: parent.id, to: n.id });
    return n;
  };
  const roots = [add(null, 460, 90), add(null, 460, 90), add(null, 460, 90)];
  for (const r of roots) { const a = add(r, 380, 160); add(r, 380, 160); add(r, 380, 160); add(a, 380, 160); }
  assert.equal(nodes.length, 15);
  const xs = nodes.map(n => n.x + n.w / 2), ys = nodes.map(n => n.y + n.h / 2);
  assert.ok(Math.min(...xs) < -200 && Math.max(...xs) > 200, 'spreads left and right');
  assert.ok(Math.min(...ys) > HUB.y, 'everything sits below the top of the chat box: it reads top to bottom');
  for (const e of edges) { const p = nodes.find(n => n.id === e.from), c = nodes.find(n => n.id === e.to); assert.ok(c.y + c.h / 2 > p.y + p.h / 2, 'a reply is below what it answers'); }
});

test('a reply is placed further out than the thought it answers', () => {
  const parent = { id: 'a', ...radialSpot({ nodes: [], edges: [], w: 400, h: 100 }), w: 400, h: 100 };
  const c = n => Math.hypot(n.x + n.w / 2 - (HUB.x + HUB.w / 2), n.y + n.h / 2 - (HUB.y + HUB.h / 2));
  const kid = radialSpot({ nodes: [parent], edges: [], parent, w: 380, h: 160 });
  assert.ok(c({ ...kid, w: 380, h: 160 }) > c(parent));
});

test('link points sit on the box borders', () => {
  const [p, q] = linkPoints({ x: 0, y: 0, w: 100, h: 100 }, { x: 300, y: 0, w: 100, h: 100 });
  assert.deepEqual([p.x, p.y, q.x, q.y], [100, 50, 300, 50]);
});
