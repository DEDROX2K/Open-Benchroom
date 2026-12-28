import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, cycleEnd, emptyData, newCycle, checkins, weekStates, dueCheckin, nextCheckin, parseDoc, setAnswer, readAnswer, writeDoc, mergeData, liveLoops, wordCount, fromYmd, phaseOf } from '../web/compass/model.js';
import { scores, STATEMENTS } from '../web/compass/traits.js';
import { blankFear, liveFears, draftFear, reached, pickBody, column, moveFear } from '../web/compass/fear-data.js';
import { STARTERS, GROUPS as SIDE_GROUPS, livePairs, blankPair, isEmpty, hasMoment, posAfter, preview } from '../web/compass/sides-data.js';
import { gaps } from '../web/compass/sectors-data.js';
import { liveMoments, rangeFor, dateLabel } from '../web/compass/life-data.js';
import { hasCrisis, crisisCount, crisisLine } from '../web/compass/safety.js';

const setup = () => { const d = emptyData(); d.checkinDay = 0; d.checkinTime = '18:00'; d.cycles = [newCycle('2027-01-04', 1, 1)]; return d; };

test('a cycle is at least a month, and month ends are clamped', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(cycleEnd(newCycle('2027-01-04', 0, 1)), '2027-02-03');
  assert.equal(phaseOf(newCycle('2027-01-04', 1, 1), fromYmd('2027-02-04')), 'ended');
});

test('check-ins: one a week; the latest passed one is due, earlier ones are just unfilled', () => {
  const d = setup(), c = d.cycles[0], now = fromYmd('2027-01-18', '09:00');
  assert.equal(checkins(c, d).length, 4);
  assert.deepEqual(weekStates(c, d, now).map(w => w.state), ['unfilled', 'due', 'upcoming', 'upcoming']);
  const due = dueCheckin(d, now);
  c.weeks[due.week.key] = { snoozeUntil: now.getTime() + 1000 };
  assert.equal(dueCheckin(d, now), null);
  c.weeks[due.week.key] = { status: 'skipped' };
  assert.equal(dueCheckin(d, now), null);
});

test('changing the check-in time moves the next alert and keeps the answers', () => {
  const d = setup(), now = fromYmd('2027-01-05');
  assert.equal(nextCheckin(d, now).at.getHours(), 18);
  const key = nextCheckin(d, now).key;
  d.checkinDay = 5; d.checkinTime = '07:30';
  assert.equal(nextCheckin(d, now).at.getHours(), 7);
  assert.equal(nextCheckin(d, now).key, key);
  d.paused = true;
  assert.equal(dueCheckin(d, fromYmd('2027-01-30')), null);
});

