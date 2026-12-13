import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guessDate, dueItems, digestOf, localDay } from '../web/due.js';

const wed = new Date(2026, 11, 16); // Wednesday 16 Dec 2026

test('guessDate understands the usual words', () => {
  assert.equal(guessDate('ship it 2027-01-05 please', wed), '2027-01-05');
  assert.equal(guessDate('call Dana tomorrow', wed), '2026-12-17');
  assert.equal(guessDate('do it today', wed), '2026-12-16');
  assert.equal(guessDate('finish by Friday', wed), '2026-12-18');
  assert.equal(guessDate('on wednesday', wed), '2026-12-23'); // today's weekday means next week
  assert.equal(guessDate('in 3 days', wed), '2026-12-19');
  assert.equal(guessDate('next week', wed), '2026-12-23');
  assert.equal(guessDate('no date here', wed), null);
});

test('dueItems splits overdue from due today and sorts by date', () => {
  const d = { w1: { title: 'A', items: [{ id: 1, name: 'late', date: '2026-12-01' }, { id: 2, name: 'now', date: '2026-12-16' }, { id: 3, name: 'later', date: '2027-01-01' }] }, w2: { title: 'B', items: [{ id: 4, name: 'older', date: '2026-11-01' }] } };
  const r = dueItems(d, '2026-12-16');
  assert.deepEqual(r.overdue.map(i => i.name), ['older', 'late']);
  assert.deepEqual(r.today.map(i => i.name), ['now']);
  assert.equal(r.today[0].wbTitle, 'A');
});

test('digestOf keeps dated, unfinished tasks only', () => {
  const S = { groups: [{ items: [{ id: 'a', name: 'x', date: '2026-12-01', status: 'done' }, { id: 'b', name: 'y', date: '2026-12-02', status: null }, { id: 'c', name: 'z', date: null }] }] };
  assert.deepEqual(digestOf(S, 'done'), [{ id: 'b', name: 'y', date: '2026-12-02' }]);
  assert.match(localDay(), /^\d{4}-\d{2}-\d{2}$/);
});

test('upcoming lists the next week of dated tasks in order', async () => {
  const { upcoming } = await import('../web/due.js');
  const d = { w: { title: 'W', items: [{ id: 1, name: 'later', date: '2026-12-25' }, { id: 2, name: 'soon', date: '2026-12-18' }, { id: 3, name: 'today', date: '2026-12-16' }, { id: 4, name: 'far', date: '2027-02-01' }] } };
  const r = upcoming(d, '2026-12-16', 10);
  assert.deepEqual(r.map(i => i.name), ['soon', 'later']);
});
