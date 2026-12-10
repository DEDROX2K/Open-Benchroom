import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDay, formatDay } from '../modules/journal/index.js';
import { parseChats, formatChats } from '../modules/quick-chat/index.js';

test('journal: format then parse gives the same day back', () => {
  const front = { format: 'benchroom-journal', version: 1, date: '2026-12-10', mood: 'tired: but ok', tags: ['move', 'work'] };
  const body = '# Morning\n\nLong day.\n\n---\n\nA rule above, and "quotes".\n';
  const text = formatDay(front, body);
  assert.ok(text.startsWith('---\nformat: benchroom-journal\nversion: 1\ndate: 2026-12-10\n'));
  const back = parseDay(text, '2026-12-10');
  assert.deepEqual(back.front, front);
  assert.equal(back.body, body);
  assert.equal(formatDay(back.front, back.body), text, 'a second round trip changes nothing');
});

test('journal: a file without frontmatter is all body, and CRLF is read', () => {
  assert.deepEqual(parseDay('just text', '2026-01-01').body, 'just text');
  const crlf = '---\r\nformat: benchroom-journal\r\nversion: 1\r\ndate: 2026-01-01\r\nmood: ""\r\ntags: []\r\n---\r\n\r\nHi\r\n';
  const d = parseDay(crlf, '2026-01-01');
  assert.equal(d.front.date, '2026-01-01');
  assert.equal(d.body.trim(), 'Hi');
});

test('quick chat: format then parse gives the same chats back', () => {
  const chats = [
    { id: 'q_1111-aaaa', title: 'How long to boil an egg', createdAt: '2026-12-10T09:02:00.000Z', messages: [
      { who: 'You', role: 'user', at: '2026-12-10T09:02:00.000Z', text: 'How long to boil an egg?' },
      { who: 'Model', role: 'assistant', at: '2026-12-10T09:02:05.000Z', text: '**Soft:** 6 min\n\n## Hard\n9 min' },
    ] },
    { id: 'q_2222-bbbb', title: 'Second', createdAt: '2026-12-10T10:00:00.000Z', messages: [
      { who: 'You', role: 'user', at: '2026-12-10T10:00:00.000Z', text: 'Line one\n\nLine two' },
    ] },
  ];
  const text = formatChats('2026-12-10', chats);
  assert.ok(text.startsWith('---\nformat: benchroom-quick\n'));
  assert.deepEqual(parseChats(text), chats);
});
