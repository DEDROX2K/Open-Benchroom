import test from 'node:test';
import assert from 'node:assert/strict';
import { progress, shares } from '../web/progress-model.js';

test('the week is counted from the times a task really has', () => {
  const now = new Date('2026-12-28T12:00:00');
  const at = '2026-12-27T09:00:00.000Z', old = '2026-11-01T09:00:00.000Z';
  const raw = { groups: [{ name: 'A', items: [
    { id: '1', name: 'Finished', status: 'st_done', doneAt: at, createdAt: old, updatedAt: at, priority: 'pr_high' },
    { id: '2', name: 'New and due', date: '2027-01-02', createdAt: at, updatedAt: at },
    { id: '3', name: 'No times at all', status: 'st_work' },
    { id: '4', name: '' },
  ] }] };
  const p = progress([{ fileId: 'f', title: 'Launch', raw }], now);
  assert.equal(p.total, 3);
  assert.deepEqual(['completed', 'updated', 'created', 'due'].map(k => p.cards[k].length), [1, 1, 1, 1]);
  assert.deepEqual(p.status.map(s => [s.name, s.tasks.length]), [['To do', 1], ['Working on it', 1], ['Done', 1]]);
  assert.equal(p.priority[1].tasks.length, 1);
  assert.equal(p.unranked, 2);
});

test('the squares are shared out by size, and no label is left without one', () => {
  assert.deepEqual(shares([5, 3, 1, 1], 100), [50, 30, 10, 10]);
  const many = shares([500, 1, 1, 0], 100);
  assert.equal(many.reduce((a, b) => a + b), 100);
  assert.deepEqual(many.slice(1), [1, 1, 0]);
  assert.deepEqual(shares([0, 0], 100), [0, 0]);
});
