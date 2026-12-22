import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSuggestions, suggest } from '../server/core/suggest.js';
import { createApp, listen, stopApp } from '../server/index.js';
import { startMockLm } from './helpers/mock-lmstudio.js';
import { tmpDir, rm } from './helpers/util.js';

test('lines become pieces that can be typed straight on', () => {
  assert.deepEqual(parseSuggestions('1. getting a haircut\n- "making a cake"\n\nmoving house\nfourth one', 'So I was thinking about'), [' getting a haircut', ' making a cake', ' moving house']);
  assert.deepEqual(parseSuggestions('getting a haircut', 'thinking about '), ['getting a haircut']);
  assert.deepEqual(parseSuggestions(', and then we ship', 'We test it'), [', and then we ship']);
});

test('a half-typed word is finished, repeated text is dropped, seven words at most', () => {
  assert.deepEqual(parseSuggestions('thinking about lunch', 'I was thin'), ['king about lunch']);
  assert.deepEqual(parseSuggestions('I was thinking about lunch', 'So. I was thinking about'), [' lunch']);
  assert.deepEqual(parseSuggestions('one two three four five six seven eight nine', 'Count: '), ['one two three four five six seven']);
  assert.deepEqual(parseSuggestions('Here are three options:\n', 'x '), []);
});

test('it asks the model once, briefly, and asks nothing for an empty page', async () => {
  const seen = [];
  const gateway = {
    buildBody: o => o,
    post: async body => { seen.push(body); return { json: { choices: [{ message: { content: 'a plan\na list\na note' } }] } }; },
  };
  assert.deepEqual(await suggest(gateway, { before: 'We need ', title: 'Release' }), { suggestions: ['a plan', 'a list', 'a note'] });
  assert.equal(seen[0].maxTokens, 60); assert.match(seen[0].messages[0].content, /Release/); assert.equal(seen[0].messages.at(-1).content, 'We need');
  assert.deepEqual(await suggest(gateway, { before: '   ' }), { suggestions: [] });
  assert.equal(seen.length, 1);
});

test('the route answers from the model, and the hosted web app may use it', async () => {
  const lm = await startMockLm();
  const vault = tmpDir(), mods = tmpDir('mods');
  const app = await createApp({ vaultPath: vault, modulesDir: mods, desktop: false, quiet: true });
  try {
    await app.saveSettings({ lmStudio: { baseUrl: lm.url } });
    await listen(app, 0);
    lm.state.script.push({ content: 'getting a haircut\nmaking a cake\nmoving house' });
    const res = await fetch(`http://127.0.0.1:${app.port}/api/suggest`, { method: 'POST', headers: { Origin: 'https://open-benchroom.pages.dev', 'Content-Type': 'application/json' }, body: JSON.stringify({ before: 'So I was thinking about' }) });
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).suggestions, [' getting a haircut', ' making a cake', ' moving house']);
  } finally { await stopApp(app); await lm.close(); rm(vault); rm(mods); }
});
