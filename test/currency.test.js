import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guess, sign, CURRENCIES } from '../web/currency.js';

test('the money sign follows where the computer is, then its language', () => {
  assert.equal(guess('Asia/Calcutta', 'en-US'), 'INR');
  assert.equal(guess('Europe/Berlin', 'en-GB'), 'EUR');
  assert.equal(guess('Etc/UTC', 'en-GB'), 'GBP');
  assert.equal(guess('', 'xx'), 'USD');
  assert.equal(sign('INR'), '₹');
  for (const c of CURRENCIES) assert.ok(sign(c).length <= 4, c);
});
