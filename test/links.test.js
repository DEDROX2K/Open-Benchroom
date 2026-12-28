import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isLink, bare, shortLabel, cardsIn, CARD, INLINE } from '../web/link-model.js';

test('a pasted link gets a short name, and only links shown as cards are listed', () => {
  assert.ok(isLink('https://example.com/a?b=1') && !isLink('see https://example.com'));
  assert.equal(shortLabel('https://github.com/DEDROX2K/Open-Benchroom'), 'DEDROX2K/Open-Benchroom');
  assert.equal(shortLabel('https://www.example.com/'), 'example.com');
  assert.equal(bare(`Benchroom${INLINE}`), 'Benchroom');
  assert.deepEqual(cardsIn(`[A${CARD}](https://a.com/x_(y)) [B${INLINE}](https://b.com) https://c.com`), ['https://a.com/x_(y)']);
});
