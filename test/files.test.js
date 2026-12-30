import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scaffold, fileName, cleanTitle } from '../web/files.js';
import { defaultLabels } from '../web/workbench-model.js';

test('scaffolds match the documented schemas', () => {
  const w = scaffold('workbench', 'Plan');
  assert.equal(w.kind, 'airpaste-workbench'); assert.equal(w.title, 'Plan'); assert.equal(w.groups.length, 1); assert.equal(w.groups[0].name, 'Group 1'); assert.deepEqual(w.groups[0].items, []);
  assert.deepEqual(Object.keys(w.labels), ['status', 'label', 'priority']);
  const p = scaffold('page');
  assert.equal(p.kind, 'airpaste-page'); assert.equal(p.blocks.length, 1); assert.equal(p.blocks[0].type, 'paragraph');
  const c = scaffold('canvas');
  assert.equal(c.format, 'benchroom-canvas'); assert.deepEqual(c.nodes, []);
  assert.throws(() => scaffold('nope'));
});
test('names', () => {
  assert.equal(fileName('  a/b\\c ', 'page'), 'a b c.md');
  assert.equal(fileName('Plan', 'workbench'), 'Plan.workbench');
  assert.equal(cleanTitle('   '), 'Untitled');
  assert.equal(cleanTitle('x'.repeat(500)).length, 120);
  assert.ok(defaultLabels().status.length >= 3);
});
