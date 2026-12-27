import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyData, mergeData } from '../web/compass/model.js';
import { GROUPS, TRAITS, PRESETS, emptyCompare, mergeCompare, everyone, picked, newPerson, myScores, differences, groupAverage } from '../web/compass/compare-data.js';
import { emptyHistory, record, series } from '../web/compass/review-data.js';

test('every trait has its own id, a name and a line, and the made-up people only rate real ones', () => {
  const ids = TRAITS.map(t => t.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(TRAITS.every(t => t.name && t.says));
  assert.ok(ids.length > 120);
  for (const p of PRESETS) for (const [id, v] of Object.entries(p.scores)) assert.ok(ids.includes(id) && v >= 1 && v <= 10, `${p.name}: ${id}${v}`);
});

test('differences: only traits rated on both, widest first, the harder ones apart', () => {
  const d = differences({ discipline: 3, patience: 9, kindness: 6, anxiety: 8, trust: 5 }, { discipline: 9, patience: 4, kindness: 7, anxiety: 2, ambition: 10 });
  assert.equal(d.count, 4);
  assert.deepEqual(d.theyMore.map(r => r.id), ['discipline']);
  assert.deepEqual(d.youMore.map(r => r.id), ['patience']);
  assert.deepEqual(d.same.map(r => r.id), ['kindness']);
  assert.deepEqual(d.hard.youMore.map(r => r.id), ['anxiety']);
});

test('a group average compares like with like', () => {
  const g = GROUPS[0], [a, b, c] = g.traits.map(t => t.id);
  assert.deepEqual(groupAverage(g, { [a]: 2, [b]: 4, [c]: 10 }, { [a]: 6, [b]: 8 }), { count: 2, you: 3, them: 7 });
});

test('the newer rating of each trait and copy of each person wins, and a removed one stays removed', () => {
  const p = newPerson('Sam'), a = emptyCompare(), b = emptyCompare();
  a.mine = { grit: { v: 3, at: 1 }, hope: { v: 8, at: 5 } }; a.people = [p];
  b.mine = { grit: { v: 7, at: 2 } }; b.people = [{ id: p.id, gone: true, at: p.at + 1 }]; b.at = 9; b.pick = 'preset.friend';
  const m = mergeCompare(a, b);
  assert.deepEqual(myScores(m), { grit: 7, hope: 8 });
  assert.equal(everyone(m).length, PRESETS.length);
  assert.equal(picked(m).name, 'The Good Friend');
  assert.equal(picked({ ...m, pick: p.id }).id, PRESETS[0].id);
  assert.deepEqual(myScores(mergeData(emptyData(), { ...emptyData(), compare: a }).compare), { grit: 3, hope: 8 });
});

test('your own ratings are kept in the history as they change', () => {
  const data = emptyData(), history = emptyHistory();
  data.compare.mine.grit = { v: 4, at: 1 }; record(history, data, 1000, true);
  data.compare.mine.grit = { v: 6, at: 2 }; record(history, data, 10 ** 9);
  assert.deepEqual(series(history, 'self/grit').map(x => x.v.v), [4, 6]);
});
