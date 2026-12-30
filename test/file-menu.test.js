import test from 'node:test';
import assert from 'node:assert/strict';
import { outlineOf } from '../web/canvas/outline.js';
import { toCsv, newItem, newGroup, defaultLabels } from '../web/workbench-model.js';

test('a board becomes an outline, replies under what they answer', () => {
  const nodes = [{ id: 'a', type: 'prompt', text: 'Why?', x: 0, y: 0 }, { id: 'b', type: 'reply', text: 'Because.\nReally.', x: 0, y: 100 }];
  assert.equal(outlineOf({ title: 'B', nodes, edges: [{ from: 'a', to: 'b' }] }), '# B\n\n- **You:** Why?\n  - Because.\n    Really.\n');
});

test('tasks become a spreadsheet, and text is never run as a formula', () => {
  const g = newGroup(0);
  g.items.push({ ...newItem('=SUM(A1), "x"'), status: 'st_done', cost: -5 });
  const rows = toCsv({ labels: defaultLabels(), groups: [g] }).split('\r\n');
  assert.equal(rows[1], 'Group 1,"\'=SUM(A1), ""x""",Done,,,,-5,,');
});
