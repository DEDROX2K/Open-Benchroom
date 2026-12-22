import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatName, loadChats, saveChats } from '../web/chat-model.js';

const memory = limit => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { if (v.length > limit) throw new Error('full'); m.set(k, v); }, removeItem: k => m.delete(k) }; };

test('a chat is named by its first question, else by its chatbot', () => {
  assert.equal(chatName([], 'Critic'), 'Critic');
  assert.equal(chatName([{ role: 'me', text: 'How far can the\nsensor see indoors?' }], 'Model'), 'How far can the senso…');
});

test('chats are saved per page and removed when the last one goes', () => {
  const s = memory(1e6);
  saveChats(s, 'a', { chats: [{ voice: 'model', messages: [] }], active: 0, min: true });
  assert.equal(loadChats(s, 'a').min, true);
  assert.deepEqual(loadChats(s, 'b').chats, []);
  saveChats(s, 'a', { chats: [], active: 0, min: false });
  assert.deepEqual(loadChats(s, 'a').chats, []);
});

test('when storage is full the words are kept and the model copy is dropped', () => {
  const s = memory(200);
  saveChats(s, 'a', { chats: [{ messages: [{ role: 'me', text: 'hi' }], canvas: { big: 'x'.repeat(500) } }], active: 0, min: false });
  const [chat] = loadChats(s, 'a').chats;
  assert.equal(chat.messages[0].text, 'hi');
  assert.equal(chat.canvas, undefined);
});
