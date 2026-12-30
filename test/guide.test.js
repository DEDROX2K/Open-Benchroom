import test from 'node:test';
import assert from 'node:assert/strict';
import { INTROS, TIPS, REST, fresh, introFor, nextTip, mayTip, found } from '../web/guide-model.js';

test('a screen is introduced once, and not at all with the guide off', () => {
  const s = fresh();
  assert.equal(introFor(s, 'home'), INTROS.home);
  s.seen.home = true;
  assert.equal(introFor(s, 'home'), null);
  assert.equal(introFor({ ...fresh(), off: true }, 'page'), null);
});

test("secrets: this screen's own first, none twice, no keys on a phone", () => {
  const s = fresh();
  const first = nextTip(s, 'workbench');
  assert.ok(first.on.includes('workbench'));
  s.known[first.id] = true;
  assert.notEqual(nextTip(s, 'workbench').id, first.id);
  assert.equal(nextTip(fresh(), 'workbench', { keys: false }).id, 'carry');
  for (const t of TIPS) s.known[t.id] = true;
  assert.equal(nextTip(s, 'workbench'), null);
  assert.equal(found(s), TIPS.length);
  assert.equal(new Set(TIPS.map(t => t.id)).size, TIPS.length);
});

test('it speaks of its own accord once a sitting, and not again for most of a day', () => {
  const s = { ...fresh(), last: 1000 };
  assert.equal(mayTip(s, 1000 + REST, false), true);
  assert.equal(mayTip(s, 1000 + REST - 1, false), false);
  assert.equal(mayTip(s, 1000 + REST, true), false);
});
