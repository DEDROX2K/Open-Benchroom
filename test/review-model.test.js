import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReview, reviewPrompt } from '../web/review-model.js';

const page = 'A fewe mistakes here.\nThis sentence is in order to be long.';

test('suggestions are read, quotes and list marks trimmed', () => {
  const got = parseReview('1. **QUOTE:** "fewe"\nBETTER: few\nWHY: spelling\n\nQUOTE: in order to be long\nBETTER: long\nWHY: wordy', page);
  assert.deepEqual(got.map(s => [s.quote, s.better, s.why]), [['fewe', 'few', 'spelling'], ['in order to be long', 'long', 'wordy']]);
});

test('words that are not on the page, repeats and non-changes are dropped', () => {
  const got = parseReview('QUOTE: not there\nBETTER: x\nQUOTE: fewe\nBETTER: fewe\nQUOTE: here\nBETTER: there\nQUOTE: here\nBETTER: now', page);
  assert.deepEqual(got.map(s => s.better), ['there']);
  assert.deepEqual(parseReview('GOOD', page), []);
});

test('a very long page is cut before it is sent', () => {
  assert.ok(reviewPrompt('a'.repeat(20000)).length < 9000);
});
