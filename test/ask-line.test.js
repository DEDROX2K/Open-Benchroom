import test from 'node:test';
import assert from 'node:assert/strict';
import { askedLine, nearMatters } from '../web/ask-line-model.js';

test('a line starting with "/" and a space, or a few words, is a question', () => {
  assert.equal(askedLine('/ is this any good?'), 'is this any good?');
  assert.equal(askedLine('/what should I call it'), 'what should I call it');
  for (const line of ['/', '/ ', '/heading', '/heading 1', 'and / or this', 'we ask / tell', '']) assert.equal(askedLine(line), '', line);
});

test('a follow-up about the conversation does not drag the page\'s last paragraph along', () => {
  assert.equal(nearMatters('give me two names', 0), true);
  assert.equal(nearMatters('which of those two is better?', 2), false);
  assert.equal(nearMatters('make this stronger', 2), true);
});
