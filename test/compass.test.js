import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, cycleEnd, emptyData, newCycle, checkins, weekStates, dueCheckin, nextCheckin, parseDoc, setAnswer, readAnswer, writeDoc, mergeData, liveLoops, wordCount, fromYmd, phaseOf } from '../web/compass/model.js';
import { scores, STATEMENTS } from '../web/compass/traits.js';
import { blankFear, liveFears, draftFear, reached, pickBody, column, moveFear } from '../web/compass/fear-data.js';
import { LEANS, blankClimb, step, arrivedAt, trail, liveClimbs, draftClimb, namedWords, meaningOf } from '../web/compass/feelings-data.js';
import { STARTERS, GROUPS as SIDE_GROUPS, livePairs, blankPair, isEmpty, hasMoment, posAfter, preview } from '../web/compass/sides-data.js';
import { gaps } from '../web/compass/sectors-data.js';
import { flowList, mergeFlows, SEEDS, NET, netOf, TYPES, ZONES, typesFor, mergeMap, liveLinks, linkId, dayOf, isOpen, relFor, shownBy, clusters, flips, ports, layout, route, chain, parsePairs, suggestMessages, periodOf, PERIODS, whenText, yearsOf, yearOn, pathLength, NODE_W, NODE_H } from '../web/compass/map-data.js';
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
  assert.deepEqual([reached(f).kinds, reached(f).body], [true, true]);
  f.story = 'At my desk'; assert.equal(reached(f).more, false);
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

const node = (id, zone, type, more = {}) => ({ id, zone, type, title: id, text: '', tag: '', at: 1, made: 1, ...more });

test('node map: no kind is for what went well, and every question fits its zone', () => {
  assert.ok(!Object.values(TYPES).some(t => /success|win|good$/i.test(t.name)));
  for (const s of SEEDS) assert.ok(typesFor(s.zone).includes(s.type), s.id);
});

test('node map: a zone opens on its day and stays open', () => {
  assert.equal(dayOf('', '2027-01-09'), 1);
  assert.equal(dayOf('2027-01-04', '2027-01-04'), 1);
  assert.equal(dayOf('2027-01-04', '2027-01-06'), 3);
  assert.equal(dayOf('2027-01-04', '2027-03-01'), 4);
  assert.equal(dayOf('2027-01-04', '2027-01-01'), 1);
  assert.deepEqual(ZONES.map(z => isOpen(z.id, 2)), [true, true, false, false]);
});

test('node map: the newer copy wins, a removed node takes its links, and the first day stays the first', () => {
  const a = { started: '2027-01-05', nodes: [node('a', 'p', 'event'), node('b', 'p', 'cost')], links: [{ id: linkId('b', 'a'), a: 'a', b: 'b', rel: 'caused', at: 1 }] };
  const b = { started: '2027-01-04', nodes: [{ id: 'b', gone: true, at: 2 }], links: [] };
  const m = mergeMap(a, b);
  assert.equal(m.started, '2027-01-04');
  assert.equal(liveLinks(m).length, 0);
  assert.equal(mergeData({ ...emptyData(), map: a }, { ...emptyData(), map: b }).map.nodes.length, 2);
  assert.equal(mergeData(emptyData(), { ...emptyData(), map: undefined }).map.nodes.length, 0);
});

test('node map: links are worded from what they join; flips and clusters are counted across zones', () => {
  const nodes = [node('e', 'p', 'event'), node('f', 't', 'flip'), node('x', 'p', 'excuse', { tag: 'Later' }), node('y', 'f', 'excuse', { tag: 'later ' }), node('aim', 'f', 'aim')];
  const links = [{ a: 'f', b: 'e' }, { a: 'e', b: 'x' }];
  assert.equal(relFor(nodes[0], nodes[2]), 'excused by');
  assert.equal(relFor(nodes[0], nodes[1]), 'retold as');
  assert.deepEqual(flips(nodes, links).map(([a, b]) => [a.id, b.id]), [['e', 'f']]);
  assert.deepEqual(clusters(nodes).map(([t, list]) => [t, list.length]), [['later', 2]]);
  assert.deepEqual([...shownBy('ahead', nodes, links)], ['aim']);
  assert.equal(shownBy('all', nodes, links).size, 5);
});

