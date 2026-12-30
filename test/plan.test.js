import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_DAYS, normalizePlan, emptyPlan, newCheck, setUp, shiftDay, dateOf, lastDay, dayIndex, isAhead, tasksOn, openOn, layout, minutesOf, timeOf } from '../web/plan-model.js';
import { newItem, parseTime, doneId } from '../web/workbench-model.js';
import { scaffold, fileName } from '../web/files.js';
import { kindOf, titleOf } from '../web/drive.js';

test('a plan is its own kind of file', () => {
  assert.equal(fileName('Long weekend', 'plan'), 'Long weekend.plan');
  assert.equal(kindOf('Long weekend.plan'), 'plan');
  assert.equal(titleOf('Long weekend.plan'), 'Long weekend');
  assert.deepEqual(scaffold('plan', 'Break'), emptyPlan('Break'));
});

test('setting up makes the days, counted on from the start, across a new year', () => {
  const p = setUp(emptyPlan('Break'), '2026-12-30', 4);
  assert.equal(p.days.length, 4);
  assert.equal(dateOf(p, 2), '2027-01-01');
  assert.equal(lastDay(p), '2027-01-02');
  assert.equal(dayIndex(p, '2026-12-31'), 1);
  assert.equal(dayIndex(p, '2027-01-03'), -1);
  assert.equal(shiftDay('2026-03-01', -1), '2026-02-28');
  assert.equal(setUp(emptyPlan(), '2026-01-01', 500).days.length, MAX_DAYS);
});

test('a plan stays on top until its last day is over', () => {
  const p = setUp(emptyPlan(), '2026-12-30', 2);
  assert.equal(isAhead(p, '2026-12-31'), true);
  assert.equal(isAhead(p, '2027-01-01'), false);
  assert.equal(isAhead(emptyPlan(), '2027-01-01'), true); // not set up yet
});

test('its tasks sit on a day by their deadline, and keep their time', () => {
  const p = setUp(emptyPlan(), '2026-12-30', 2);
  p.book.groups[0].items.push({ ...newItem('Pack'), date: '2026-12-31', time: '14:30' }, { ...newItem('Call'), date: '2026-12-31', status: doneId(p.book) });
  const back = normalizePlan(JSON.parse(JSON.stringify(p)));
  assert.equal(tasksOn(back, 1).length, 2);
  assert.equal(openOn(back, 1)[0].time, '14:30');
  assert.equal(tasksOn(back, 0).length, 0);
});

test('times are read the way people type them', () => {
  assert.equal(parseTime('2pm'), '14:00');
  assert.equal(parseTime('9.15 am'), '09:15');
  assert.equal(parseTime('1430'), '14:30');
  assert.equal(parseTime('12am'), '00:00');
  assert.equal(parseTime('25:00'), null);
  assert.equal(parseTime('soon'), null);
  assert.equal(timeOf(minutesOf('07:05')), '07:05');
});

test('blocks that overlap stand side by side', () => {
  const out = layout([{ start: 600 }, { start: 630 }, { start: 720 }]);
  assert.deepEqual(out.map(b => [b.col, b.cols]), [[0, 2], [1, 2], [0, 1]]);
});

test('a broken file is made safe', () => {
  assert.deepEqual(normalizePlan(null), emptyPlan());
  const p = normalizePlan({ title: 'x', start: '2026-12-30', days: [{}, null], checklist: [{ text: 'a', done: 1 }] });
  assert.equal(p.days.length, 2);
  assert.equal(p.checklist[0].done, true);
  assert.ok(p.checklist[0].id);
  assert.equal(p.book.groups.length, 1);
  assert.equal(normalizePlan({ start: 'soon', days: [{}] }).days.length, 0);
  assert.equal(newCheck('  pack  ').text, 'pack');
});

test('nothing sits on a plan day without a time', async () => {
  const { setUp, emptyPlan, settle } = await import('../web/plan-model.js');
  const plan = setUp(emptyPlan(), '2026-12-31', 1);
  plan.days[0].wake = 7 * 60;
  plan.book.groups[0].items = [{ date: '2026-12-31', time: '07:00' }, { date: '2026-12-31' }, { date: null }];
  assert.equal(settle(plan), true);
  assert.deepEqual(plan.book.groups[0].items.map(t => t.time), ['07:00', '08:00', undefined]);
  assert.equal(settle(plan), false);
});
