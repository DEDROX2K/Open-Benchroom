import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { ModelStarter, parseOutput } from '../server/core/modelStarter.js';

// A stand-in for the lms process: prints the given chunks, then exits with `code`.
function fakeSpawn(script) {
  const calls = [];
  const spawnImpl = (_bin, args) => {
    calls.push(args.join(' '));
    const { out = [], code = 0, hang = false } = script[args.includes('--estimate-only') ? 'estimate' : args[0]] || {};
    const child = new EventEmitter();
    child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
    child.kill = () => setImmediate(() => child.emit('close', null));
    setImmediate(async () => {
      for (const c of out) { child.stdout.emit('data', Buffer.from(c)); await new Promise(r => setImmediate(r)); }
      if (!hang) child.emit('close', code);
    });
    return child;
  };
  return { spawnImpl, calls };
}

// A gateway whose state moves along as lms "works".
function fakeGateway(states) {
  const gw = { cfg: { baseUrl: 'http://127.0.0.1:1234', model: 'qwen' }, status: { state: 'unknown' }, i: 0, setStatus(p) { Object.assign(gw.status, p); } };
  gw.refresh = async () => { const s = states[Math.min(gw.i++, states.length - 1)]; Object.assign(gw.status, s); return { ...gw.status }; };
  return gw;
}

const until = async (cond, ms = 2000) => { const t = Date.now(); while (!cond()) { if (Date.now() - t > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 5)); } };

test('lms output: ANSI codes and \\r progress redraws become lines with a percentage', () => {
  const lines = parseOutput('\x1b[32mLoading\x1b[0m model\r  12.5%\r  40%\n done');
  assert.deepEqual(lines.map(l => l.text), ['Loading model', '  12.5%', '  40%', ' done']);
  assert.deepEqual(lines.map(l => l.pct), [null, 12.5, 40, null]);
});

test('start runs server then load, records progress as one line, and ends ready', async () => {
  const { spawnImpl, calls } = fakeSpawn({ server: { out: ['Started the server on port 1234\n'] }, load: { out: ['Loading qwen\n', '10%\r', '55%\r', '100%\n'] } });
  const gw = fakeGateway([{ state: 'offline' }, { state: 'unloaded' }, { state: 'loaded', model: 'qwen', contextLength: 8192 }]);
  const events = [];
  const s = new ModelStarter({ gateway: gw, events: { emit: (n, p) => events.push([n, p]) }, lms: process.execPath, spawnImpl });
  const first = s.start();
  assert.equal(first.state, 'running');
  assert.equal(s.start().id, first.id, 'a second start while running returns the same job');
  await until(() => s.job.state !== 'running');
  const j = s.snapshot();
  assert.equal(j.state, 'done', j.error);
  assert.deepEqual(calls, ['server start --port 1234', 'load qwen --estimate-only -y', 'load qwen -y']);
  assert.deepEqual(j.steps.map(x => x.state), ['done', 'done', 'done']);
  assert.equal(j.lines.filter(l => l.pct != null).length, 1, 'progress redraws replace one line');
  assert.equal(j.progress, 100);
  assert.ok(j.lines.some(l => /Ready: qwen, context 8192/.test(l.text)));
  assert.ok(events.some(([n]) => n === 'model.start'));
});

test('a server that is already up and a model already loaded are skipped', async () => {
  const { spawnImpl, calls } = fakeSpawn({});
  const gw = fakeGateway([{ state: 'loaded', model: 'qwen' }]);
  const s = new ModelStarter({ gateway: gw, events: null, lms: process.execPath, spawnImpl });
  s.start();
  await until(() => s.job.state !== 'running');
  assert.equal(s.job.state, 'done');
  assert.deepEqual(calls, []);
  assert.deepEqual(s.job.steps.map(x => x.state), ['skipped', 'skipped', 'done']);
});

test('a failing load shows the error and what lms printed', async () => {
  const { spawnImpl } = fakeSpawn({ load: { out: ['Error: not enough memory\n'], code: 1 } });
  const gw = fakeGateway([{ state: 'unloaded' }]);
  const s = new ModelStarter({ gateway: gw, events: null, lms: process.execPath, spawnImpl });
  s.start();
  await until(() => s.job.state !== 'running');
  assert.equal(s.job.state, 'error');
  assert.match(s.job.error, /Loading qwen failed/);
  assert.ok(s.job.lines.some(l => /not enough memory/.test(l.text)));
  assert.deepEqual(s.job.steps.map(x => x.state), ['skipped', 'error', 'skipped']);
});

test('cancel stops a load in progress', async () => {
  const { spawnImpl } = fakeSpawn({ load: { out: ['5%\r'], hang: true } });
  const gw = fakeGateway([{ state: 'unloaded' }]);
  const s = new ModelStarter({ gateway: gw, events: null, lms: process.execPath, spawnImpl });
  s.start();
  await until(() => s.job.lines.some(l => l.pct === 5));
  s.cancel();
  assert.equal(s.job.state, 'cancelled');
  await new Promise(r => setTimeout(r, 20));
  assert.equal(s.job.state, 'cancelled', 'the killed process closing later does not change it');
});

test('a missing lms is a clear error, not a crash', async () => {
  const gw = fakeGateway([{ state: 'offline' }]);
  const s = new ModelStarter({ gateway: gw, events: null, lms: 'C:\\nope\\lms.exe', spawnImpl: () => { throw new Error('should not run'); } });
  s.start();
  await until(() => s.job.state !== 'running');
  assert.equal(s.job.state, 'error');
  assert.match(s.job.error, /wasn’t found/);
});

test('download asks lms for the starter model and finishes', async () => {
  const { spawnImpl, calls } = fakeSpawn({ get: { out: ['10%\r', '100%\n'] } });
  const s = new ModelStarter({ gateway: { cfg: {}, refresh: async () => ({}) }, events: null, lms: process.execPath, spawnImpl });
  s.download();
  for (let i = 0; i < 100 && s.running; i++) await new Promise(r => setTimeout(r, 10));
  assert.equal(s.snapshot().state, 'done');
  assert.ok(JSON.stringify(calls).includes('gemma-4-E4B'));
});
