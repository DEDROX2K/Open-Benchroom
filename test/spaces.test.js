import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spaces, spaceOf, inSpace, FIRST_NAME } from '../web/spaces.js';

const files = [
  { id: 's1', name: 'Home life.space' },
  { id: 'a', name: 'A.md' },
  { id: 'b', name: 'B.md', appProperties: { space: 's1' } },
  { id: 'c', name: 'C.md', appProperties: { space: 'gone' } },
  { id: 'f', name: 'Ideas.folder', appProperties: { space: 's1' } },
];

test('what names no workspace, or one that has gone, is in the first', () => {
  assert.deepEqual(inSpace(files, '').map(f => f.id), ['a', 'c']);
  assert.deepEqual(inSpace(files, 's1').map(f => f.id), ['b', 'f']);
  assert.deepEqual(inSpace(files, 'gone').map(f => f.id), ['a', 'c']);
  assert.equal(spaceOf(files[3], files), '');
});

test('the first workspace keeps its new name in a marked file', () => {
  assert.deepEqual(spaces(files).map(s => s.name), [FIRST_NAME, 'Home life']);
  const named = [...files, { id: 'm', name: 'Work.space', appProperties: { main: '1' } }];
  assert.deepEqual(spaces(named).map(s => [s.id, s.name]), [['', 'Work'], ['s1', 'Home life']]);
});
