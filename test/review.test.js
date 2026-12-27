import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyData, newCycle, cycleEnd, fromYmd } from '../web/compass/model.js';
import { blankFear } from '../web/compass/fear-data.js';
import { emptyHistory, mergeHistory, record, series, keepCycle, hasCycle, cycles, passedWeeks, keepWeek, weekCounts, gapSeries, thenAndNow, unsafeFear } from '../web/compass/review-data.js';

const HOUR = 3600e3, DAY = 24 * HOUR, T = fromYmd('2027-03-01').getTime();
const fear = (more = {}) => ({ ...blankFear('a'), title: 'Flying', heat: 4, done: true, ...more });
const setup = () => ({ ...emptyData(), fears: [fear()], loops: [{ id: 'h', habit: 'Scrolling', level: 0, pos: 1 }], sectors: { rows: { w: { nr: 3, ir: 8 } }, at: 1 } });

test('the first look records what is there and leaves the data alone', () => {
  const data = setup(), was = structuredClone(data), history = emptyHistory();
  assert.equal(record(history, data, T, true), 2); // the fear and the sector; an unrated habit has nothing to record
  assert.deepEqual(data, was);
  assert.equal(history.from, T);
  assert.ok(history.items.every(x => x.base));
  assert.equal(record(history, data, T + DAY), 0); // nothing changed, nothing added
});

test('a change to a rating or a place on the board is a new dated point, and old ones stay', () => {
  const data = setup(), history = emptyHistory();
  record(history, data, T, true);
  data.fears[0].heat = 2; record(history, data, T + DAY);
  data.fears[0].state = 'resolved'; record(history, data, T + 2 * DAY);
  assert.deepEqual(series(history, 'fear/a').map(x => x.v), [{ heat: 4, state: 'active' }, { heat: 2, state: 'active' }, { heat: 2, state: 'resolved' }]);
});

test('passing clicks are one change; the value that was there first is kept', () => {
  const data = setup(), history = emptyHistory();
  record(history, data, T, true);
  for (const [i, level] of [1, 2, 3].entries()) { data.loops[0].level = level; record(history, data, T + DAY + i * 500); }
  assert.deepEqual(series(history, 'habit/h').map(x => x.v.level), [3]);
  data.sectors.rows.w.nr = 5; record(history, data, T + 1000);
  assert.deepEqual(series(history, 'sector/w').map(x => x.v.nr), [3, 5]);
  data.sectors.rows.w.nr = 3; record(history, data, T + 2000); // put back at once: no movement
  assert.deepEqual(series(history, 'sector/w').map(x => x.v.nr), [3]);
});

test('a removed fear adds nothing', () => {
  const data = { ...setup(), fears: [{ id: 'a', gone: true, at: 1 }] }, history = emptyHistory();
  record(history, data, T, true);
  assert.equal(history.items.filter(x => x.key.startsWith('fear/')).length, 0);
});

test('two copies of the history keep every snapshot and the earlier start', () => {
  const a = emptyHistory(), b = emptyHistory(), data = setup();
  record(a, data, T, true); data.fears[0].heat = 1; record(b, data, T - DAY, true);
  const both = mergeHistory(a, b);
  assert.equal(both.items.length, 4);
  assert.equal(both.from, T - DAY);
  assert.equal(mergeHistory(both, a).items.length, 4);
  assert.equal(mergeHistory(undefined, a).from, T);
});

test('a cycle’s words are kept once, word for word, and again only if its end moves', () => {
  const history = emptyHistory(), c = newCycle('2027-01-01', 1, 1), words = [{ stage: 'past', q: 'Q?', text: '  as I wrote\n\nit  ' }];
  assert.equal(keepCycle(history, c, []), false);
  assert.equal(keepCycle(history, c, words, T), true);
  assert.equal(keepCycle(history, c, [{ ...words[0], text: 'later' }], T + DAY), false);
  assert.ok(hasCycle(history, c));
  assert.equal(cycles(history)[0].v.words[0].text, words[0].text);
  c.months = 2;
  assert.ok(!hasCycle(history, c));
  keepCycle(history, c, words, T + 40 * DAY);
  assert.equal(cycles(history).length, 1);
  assert.equal(cycles(history)[0].v.end, cycleEnd(c));
});

test('two cycles side by side, question by question', () => {
  const side = words => ({ v: { words } });
  const rows = thenAndNow(side([{ stage: 'future', q: 'F', text: '1' }, { stage: 'past', q: 'P', text: '2' }]), side([{ stage: 'past', q: 'P', text: '3' }, { stage: 'present', q: 'N', text: '4' }]));
  assert.deepEqual(rows.map(r => [r.q, r.then, r.now]), [['P', '2', '3'], ['N', '', '4'], ['F', '1', '']]);
});

test('weekly check-ins are counted over 4, 8 and 12 weeks, one per week however often saved', () => {
  const history = emptyHistory(), data = emptyData(), c = newCycle('2027-01-04', 3, 1);
  data.cycles = [c];
  const now = fromYmd('2027-03-29').getTime(), weeks = passedWeeks(c, data, now);
  assert.equal(weeks.length, 12);
  assert.equal(keepWeek(history, c, weeks[0], { did: '', avoided: '' }, now), false);       // left empty
  assert.equal(keepWeek(history, c, weeks[11], { did: 'typing' }, now, true), false);       // still open
  keepWeek(history, c, weeks[0], { did: 'ran twice', avoided: '' }, now);
  keepWeek(history, c, weeks[9], { did: 'called', avoided: 'the dentist' }, now);
  keepWeek(history, c, weeks[9], { did: 'called them', avoided: 'the dentist' }, now + HOUR);
  keepWeek(history, c, { ...weeks[10], status: 'skipped' }, {}, now);
  assert.deepEqual(weekCounts(history, 4, now), { did: 1, avoided: 1, checkins: 2 });
  assert.deepEqual(weekCounts(history, 12, now), { did: 2, avoided: 1, checkins: 3 });
});

test('the gap is the distance between the two ratings, at each dated point', () => {
  const data = setup(), history = emptyHistory();
  record(history, data, T, true);
  data.sectors.rows.w = { nr: 9, ir: 7 }; record(history, data, T + DAY);
  data.sectors.rows.w = { nr: 9, ir: 0 }; record(history, data, T + 2 * DAY); // one side not rated: no gap to show
  assert.deepEqual(gapSeries(history, 'w').map(x => x.gap), [5, 2]);
});

test('a fear with words on the safety list anywhere in it is held back', () => {
  assert.equal(unsafeFear(fear()), false);
  assert.equal(unsafeFear(fear({ chain: ['', 'I want to die', ''] })), true);
  assert.equal(unsafeFear(fear({ weaker: ['self-harm'] })), true);
});
