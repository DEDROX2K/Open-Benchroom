import test from 'node:test';
import assert from 'node:assert/strict';
import { daysUpTo, comesBack, picks, entriesOn, shiftDay, weight, sameAs } from '../web/compass/energy-data.js';
import { emptyData, mergeData } from '../web/compass/model.js';

const e = (id, day, side, text, size = 0, at = 1) => ({ id, day, side, text, size, at });

test('energy ledger: days carry over month ends, and what is empty or removed does not count', () => {
  assert.equal(shiftDay('2026-03-01', -1), '2026-02-28');
  const list = [e('a', '2026-12-30', 'drain', 'Email', 3), e('b', '2026-12-30', 'restore', 'Walk'), e('c', '2026-12-30', 'drain', '  '), { id: 'd', gone: true, at: 2 }];
  assert.equal(entriesOn(list, '2026-12-30', 'drain').length, 1);
  assert.deepEqual(daysUpTo(list, '2026-12-30', 2), [{ day: '2026-12-29', drain: 0, restore: 0 }, { day: '2026-12-30', drain: 3, restore: 1 }]);
  assert.equal(weight({ size: 0 }), 1);
});

test('energy ledger: what comes back is counted by days, however it was typed', () => {
  assert.equal(sameAs('  Long  Meetings. '), 'long meetings');
  const list = [
    e('a', '2026-12-28', 'drain', 'long meetings', 1), e('b', '2026-12-29', 'drain', 'Long meetings.', 2),
    e('c', '2026-12-29', 'drain', 'long meetings'), e('d', '2026-12-29', 'drain', 'Traffic'),
    e('old', '2026-10-01', 'drain', 'Traffic'),
  ];
  assert.deepEqual(comesBack(list, 'drain', '2026-12-30').map(x => [x.key, x.days]), [['long meetings', 2]]);
  assert.deepEqual(picks(list, 'drain', '2026-12-30', '2026-12-30').map(x => x.key), ['long meetings', 'traffic']);
  assert.deepEqual(picks(list, 'drain', '2026-12-29', '2026-12-30'), []);
  assert.deepEqual(comesBack(list, 'restore', '2026-12-30'), []);
});

test('energy ledger: the newer copy of an entry wins, and a removed one stays removed', () => {
  const a = emptyData(), b = emptyData();
  a.energy = [e('a', '2026-12-30', 'drain', 'old'), e('b', '2026-12-30', 'restore', 'Walk')];
  b.energy = [e('a', '2026-12-30', 'drain', 'new', 0, 2), { id: 'b', gone: true, at: 2 }];
  for (const m of [mergeData(a, b), mergeData(b, a)]) {
    assert.deepEqual(entriesOn(m.energy, '2026-12-30', 'drain').map(x => x.text), ['new']);
    assert.deepEqual(entriesOn(m.energy, '2026-12-30', 'restore'), []);
  }
});
