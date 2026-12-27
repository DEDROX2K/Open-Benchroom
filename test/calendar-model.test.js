import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newEvent, occurrences, setState, startTimer, stopTimers, spentSeconds, summary, mergeEvents, parseTime, duration } from '../web/calendar-model.js';
import { stampDone, doneSet } from '../web/workbench-model.js';

const d = (day, h = 0, m = 0) => new Date(2026, 11, day, h, m); // 21 December 2026 is a Monday
const block = (repeat = 'none') => ({ ...newEvent({ title: 'Deep work', start: d(21, 9), end: d(21, 10) }, 1), repeat });

test('repeats appear on their days', () => {
  const days = r => occurrences([block(r)], d(21), d(28)).map(o => o.start.getDate());
  assert.deepEqual(days('none'), [21]);
  assert.deepEqual(days('daily'), [21, 22, 23, 24, 25, 26, 27]);
  assert.deepEqual(days('weekdays'), [21, 22, 23, 24, 25]);
  assert.deepEqual(occurrences([block('weekly')], d(28), d(35)).map(o => o.start.getDate()), [28]);
  assert.deepEqual(occurrences([block('daily')], d(14), d(21)), []);
});

test('done and timed per day; only one timer runs', () => {
  const a = block('daily'), b = block();
  startTimer([a, b], a, '2026-12-22', 1000);
  startTimer([a, b], b, '2026-12-21', 61000);
  assert.equal(a.log['2026-12-22'].spent, 60);
  assert.equal(a.log['2026-12-22'].runningSince, null);
  stopTimers([a, b], 121000);
  assert.equal(spentSeconds(b, 999999), 60);
  setState(a, '2026-12-22', { doneAt: 5 });
  const s = summary([a, b], d(21), d(28));
  assert.equal(s.blocks, 8);
  assert.equal(s.done, 1);
  assert.equal(s.tracked, 120);
  assert.equal(s.planned, 8 * 3600);
});

test('the latest change wins when two copies merge', () => {
  const old = { id: 'x', title: 'old', u: 1 }, gone = { id: 'x', deleted: true, u: 2 };
  assert.deepEqual(mergeEvents([old], [gone]), [gone]);
  assert.deepEqual(mergeEvents([gone], [old]), [gone]);
});

test('typed times are understood', () => {
  assert.deepEqual(['9', '930', '9:30pm', '12am', '21.15'].map(parseTime), [540, 570, 1290, 0, 1275]);
  assert.equal(parseTime('25:00'), null);
  assert.equal(duration(5400), '1h 30m');
});

test('a task records when it was finished, only on the change', () => {
  const S = { labels: { status: [{ id: 'd', name: 'Done' }] }, groups: [{ items: [{ id: 'old', status: 'd' }, { id: 'new', status: null }] }] };
  const seen = doneSet(S), [old, fresh] = S.groups[0].items;
  fresh.status = 'd'; stampDone(S, seen, 'T1');
  assert.equal(old.doneAt, undefined);
  assert.equal(fresh.doneAt, 'T1');
  fresh.status = null; stampDone(S, seen, 'T2');
  assert.equal(fresh.doneAt, undefined);
});

test('moving a block shifts it and keeps what stretching added', async () => {
  const { moveBlock } = await import('../web/calendar-model.js');
  const ev = { start: '2026-12-21T09:00', end: '2026-12-21T10:00', repeat: 'daily' };
  moveBlock(ev, new Date(2026, 11, 23, 9), new Date(2026, 11, 23, 10), new Date(2026, 11, 24, 11), new Date(2026, 11, 24, 12, 30), false);
  assert.equal(ev.start, '2026-12-22T11:00');
  assert.equal(ev.end, '2026-12-22T12:30');
});
