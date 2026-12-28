import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../server/core/events.js';
import { Gateway } from '../server/core/gateway.js';
import { DEFAULT_SETTINGS, mergeDefaults } from '../server/core/vault.js';
import { startMockLm } from './helpers/mock-lmstudio.js';
import net from 'node:net';

// A port nothing listens on.
const closedPort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

const make = (url, extra = {}) => {
  const settings = mergeDefaults(DEFAULT_SETTINGS, { lmStudio: { baseUrl: url }, retry: { maxAttempts: 5, backoffMs: [5, 10, 20, 40, 80] }, ...extra });
  return new Gateway({ settings: () => settings, events: new EventBus() });
};

test('reads the model and its loaded context length', async () => {
  const lm = await startMockLm({ contextLength: 4096 });
  try {
    const g = make(lm.url);
    await g.refresh();
    assert.equal(g.status.state, 'loaded');
    assert.equal(g.status.contextLength, 4096);
  } finally { await lm.close(); }
});

test('refused connection is offline at once, with no retries', async () => {
  const g = make(`http://127.0.0.1:${await closedPort()}`);
  await g.refresh();
  assert.equal(g.status.state, 'offline');
  const t0 = Date.now();
  await assert.rejects(g.post(g.buildBody({ model: 'm', messages: [{ role: 'user', content: 'hi' }] })), e => e.code === 'offline' && e.attempts.length === 1);
  assert.ok(Date.now() - t0 < 1000);
});

test('gives up after the configured attempts', async () => {
  const lm = await startMockLm();
  try {
    for (let i = 0; i < 6; i++) lm.state.script.push({ status: 500 });
    const g = make(lm.url);
    await g.refresh();
    await assert.rejects(g.post(g.buildBody({ model: 'm', messages: [{ role: 'user', content: 'hi' }] })), e => e.attempts.length === 5);
    assert.equal(lm.state.requests.length, 5);
  } finally { await lm.close(); }
});

test('thinking on leaves reasoning_effort out', () => {
  const g = make('http://127.0.0.1:1234');
  assert.ok(!('reasoning_effort' in g.buildBody({ model: 'm', messages: [], thinking: true })));
  assert.equal(g.buildBody({ model: 'm', messages: [] }).reasoning_effort, 'none');
  assert.ok(DEFAULT_SETTINGS);
});

test('with no model chosen, the one LM Studio has loaded is used', async () => {
  const data = [{ id: 'nomic-embed', state: 'loaded' }, { id: 'idle', state: 'not-loaded' }, { id: 'ready', state: 'loaded' }];
  const fetchImpl = async () => new Response(JSON.stringify({ data }), { headers: { 'content-type': 'application/json' } });
  const g = new Gateway({ settings: () => ({ lmStudio: { baseUrl: 'http://x', model: '' } }), fetchImpl });
  const st = await g.refresh();
  assert.equal(st.state, 'loaded');
  assert.equal(st.model, 'ready');
  assert.equal(g.buildBody({ messages: [] }).model, 'ready');
  data[2].state = 'not-loaded';
  assert.equal((await g.refresh()).state, 'unloaded');
});

test('with no model chosen, a speech model is never picked and a tool-using one comes first', async () => {
  const data = [{ id: 'phonon-40m-multilingual', state: 'loaded', type: 'llm', loaded_context_length: 2048 },
    { id: 'plain', state: 'loaded', loaded_context_length: 32000 }, { id: 'gemma', state: 'loaded', loaded_context_length: 16384, capabilities: ['tool_use'] }];
  const g = new Gateway({ settings: () => ({ lmStudio: { baseUrl: 'http://x', model: '' } }), fetchImpl: async url => ({ ok: true, json: async () => ({ data: url.endsWith('/v1/models') ? data.map(m => ({ id: m.id })) : data }) }) });
  const st = await g.refresh();
  assert.equal(st.model, 'gemma');
  assert.ok(!st.available.includes('phonon-40m-multilingual'));
});

test('a streamed request asks for its token count too', () => {
  const g = new Gateway({ settings: () => ({ lmStudio: { model: 'm' } }) });
  assert.deepEqual(g.buildBody({ messages: [], stream: true }).stream_options, { include_usage: true });
  assert.equal(g.buildBody({ messages: [] }).stream_options, undefined);
});
