import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeQuotes, QUOTES_FILE } from '../web/quotes-model.js';
import { kindOf } from '../web/drive.js';

test('quotes: a damaged file reads as cards, empty ones dropped, ids unique', () => {
  const { quotes } = normalizeQuotes({ quotes: [null, { id: 'a', text: 'One' }, { id: 'a', by: 'Me' }, { id: 'b', text: '  ' }] });
  assert.deepEqual(quotes.map(q => [q.id, q.text, q.by]), [['a', 'One', ''], ['a_', '', 'Me']]);
  assert.deepEqual(normalizeQuotes('nonsense'), { quotes: [] });
});

test('quotes: the file never shows among your files (its only door is the button on Home)', () => {
  assert.equal(kindOf(QUOTES_FILE), null);
});
