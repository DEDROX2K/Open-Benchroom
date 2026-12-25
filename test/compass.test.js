import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, cycleEnd, emptyData, newCycle, checkins, weekStates, dueCheckin, nextCheckin, parseDoc, setAnswer, readAnswer, writeDoc, mergeData, liveLoops, wordCount, fromYmd, phaseOf } from '../web/compass/model.js';
import { scores } from '../web/compass/traits.js';
import { gaps } from '../web/compass/sectors-data.js';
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
  assert.deepEqual(scores({ 1: 6, 6: 2 }), { O: null, C: null, E: 6, A: null, N: null });
  const a = emptyData(), b = emptyData();
  a.calibration = { answers: { 1: 2 }, why: {}, at: 1 }; b.calibration = { answers: { 1: 7 }, why: {}, at: 2 };
  assert.equal(mergeData(a, b).calibration.answers[1], 7);
  assert.equal(mergeData(b, a).calibration.answers[1], 7);
});

test('sector grid: widest gaps first, and only where both sides are rated', () => {
  assert.deepEqual(gaps({ h: { nr: 3, ir: 9 }, w: { nr: 5, ir: 7 }, m: { ir: 9 }, l: { nr: 8, ir: 4 } }).map(s => [s.id, s.gap]), [['h', 6], ['w', 2]]);
});
