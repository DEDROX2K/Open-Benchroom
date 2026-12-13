import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCanvas, newNode, applyOps, validateCanvas } from '../web/canvas/canvas-ops.js';

test('pages: add, switch, rename and delete keep each page\'s content apart', () => {
  const c = newCanvas({ title: 'T' });
  const n = newNode({ text: 'first' });
  applyOps(c, [{ op: 'addNode', node: n }]);
  const { results } = applyOps(c, [{ op: 'addPage' }]);
  assert.equal(c.pages.length, 2);
  assert.equal(c.nodes.length, 0);
  assert.equal(c.activePage, results[0].id);
  applyOps(c, [{ op: 'addNode', node: newNode({ text: 'second' }) }]);
  applyOps(c, [{ op: 'switchPage', id: c.pages[0].id }]);
  assert.deepEqual(c.nodes.map(x => x.text), ['first']);
  applyOps(c, [{ op: 'patchPage', id: c.pages[1].id, patch: { title: 'Ideas' } }]);
  assert.equal(c.pages[1].title, 'Ideas');
  assert.deepEqual(validateCanvas(c), []);
  applyOps(c, [{ op: 'deletePage', id: c.pages[0].id }]);
  assert.deepEqual(c.nodes.map(x => x.text), ['second']);
  assert.throws(() => applyOps(c, [{ op: 'deletePage', id: c.pages[0].id }]), /at least one page/);
});
