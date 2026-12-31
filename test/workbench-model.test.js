import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWorkbench, isLate, doneId, defaultLabels, dateRange, pastedTasks, ALL_COLS } from '../web/workbench-model.js';

test('normalize fills defaults from nothing', () => {
  const w = normalizeWorkbench(null);
  assert.equal(w.kind, 'airpaste-workbench'); assert.equal(w.title, 'Untitled tasks'); assert.deepEqual(w.groups, []);
  assert.equal(w.labels.status.length, 6); assert.equal(w.labels.priority.length, 5);
});
test('normalize repairs items and drops what it does not know', () => {
  const w = normalizeWorkbench({ title: 5, extra: 1, labels: { status: [{ id: 's1', name: 'A', color: 'red' }, { id: 's1', name: 'dup' }, 7], priority: [] },
    groups: [{ id: 'g', name: 'G', color: 'nope', items: [{ id: 'i', name: 'x', status: 'gone', priority: 'nothere', date: '2026-13', notes: 3, bogus: 1 }, null] }] });
  assert.equal(w.title, 'Untitled tasks'); assert.equal('extra' in w, false);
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

test('subtasks: flagged items sit under the task above; progress counts them', async () => {
  const { normalizeWorkbench, progressOf, groupProgress, subsOf } = await import('../web/workbench-model.js');
  const w = normalizeWorkbench({ labels: {}, groups: [{ id: 'g', name: 'G', items: [
    { id: 'a', name: 'A', sub: true }, { id: 'b', name: 'B' }, { id: 'c', name: 'C', sub: true, status: 'st_done' }, { id: 'd', name: 'D', sub: true }, { id: 'e', name: 'E' }] }] });
  const items = w.groups[0].items, done = doneId(w);
  items[2].status = done;
  assert.equal(items[0].sub, false);                       // nothing above the first task
  assert.equal(subsOf(items, 1).length, 2);
  assert.deepEqual(progressOf(items, 1, done), { n: 1, of: 2, pct: 50, parent: true });
  assert.equal(progressOf(items, 4, done).pct, 0);
  assert.equal(groupProgress(items, done).pct, 25);      // leaves are A, C, D and E; B is a parent, so only its subtasks count
});
test('a file with the old three statuses gets the new ones once; "50% done" is not done', () => {
  const old = { labels: { status: [{ id: 'st_work', name: 'Busy', color: '#111111' }, { id: 'st_stuck', name: 'Stuck' }, { id: 'st_done', name: 'Done' }] } };
  const w = normalizeWorkbench(old);
  assert.equal(w.labels.status.length, 6);
  assert.equal(w.labels.status.find(l => l.id === 'st_work').name, 'Busy');   // a renamed label stays renamed
  assert.equal(doneId(w), 'st_done');
  w.labels.status = w.labels.status.filter(l => ['st_work', 'st_stuck', 'st_done'].includes(l.id));
  assert.equal(normalizeWorkbench(w).labels.status.length, 3);               // deleted ones stay deleted
});

test('a pasted list becomes a task a line, without its numbers or bullets', () => {
  assert.deepEqual(pastedTasks('1. Welcome back: after a few days.\r\n2. Secrets shelf\n\n3) Moods\n   it blinks while waiting\n- [ ] A box\n• Dot'),
    ['Welcome back: after a few days.', 'Secrets shelf', 'Moods it blinks while waiting', 'A box', 'Dot']);
  assert.deepEqual(pastedTasks('Call Sam\n2026. A year, not a number\n-5 degrees'), ['Call Sam', '2026. A year, not a number', '-5 degrees']);
  assert.deepEqual(pastedTasks('just one line'), ['just one line']);
});

test('Label is off by default and stays once switched on', () => {
  assert.ok(ALL_COLS.includes('label'));
  assert.ok(!normalizeWorkbench({}).colOrder.includes('label'));
  assert.ok(normalizeWorkbench({ labelSet: 2, colOrder: ['name', 'status', 'label'] }).colOrder.includes('label'));
});