test('a document keeps what it does not know, and the notes comment at its end', () => {
  const src = '# Title\n\nintro\n\n## One?\n\nfirst\n\n## my own heading\n\nstill part of one\n\n<!--benchmate:{"a":1}-->\n';
  const doc = parseDoc(src, ['One?', 'Two?']);
  assert.equal(readAnswer(doc, 'One?'), 'first\n\n## my own heading\n\nstill part of one');
  setAnswer(doc, 'Two?', 'second');
  const out = writeDoc(doc);
  assert.match(out, /intro\n\n## One\?/);
  assert.match(out, /## Two\?\n\nsecond\n\n<!--benchmate:\{"a":1\}-->\n$/);
  assert.equal(readAnswer(parseDoc(out, ['One?', 'Two?']), 'Two?'), 'second');
});

test('merge takes the newer copy of each cycle and of the settings', () => {
  const a = setup(), b = structuredClone(a);
  b.cycles[0].updatedAt = a.cycles[0].updatedAt + 1; b.cycles[0].months = 3; b.settingsAt = 5; b.checkinDay = 3;
  const m = mergeData(a, b);
  assert.equal(m.cycles.length, 1); assert.equal(m.cycles[0].months, 3); assert.equal(m.checkinDay, 3);
});

test('words', () => { assert.equal(wordCount("I didn't go, twice."), 4); assert.equal(wordCount('  '), 0); });

test('the safety words are caught, and ordinary writing is not', () => {
  for (const s of ['I keep thinking about suicide', 'I want to die', 'I don’t want to go on.', 'some days I don’t want to be here anymore', 'I started self-harming', 'they would be better off without me', 'I could end my life']) assert.ok(hasCrisis(s), s);
  for (const s of ['I don’t want to go on holiday', 'I don’t want to live in London', 'the battery died', 'I hurt my knee', 'we cut costs']) assert.ok(!hasCrisis(s), s);
  assert.equal(crisisCount('suicide. suicide.'), 2);
  assert.equal(crisisLine('Asia/Kolkata').number, '14416');
  assert.equal(crisisLine('', 'en-GB').name, 'Samaritans');
  assert.ok(crisisLine('Etc/UTC', 'xx').number.includes('112'));
});

test('loops: the newer copy of each wins, and a removed one stays removed', () => {
  const a = emptyData(), b = emptyData();
  a.loops = [{ id: 'x', habit: 'old', pos: 1, at: 1 }, { id: 'y', gone: true, pos: 2, at: 5 }];
  b.loops = [{ id: 'x', habit: 'new', pos: 1, at: 2 }, { id: 'y', habit: 'back again', pos: 2, at: 3 }];
  assert.deepEqual(liveLoops(mergeData(a, b)).map(r => r.habit), ['new']);
});

test('calibration: reversed statements flip, and the newer copy wins', () => {
  assert.equal(STATEMENTS.length, 60);
  // 101 counts toward Openness, 102 counts against it; the short questionnaire's old ids count for nothing
  assert.deepEqual(scores({ 1: 7, 101: 6, 102: 2 }), { O: 6, C: null, E: null, A: null, N: null });
  const a = emptyData(), b = emptyData();
  a.calibration = { answers: { 1: 2 }, why: {}, at: 1 }; b.calibration = { answers: { 1: 7 }, why: {}, at: 2 };
  assert.equal(mergeData(a, b).calibration.answers[1], 7);
  assert.equal(mergeData(b, a).calibration.answers[1], 7);
});

test('sector grid: widest gaps first, and only where both sides are rated', () => {
  assert.deepEqual(gaps({ h: { nr: 3, ir: 9 }, w: { nr: 5, ir: 7 }, m: { ir: 9 }, l: { nr: 8, ir: 4 } }).map(s => [s.id, s.gap]), [['h', 6], ['w', 2]]);
});

test('life timeline: the newer copy of each moment wins, and ranges stay inside the life', () => {
  const a = emptyData(), b = emptyData();
  a.timeline = { born: 1990, lanes: 3, at: 5, moments: [{ id: 'x', from: 2001, text: 'old', at: 1 }, { id: 'y', gone: true, at: 9 }] };
  b.timeline = { born: 1991, lanes: 2, at: 2, moments: [{ id: 'x', from: 2001, text: 'new', at: 2 }, { id: 'y', from: 2002, text: 'back', at: 3 }] };
  const t = mergeData(a, b).timeline;
  assert.equal(t.born, 1990); assert.equal(t.lanes, 3);
  assert.deepEqual(mergeData({ ...a, timeline: { ...a.timeline, names: ['Home'] } }, b).timeline.names, ['Home']); // line names go with the newer copy
  assert.deepEqual(liveMoments(t).map(m => m.text), ['new']);
  assert.deepEqual(rangeFor(null, 1994, 2026), [1994, 2027]);
  assert.deepEqual(rangeFor(3, 1994, 2026), [2024, 2027]);
  assert.deepEqual(rangeFor([2010, 2005], 1994, 2026), [2005, 2011]);
  assert.equal(dateLabel({ from: 2007.5, to: 2008.5 }), '2007/08');
});

test('fear: each part shows once the one before it is written, and removed ones stay removed', () => {
  const f = { ...blankFear('a'), title: 'Being laid off' };
  assert.deepEqual([reached(f).kinds, reached(f).body], [true, false]);
  f.story = 'At my desk'; assert.deepEqual([reached(f).body, reached(f).more], [true, false]);
  f.types = ['Panic']; f.body = ['Dizziness']; assert.equal(reached(f).more, true);
  f.chain[0] = 'I would be alone'; assert.equal(reached(f).rated, false);
  f.heat = 4; assert.equal(reached(f).rated, true);
  assert.deepEqual(pickBody(['Dizziness'], '-None-'), ['-None-']);
  assert.deepEqual(pickBody(['-None-'], 'Dizziness'), ['Dizziness']);
  assert.equal(draftFear([f]).id, 'a'); assert.equal(liveFears([f]).length, 0);
  const a = emptyData(), b = emptyData();
  a.fears = [{ ...f, done: true, at: 1 }]; b.fears = [{ id: 'a', gone: true, at: 2 }];
  assert.equal(liveFears(mergeData(a, b).fears).length, 0);
  assert.equal(liveFears(mergeData(b, a).fears).length, 0);
});

test('fear board: a fear is Active until moved, and a move keeps both columns in order', () => {
  const list = ['a', 'b', 'c'].map((id, n) => ({ ...blankFear(id), done: true, made: n + 1 }));
  assert.deepEqual(column(list, 'active').map(f => f.id), ['a', 'b', 'c']);
  moveFear(list, 'c', 'active', 0);
  assert.deepEqual(column(list, 'active').map(f => f.id), ['c', 'a', 'b']);
  moveFear(list, 'a', 'resolved', 99);
  assert.deepEqual(column(list, 'resolved').map(f => f.id), ['a']);
  assert.deepEqual(column(list, 'active').map(f => f.id), ['c', 'b']);
  assert.deepEqual(moveFear(list, 'nobody', 'working', 0), []);
});

test('light and shadow: the starting pairs are always there, own ones follow in order, empty ones are told apart', () => {
  assert.deepEqual(livePairs([]).map(p => p.light), STARTERS.map(s => s.light));
  assert.equal(hasMoment([]), false);
  const list = [{ id: 'care', helped: 'I turned up.', cost: '', at: 1 }, { ...blankPair('q2', 2), light: 'Humour' }, { ...blankPair('q1', 1), light: 'Calm' }, { id: 'q0', gone: true, at: 3 }];
  assert.deepEqual(livePairs(list).slice(STARTERS.length).map(p => p.id), ['q1', 'q2']);
  assert.equal(livePairs(list)[1].helped, 'I turned up.');
  assert.equal(livePairs(list)[1].shadow, 'People pleasing');
  assert.equal(hasMoment(list), true);
  assert.equal(posAfter(list, 'q1'), 1.5);
  assert.equal(posAfter(list, 'q2'), 3);
  assert.equal(posAfter(list), 3);
  assert.equal(isEmpty(blankPair('q3', 3)), true);
  assert.equal(isEmpty({ ...blankPair('q3', 3), cost: 'a moment' }), false);
  assert.equal(isEmpty({ id: 'care' }), false);
});

test('light and shadow: each pair merges by its newer copy, and a removed one stays removed', () => {
  const a = setup(), b = structuredClone(a);
  a.sides = [{ id: 'care', helped: 'old', cost: '', at: 1 }, { ...blankPair('q1', 1), light: 'Calm', at: 1 }];
  b.sides = [{ id: 'care', helped: 'new', cost: '', at: 2 }, { id: 'q1', gone: true, at: 2 }];
  for (const m of [mergeData(a, b), mergeData(b, a)]) {
    assert.equal(livePairs(m.sides)[1].helped, 'new');
    assert.equal(livePairs(m.sides).length, STARTERS.length);
  }
});

test('light and shadow: a moment is shown as plain words', () => {
  assert.equal(preview('## A day\n\n- I **kept** going, [again](https://x.test)\n\n![pic](drive:1)'), 'A day I kept going, again');
  assert.equal(preview(''), '');
});

test('light and shadow: every built-in pair has its own id and both names, under a heading', () => {
  assert.equal(new Set(STARTERS.map(s => s.id)).size, STARTERS.length);
  assert.equal(STARTERS.length, 32);
  assert.equal(SIDE_GROUPS.length, 8);
  for (const s of STARTERS) assert.ok(s.light && s.shadow && (s.hint || s.group === 'start'), s.id);
});
