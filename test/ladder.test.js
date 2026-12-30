import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankLadder, blankRung, fromFear, liveLadders, draftLadder, ladderOf, written, reach, verdict, resume } from '../web/compass/ladder-data.js';
import { mergeData, emptyData } from '../web/compass/model.js';

const rung = (t, odds) => ({ ...blankRung(t), odds });
const ladder = (odds, more = {}) => ({ ...blankLadder('w1'), title: 'Laid off', before: 4, at: 1, rungs: odds.map((o, i) => rung(`step ${i}`, o)), ...more });

test('a fear is copied onto a ladder, and stays as it was', () => {
  const fear = { id: 'f1', title: 'Laid off', heat: 4, chain: ['No money', '', 'Move home'] };
  const l = fromFear('w1', fear);
  assert.deepEqual([l.title, l.fearId, l.before], ['Laid off', 'f1', 4]);
  assert.deepEqual(l.rungs.map(r => r.t), ['No money', 'Move home']);
  assert.equal(fear.chain.length, 3);
  assert.equal(resume({ ...l, at: 0 }).stage, 'climb');
  assert.equal(fromFear('w2', { id: 'f2', title: 'x' }).rungs.length, 1);
  assert.equal(ladderOf([l], 'f1'), l);
  assert.equal(ladderOf([{ ...l, gone: true }], 'f1'), null);
});

test('the facts hold as far as the first step judged unlikely', () => {
  assert.equal(reach(ladder([4, 3, 2, 4])), 2);
  assert.equal(reach(ladder([1, 4])), 0);
  assert.equal(reach(ladder([3, 3])), 2);
  assert.match(verdict(ladder([1, 4])), /even the first step is not likely/);
  assert.match(verdict(ladder([3, 3])), /every step could happen/);
  assert.match(verdict(ladder([4, 2, 1])), /step 1 of 3/);
  assert.equal(written(ladder([0, 0], { rungs: [blankRung('a'), blankRung(' ')] })).length, 1);
});

test('a half-done ladder carries on where it stopped', () => {
  assert.deepEqual(resume(ladder([0, 0], { before: 0 })), { stage: 'name', rung: 0 });
  assert.deepEqual(resume(ladder([0])), { stage: 'climb', rung: 0 });
  assert.deepEqual(resume(ladder([2, 0, 0])), { stage: 'test', rung: 1 });
  assert.deepEqual(resume(ladder([2, 3])), { stage: 'bottom', rung: 0 });
});

test('kept, unfinished and removed ladders, and two copies merged', () => {
  const done = ladder([1, 1], { done: true, at: 5 }), half = ladder([0, 0], { id: 'w2', at: 9 });
  assert.deepEqual(liveLadders([done, half]), [done]);
  assert.equal(draftLadder([done, half]), half);
  const merged = mergeData({ ...emptyData(), ladders: [done] }, { ...emptyData(), ladders: [{ id: 'w1', gone: true, at: 8 }, half] });
  assert.deepEqual(liveLadders(merged.ladders), []);
  assert.equal(merged.ladders.length, 2);
});
