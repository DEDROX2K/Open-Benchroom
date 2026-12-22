import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stamp, storedBlocks, panelsIn, forMarkdown } from '../web/page-doc.js';
import { splitSidecar, joinSidecar } from '../web/margin-model.js';

const blocks = [{ id: 'a', type: 'paragraph', props: {}, content: [{ type: 'text', text: 'Hi -- <b>', styles: {} }], children: [] }];

test('blocks are kept in the file and used while the Markdown is unchanged', () => {
  const file = joinSidecar('Hi -- <b>\n', { notes: [], blocks, from: stamp('Hi -- <b>\n') });
  const { body, data } = splitSidecar(file);
  assert.deepEqual(storedBlocks(body, data), blocks);
  assert.equal(storedBlocks(`${body}edited elsewhere`, data), null);
});

test('a marked quote becomes a panel and goes back to a quote', () => {
  const [panel] = panelsIn([{ id: 'q', type: 'quote', props: {}, content: [{ type: 'text', text: '⚠️ Watch out', styles: {} }], children: [] }]);
  assert.equal(panel.type, 'panel');
  assert.equal(panel.props.kind, 'warning');
  assert.equal(panel.content[0].text, 'Watch out');
  assert.equal(forMarkdown([panel])[0].content.map(c => c.text).join(''), '⚠️ Watch out');
});

test('tabs are written as headings', () => {
  const out = forMarkdown([{ type: 'tabs', props: {}, children: [{ type: 'tab', props: { title: 'Setup' }, children: blocks }] }]);
  assert.deepEqual(out.map(b => b.type), ['heading', 'paragraph']);
});
