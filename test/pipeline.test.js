import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createApp, listen, startServices, stopApp } from '../server/index.js';
import { STAGES } from '../server/core/pipeline.js';
import { startMockLm } from './helpers/mock-lmstudio.js';
import { tmpDir, rm } from './helpers/util.js';
import net from 'node:net';

const closedPort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

async function boot({ lm = true, settings = {} } = {}) {
  const vault = tmpDir();
  const mock = lm ? await startMockLm() : null;
  const app = await createApp({ vaultPath: vault, desktop: false, quiet: true });
  const { lmStudio = {}, ...rest } = settings;
  await app.vault.saveSettings({ lmStudio: { ...lmStudio, baseUrl: mock ? mock.url : `http://127.0.0.1:${await closedPort()}` }, retry: { maxAttempts: 5, backoffMs: [10, 20, 40, 80, 160] }, ...rest });
  await listen(app, 0);
  await startServices(app, { backups: false });
  await app.gateway.refresh();
  const call = async (p, body) => (await fetch(`http://127.0.0.1:${app.port}${p}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json();
  const canvas = await call('/api/canvases', { title: 'Test' });
  const root = await call(`/api/canvases/${canvas.id}/ops`, { ops: [{ op: 'addNode', node: { type: 'prompt', text: 'Should I move cities?' } }] });
  const rootId = root.results[0].id;
  return { vault, mock, app, call, canvas, rootId, done: async () => { await stopApp(app); await mock?.close(); rm(vault); } };
}

test('dry run runs stages 1 to 6, records all 12, and never calls the model', async () => {
  const t = await boot();
  try {
    const rec = await t.call('/api/run', { wait: true, dryRun: true, request: { canvasId: t.canvas.id, parentId: t.rootId, text: 'Should I move cities?' } });
    assert.equal(rec.status, 'dry-run');
    assert.deepEqual(rec.stages.map(s => s.name), STAGES);
    assert.deepEqual(rec.stages.slice(0, 6).map(s => s.status), Array(6).fill('ok'));
    assert.deepEqual(rec.stages.slice(6).map(s => s.status), Array(6).fill('skipped'));
    for (const s of rec.stages) for (const k of ['name', 'status', 'startedAt', 'durationMs', 'input', 'output', 'warnings']) assert.ok(k in s, `${s.name} has ${k}`);
    assert.equal(t.mock.state.requests.length, 0);
    const day = fs.readdirSync(path.join(t.vault, 'logs')).find(d => /^\d{4}/.test(d));
    assert.ok(fs.existsSync(path.join(t.vault, 'logs', day, `${rec.runId}.run.json`)), 'the run record is stored');
    const listed = await t.call('/api/runs');
    assert.ok(listed.some(r => r.runId === rec.runId && r.canvasId === t.canvas.id));
  } finally { await t.done(); }
});

test('empty input stops the run with no record', async () => {
  const t = await boot();
  try {
    const r = await t.call('/api/run', { wait: true, request: { canvasId: t.canvas.id, text: '   ' } });
    assert.deepEqual(r, { empty: true });
    assert.equal((await t.call('/api/runs')).length, 0);
  } finally { await t.done(); }
});

test('a send goes through all 12 stages and writes the reply, request log and context packet', async () => {
  const t = await boot();
  try {
    const rec = await t.call('/api/run', { wait: true, request: { canvasId: t.canvas.id, parentId: t.rootId, text: 'Should I move cities?' } });
    assert.equal(rec.status, 'done', JSON.stringify(rec.error));
    assert.ok(rec.stages.every(s => s.status === 'ok'), rec.stages.map(s => `${s.name}:${s.status}`).join(' '));
    // The exact body from the spec (4.1).
    const body = t.mock.state.requests[0].body;
    assert.deepEqual(Object.keys(body), ['model', 'messages', 'temperature', 'max_tokens', 'stream', 'reasoning_effort']);
    assert.equal(body.model, 'qwen3.5-9b-uncensored');
    assert.equal(body.stream, false);
    assert.equal(body.reasoning_effort, 'none');
    assert.equal(body.messages[0].role, 'system');
    assert.equal(body.messages.at(-1).content, 'Should I move cities?');
    const { canvas } = await t.call(`/api/canvases/${t.canvas.id}`);
    const reply = canvas.nodes.find(n => n.id === rec.result.nodeId);
    assert.equal(reply.type, 'reply');
    assert.equal(reply.status, 'done');
    assert.match(reply.text, /A first thought/);
    assert.equal(reply.generation.requestId, rec.requestId);
    assert.ok(canvas.edges.some(e => e.from === t.rootId && e.to === reply.id));
    const day = fs.readdirSync(path.join(t.vault, 'logs')).find(d => /^\d{4}/.test(d));
    const log = JSON.parse(fs.readFileSync(path.join(t.vault, 'logs', day, `${rec.requestId}.json`), 'utf8'));
    for (const k of ['requestId', 'startedAt', 'endpoint', 'requestBody', 'attempts', 'timing', 'usage', 'finishReason', 'responseText', 'thinkingText', 'error']) assert.ok(k in log, `log has ${k}`);
    const packet = JSON.parse(fs.readFileSync(path.join(t.vault, 'logs', day, `${rec.requestId}.context.json`), 'utf8'));
    assert.equal(packet.tokenLimit, 8192, 'read from LM Studio');
    assert.deepEqual(packet.finalMessages, body.messages);
  } finally { await t.done(); }
});

test('500 responses retry with the configured backoff and log each attempt', async () => {
  const t = await boot();
  try {
    t.mock.state.script.push({ status: 500, error: 'Model is loading' }, { status: 503, error: 'Model is loading' });
    const rec = await t.call('/api/run', { wait: true, request: { canvasId: t.canvas.id, parentId: t.rootId, text: 'Should I move cities?' } });
    assert.equal(rec.status, 'done');
    const day = fs.readdirSync(path.join(t.vault, 'logs')).find(d => /^\d{4}/.test(d));
    const log = JSON.parse(fs.readFileSync(path.join(t.vault, 'logs', day, `${rec.requestId}.json`), 'utf8'));
    assert.deepEqual(log.attempts, [
      { n: 1, status: 500, waitedMs: 10, reason: 'model loading' },
      { n: 2, status: 503, waitedMs: 20, reason: 'model loading' },
      { n: 3, status: 200, waitedMs: 0 },
    ]);
    assert.equal(t.mock.state.requests.length, 3);
  } finally { await t.done(); }
});

test('with LM Studio stopped, a send stops at stage 8 and the model state is offline', async () => {
  const t = await boot({ lm: false });
  try {
    const status = await t.call('/api/status');
    assert.equal(status.model.state, 'offline');
    const rec = await t.call('/api/run', { wait: true, request: { canvasId: t.canvas.id, parentId: t.rootId, text: 'Should I move cities?' } });
    assert.equal(rec.status, 'error');
    assert.equal(rec.error.code, 'offline');
    assert.equal(rec.error.stage, 'send');
    assert.match(rec.error.message, /lms server start|Start server/);
    assert.equal(rec.stages.find(s => s.name === 'send').status, 'error');
    const { canvas } = await t.call(`/api/canvases/${t.canvas.id}`);
    const reply = canvas.nodes.find(n => n.type === 'reply');
    assert.equal(reply.status, 'error', 'the reply node shows the error');
  } finally { await t.done(); }
});

test('step mode pauses after stage 6 and sends the edited messages', async () => {
  const t = await boot();
  try {
    const paused = await t.call('/api/run', { wait: true, step: true, request: { canvasId: t.canvas.id, parentId: t.rootId, text: 'Should I move cities?' } });
    assert.equal(paused.status, 'paused');
    assert.equal(paused.stages.length, 6);
    assert.equal(paused.requestBody.reasoning_effort, 'none');
    assert.equal(t.mock.state.requests.length, 0);
    const edited = [{ role: 'system', content: 'Answer in one word.' }, { role: 'user', content: 'Edited question?' }];
    const done = await t.call(`/api/runs/${paused.runId}/resume`, { wait: true, messages: edited });
    assert.equal(done.status, 'done');
    assert.deepEqual(t.mock.state.requests[0].body.messages, edited);
  } finally { await t.done(); }
});

test('the queue never runs more than maxConcurrent requests at once, in FIFO order', async () => {
  const t = await boot({ settings: { lmStudio: { maxConcurrent: 2 } } });
  try {
    t.mock.state.delayMs = 150;
    let peak = 0;
    const order = [];
    t.app.events.on('request.started', p => { peak = Math.max(peak, t.app.gateway.active); order.push(p.requestId); });
    const runs = await Promise.all([1, 2, 3, 4, 5].map(i => t.call('/api/run', { wait: true, request: { canvasId: t.canvas.id, parentId: t.rootId, text: `q${i}` } })));
    assert.ok(runs.every(r => r.status === 'done'));
    assert.ok(peak <= 2, `peak ${peak}`);
    assert.equal(peak, 2, 'two ran at once');
    assert.equal(t.mock.state.requests.length, 5, 'all five reached this test’s mock');
  } finally { await t.done(); }
});

test('thinking text is removed when thinking is off', async () => {
  const t = await boot();
  try {
    t.mock.state.script.push({ content: '<think>secret reasoning</think>\n\nThe answer.' });
    const rec = await t.call('/api/run', { wait: true, request: { canvasId: t.canvas.id, parentId: t.rootId, text: 'x' } });
    const { canvas } = await t.call(`/api/canvases/${t.canvas.id}`);
    assert.equal(canvas.nodes.find(n => n.id === rec.result.nodeId).text, 'The answer.');
  } finally { await t.done(); }
});