test('node map: nothing is laid on anything else, and a moved node stays put', () => {
  const nodes = Array.from({ length: 30 }, (_, i) => node('n' + i, ZONES[i % 4].id, i % 3 ? 'excuse' : 'event', { made: i }));
  const links = [{ a: 'n0', b: 'n4' }, { a: 'n0', b: 'n8' }, { a: 'n1', b: 'n2' }];
  const { at } = layout(nodes, links);
  const boxes = [...at.values()];
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) >= NODE_W || Math.abs(a.y - b.y) >= NODE_H);
  assert.ok(at.get('n4').x > at.get('n0').x + NODE_W); // what a card leads to sits to its right
  assert.ok(Math.abs(at.get('n4').y - at.get('n0').y) < NODE_H);
  assert.deepEqual(layout([{ ...nodes[0], x: 500, y: 600 }], []).at.get('n0'), { x: 500, y: 600 });
  assert.match(route(at.get('n0'), at.get('n4')).d, /^M/);
});

test('node map: suggestions are read loosely, and never repeat or invent a pair', () => {
  const reply = '<think>1-2: no</think>\n1. 1 - 2: same deflection\n- 3 and 4: "same stall."\n2-1: again\n5 - 9: unknown\n2 - 2: itself\nSome talk about 1.';
  assert.deepEqual(parsePairs(reply, 4), [{ a: 0, b: 1, rel: 'same deflection' }, { a: 2, b: 3, rel: 'same stall' }]);
  assert.deepEqual(parsePairs('1 - 2: same', 4, [[2, 1]]), []);
  const [, user] = suggestMessages('voice', [node('a', 'p', 'event'), node('b', 't', 'excuse')], [[1, 2]]);
  assert.match(user.content, /^1\. \[Past, Event\] a:/);
  assert.match(user.content, /Already joined: 1 - 2/);
});

test('node map: the newer next step wins when two copies meet', () => {
  const step = at => ({ id: 'a', text: 't' + at, date: '2027-01-09', at });
  assert.equal(mergeMap({ step: step(1) }, { step: step(2) }).step.text, 't2');
  assert.equal(mergeMap({ step: step(3) }, {}).step.text, 't3');
  assert.equal(mergeMap({}, {}).step, null);
  assert.equal(mergeMap({ spots: [{ id: 'P01', x: 1, at: 1 }] }, { spots: [{ id: 'P01', x: 2, at: 2 }] }).spots[0].x, 2);
});

test('node map: a chain is told event, cost, excuse, then what repeats, starting from the picked card', () => {
  const n = (id, type, made) => ({ id, zone: 'p', type, made });
  const nodes = [n('r', 'repeat', 1), n('x', 'excuse', 2), n('e1', 'event', 3), n('c', 'cost', 4), n('e2', 'event', 5), n('alone', 'event', 6)];
  const links = [['e1', 'x'], ['e1', 'c'], ['e1', 'r'], ['e2', 'r']].map(([a, b]) => ({ a, b }));
  assert.deepEqual(chain('e1', nodes, links), ['e1', 'c', 'x', 'e2', 'r']);
  assert.deepEqual(chain('e2', nodes, links), ['e2', 'e1', 'c', 'x', 'r']);
  assert.deepEqual(chain('alone', nodes, links), ['alone']);
});

test('node map: when a card was is read from the choice, or from older words', () => {
  assert.equal(periodOf({ zone: 'p', when: 'Teens, 13 to 17' }), 'Teens, 13 to 17');
  assert.equal(periodOf({ zone: 'p', when: 'age 9-22' }), 'Childhood, 0 to 12');
  assert.equal(periodOf({ zone: 't', when: 'last 2 years' }), 'Past few years');
  assert.equal(periodOf({ zone: 'f', when: '' }), 'Some day');
  for (const zone of ZONES) assert.ok(PERIODS.includes(periodOf({ zone: zone.id })));
});

test('node map: your own years are written from the birth year and read back, and a wire knows its length', () => {
  const born = { y: 1996, m: 3 };
  assert.equal(whenText(born, 1996, 2008, '2026-12-29'), '1996–2008 · age 0–12');
  assert.equal(whenText(born, 2030, 2030, '2026-12-29'), '2030');
  assert.deepEqual(yearsOf('2003–2007 · age 7–11'), [2003, 2007]);
  assert.equal(yearsOf('Teens, 13 to 17'), null);
  assert.equal(periodOf({ zone: 'p', when: '2003–2007 · age 7–11' }), 'Childhood, 0 to 12');
  assert.equal(pathLength('M0 0H10L13 4V14'), 25);
});

test('node map: a card stands at its own year on the timeline', () => {
  const born = { y: 1998 }, on = (when, zone = 'p') => yearOn({ when, zone }, born, '2026-12-29');
  assert.equal(on('2003–2007 · age 5–9'), 2003);
  assert.equal(on('age 9–14'), 2007);
  assert.equal(on('Teens, 13 to 17'), 2011);
  assert.equal(on('', 't'), 2026);
  assert.equal(on(''), null);
});

