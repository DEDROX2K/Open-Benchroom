import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWorkbench, isLate, doneId, defaultLabels, dateRange } from '../web/workbench-model.js';

test('normalize fills defaults from nothing', () => {
  const w = normalizeWorkbench(null);
  assert.equal(w.kind, 'airpaste-workbench'); assert.equal(w.title, 'Untitled workbench'); assert.deepEqual(w.groups, []);
  assert.equal(w.labels.status.length, 3); assert.equal(w.labels.priority.length, 4);
});
test('normalize repairs items and drops what it does not know', () => {
  const w = normalizeWorkbench({ title: 5, extra: 1, labels: { status: [{ id: 's1', name: 'A', color: 'red' }, { id: 's1', name: 'dup' }, 7], priority: [] },
    groups: [{ id: 'g', name: 'G', color: 'nope', items: [{ id: 'i', name: 'x', status: 'gone', priority: 'nothere', date: '2026-13', notes: 3, bogus: 1 }, null] }] });
  assert.equal(w.title, 'Untitled workbench'); assert.equal('extra' in w, false);
  assert.deepEqual(w.labels.status.map(l => l.id), ['s1']); assert.match(w.labels.status[0].color, /^#/);
  const i = w.groups[0].items; assert.equal(i.length, 1);
  assert.equal(i[0].status, null); assert.equal(i[0].priority, null); assert.equal(i[0].date, null); assert.equal(i[0].notes, ''); assert.equal('bogus' in i[0], false);
});
test('late means past and not done', () => {
  const S = { labels: defaultLabels() };
  assert.equal(doneId(S), 'st_done');
  assert.equal(isLate(S, { date: '2000-01-01', status: null }), true);
  assert.equal(isLate(S, { date: '2000-01-01', status: 'st_done' }), false);
  assert.equal(isLate(S, { date: null, status: null }), false);
});
test('date range', () => {
  assert.equal(dateRange({ items: [] }), '');
  assert.match(dateRange({ items: [{ date: '2026-01-02' }, { date: '2026-01-09' }] }), / – /);
});
