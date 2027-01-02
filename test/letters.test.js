import test from 'node:test';
import assert from 'node:assert/strict';
import { newLetter, mergeLetters, draftOf, waiting, isDue } from '../web/compass/letters-data.js';

const letter = more => ({ ...newLetter(1), ...more });

test('a letter stays shut until its day, then waits to be opened', () => {
  const l = letter({ sealed: 5, opens: '2027-03-01' });
  assert.equal(isDue(l, '2027-02-28'), false);
  assert.equal(isDue(l, '2027-03-01'), true);
  assert.deepEqual(waiting([l], '2027-03-02'), [l]);
  assert.deepEqual(waiting([{ ...l, opened: 9 }], '2027-03-02'), []);
  assert.equal(draftOf([l]), undefined);
});

test('two computers’ letters merge, the latest change winning', () => {
  const old = letter({ id: 'a', text: 'one', at: 1 }), newer = { ...old, text: 'two', at: 2 }, other = letter({ id: 'b' });
  assert.deepEqual(mergeLetters([old], [newer, other]).map(l => l.text), ['two', '']);
  assert.equal(mergeLetters([newer], [old])[0].text, 'two');
});