test('light and shadow: every built-in pair has its own id and both names, under a heading', () => {
  assert.equal(new Set(STARTERS.map(s => s.id)).size, STARTERS.length);
  assert.equal(STARTERS.length, 32);
  assert.equal(SIDE_GROUPS.length, 8);
  for (const s of STARTERS) assert.ok(s.light && s.shadow && (s.hint || s.group === 'start'), s.id);
});

test('node map: every wire on a side of a card gets its own place', () => {
  const at = new Map([['a', { x: 0, y: 300 }], ['b', { x: 600, y: 0 }], ['c', { x: 600, y: 300 }], ['d', { x: 600, y: 600 }]]);
  const got = ports(['b', 'c', 'd'].map(id => ({ id, a: 'a', b: id })), at);
  const atA = ['b', 'c', 'd'].map(id => got.get(id)[0]);
  assert.equal(new Set(atA).size, 3);
  assert.deepEqual(atA, [...atA].sort((x, y) => x - y));
  assert.ok(atA.every(o => Math.abs(o) < NODE_H / 2));
});

test('node map: the question net fits its days, leads only to its own questions, and follows an answered card', () => {
  assert.ok(SEEDS.length);
  const { at } = layout(SEEDS.map(s => ({ ...s, ask: s.id })), netOf([]));
  const boxes = [...at.values()];
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) >= NODE_W || Math.abs(a.y - b.y) >= NODE_H);
  assert.equal(new Set(SEEDS.map(s => s.id)).size, SEEDS.length);
  const ids = new Set(SEEDS.map(s => s.id));
  for (const [a, b, rel] of NET) assert.ok(ids.has(a) && ids.has(b) && a !== b && rel, `${a} ${b}`);
  const [first] = netOf([{ id: 'n1', ask: 'P07' }], [['P07', 'P08', 'caused']]);
  assert.deepEqual([first.a, first.b, first.rel], ['n1', 'P08', 'caused']);
});

test('feeling ladder: a rung at a time, and a change lower down lets go of what was above', () => {
  const c = blankClimb('a');
  step(c, 'lean', 'Not good'); step(c, 'family', 'Angry');
  assert.equal(arrivedAt(c), '');
  c.word = 'Resentful'; c.why = 'the rota';
  assert.deepEqual(trail(c), ['Okay', 'Not good', 'Angry', 'Resentful']);
  step(c, 'family', 'Angry');
  assert.equal(c.word, 'Resentful');
  step(c, 'family', 'Sad');
  assert.equal(arrivedAt(c), '');
  c.near = true;
  assert.deepEqual(trail(c), ['Okay', 'Not good', 'Sad']);
  c.own = ' heavy ';
  assert.equal(arrivedAt(c), 'heavy');
  assert.equal(c.why, 'the rota');
  for (const [lean, , , families] of LEANS) for (const [family, words] of families) for (const [word] of words) assert.ok(meaningOf(lean, family, word), word);
});

test('feeling ladder: a half-made climb is picked up, and removed ones stay removed', () => {
  const x = { ...blankClimb('a'), lean: 'Good', family: 'Calm', word: 'Settled', at: 1, made: 1 };
  assert.equal(draftClimb([x]).id, 'a');
  assert.equal(liveClimbs([x]).length, 0);
  const kept = [{ ...x, done: true }, { ...x, id: 'b', done: true, made: 2 }];
  assert.deepEqual(liveClimbs(kept).map(c => c.id), ['b', 'a']);
  assert.equal(namedWords(kept), 1);
  const a = emptyData(), b = emptyData();
  a.feelings = [kept[0]]; b.feelings = [{ id: 'a', gone: true, at: 2 }];
  assert.equal(liveClimbs(mergeData(a, b).feelings).length, 0);
  assert.equal(liveClimbs(mergeData(b, a).feelings).length, 0);
});

test('throughline flows: the first board is data.map, others sit beside it, and two copies merge', () => {
  const node = (id, at) => ({ id, text: 'x', at });
  const a = { map: { nodes: [node('n1', 1)] }, flows: [{ id: 'f1', name: 'Again', made: 2, at: 2, map: { nodes: [node('m1', 1)] } }] };
  assert.deepEqual(flowList(a).map(f => f.id), ['first', 'f1']);
  const merged = mergeFlows(a.flows, [{ id: 'f1', name: 'Again', made: 2, at: 5, gone: true, map: { nodes: [node('m2', 3)] } }]);
  assert.equal(merged[0].gone, true);
  assert.deepEqual(merged[0].map.nodes.map(n => n.id), ['m1', 'm2']);
  assert.deepEqual(flowList({ ...a, flows: merged }).map(f => f.id), ['first']);
});
