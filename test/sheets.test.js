// The pages of a file: how a page file holds them in its Markdown, and how a board holds four at most.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitPages, joinPages } from '../web/page-doc.js';
import { splitSidecar, joinSidecar } from '../web/margin-model.js';
import { newCanvas, applyOps, MAX_PAGES } from '../web/canvas/canvas-ops.js';

test('a page file splits into its pages and joins back', () => {
  const md = joinPages(['# One\n', '', 'Three']);
  assert.deepEqual(splitPages(md), ['# One', '', 'Three']);
  assert.deepEqual(splitPages('just one\n'), ['just one\n']);
  assert.deepEqual(splitPages('```\n<!-- page -->\n```\n'), ['```\n<!-- page -->\n```\n']);
});

test("each page's notes and blocks come back with it", () => {
  const data = { notes: [], pages: [{ notes: [], blocks: [{ type: 'paragraph' }], from: 'a' }, { notes: [{ text: 'hm', quote: 'Two' }] }] };
  const back = splitSidecar(joinSidecar(joinPages(['One', 'Two']), data));
  assert.deepEqual(splitPages(back.body.trimEnd()), ['One', 'Two']);
  assert.equal(back.data.pages[0].from, 'a');
  assert.equal(back.data.pages[1].notes[0].text, 'hm');
});

test('a board holds four pages, and a deleted one comes back where it was', () => {
  const c = newCanvas();
  const note = { op: 'addNode', node: { type: 'note', text: 'first' } };
  applyOps(c, [note, { op: 'addPage' }, { op: 'addPage' }, { op: 'addPage' }]);
  assert.equal(c.pages.length, MAX_PAGES);
  assert.throws(() => applyOps(structuredClone(c), [{ op: 'addPage' }]), /at most 4/);
  const [first] = c.pages, data = structuredClone(first.data);
  applyOps(c, [{ op: 'deletePage', id: first.id }]);
  applyOps(c, [{ op: 'addPage', id: first.id, title: first.title, at: 0, data }]);
  assert.equal(c.pages[0].id, first.id);
  assert.equal(c.nodes[0].text, 'first');
});
