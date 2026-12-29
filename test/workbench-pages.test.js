import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWorkbench } from '../web/workbench-model.js';

test('a task list keeps its pages, and one without any is left as it was', () => {
  const g = (name, page) => ({ name, page, items: [] });
  const two = normalizeWorkbench({ pages: 2, groups: [g('a'), g('b', 1), g('c', 9)] });
  assert.equal(two.pages, 2);
  assert.deepEqual(two.groups.map(x => x.page || 0), [0, 1, 1]);
  assert.equal(normalizeWorkbench({ pages: 12, groups: [] }).pages, 4);
  const one = normalizeWorkbench({ groups: [g('a', 3)] });
  assert.equal('pages' in one, false);
  assert.equal('page' in one.groups[0], false);
});
