import test from 'node:test';
import assert from 'node:assert/strict';
import { daysLeft, expired, isTrashed, KEEP_DAYS } from '../web/trash-model.js';

const DAY = 86400000, now = Date.UTC(2027, 0, 2);
const file = ago => ({ appProperties: { trashed: String(now - ago * DAY) } });

test('a file is kept 30 days in the trash, then goes', () => {
  assert.equal(isTrashed({}), false);
  assert.equal(expired({}, now), false);
  assert.equal(daysLeft(file(0), now), KEEP_DAYS);
  assert.equal(daysLeft(file(29), now), 1);
  assert.equal(expired(file(29), now), false);
  assert.equal(expired(file(30), now), true);
});
