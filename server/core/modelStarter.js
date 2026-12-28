// Starting LM Studio and loading the model takes a while on this PC (minutes, for a model that does not fit
// in VRAM). This runs it as a job in the background with LM Studio's own CLI (lms), keeps every line it prints,
// and sends the job to the page as 'model.start' events, so the Model screen can show what is happening.
// One job at a time. Only the lms binary in the user's LM Studio folder is run, and it only talks to 127.0.0.1.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';

const MAX_LINES = 400;

// The one model the app offers to fetch (the website suggests the same one). LM Studio's own downloader gets it from
// Hugging Face and keeps it in LM Studio's models folder; the app itself downloads nothing.
export const STARTER_MODEL = {
  name: 'Gemma 4 E4B', size: '5 GB', match: /gemma-4-e4b-it-obliterated/i,
  url: 'https://huggingface.co/OBLITERATUS/gemma-4-E4B-it-OBLITERATED@q4_k_m',
};

export function lmsPath() {
  return path.join(os.homedir(), '.lmstudio', 'bin', process.platform === 'win32' ? 'lms.exe' : 'lms');
}

// lms draws progress bars with \r and ANSI colours: split into plain lines and pick out a percentage.
export function parseOutput(chunk) {
  // eslint-disable-next-line no-control-regex
  const plain = String(chunk).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
  return plain.split(/\r\n|\r|\n/).map(s => s.trimEnd()).filter(s => s.trim()).map(text => {
    const m = text.match(/(\d{1,3}(?:\.\d+)?)\s?%/);
    const pct = m ? Math.min(100, Number(m[1])) : null;
    return { text, pct };
  });
}

export class ModelStarter {
  constructor({ gateway, events, logger, lms = lmsPath(), spawnImpl = spawn }) {
    this.gateway = gateway; this.events = events; this.logger = logger; this.lms = lms; this.spawn = spawnImpl;
    this.job = null; this.child = null; this.emitTimer = null; this.n = 0;
  }

  get running() { return this.job?.state === 'running'; }

  snapshot() { return this.job ? { ...this.job, steps: this.job.steps.map(s => ({ ...s })), lines: this.job.lines.slice() } : null; }

  emit(now = false) {
    if (now) { clearTimeout(this.emitTimer); this.emitTimer = null; this.events?.emit('model.start', this.snapshot()); return; }
    if (this.emitTimer) return; // at most every 250 ms while lms prints progress
    this.emitTimer = setTimeout(() => { this.emitTimer = null; this.events?.emit('model.start', this.snapshot()); }, 250);
  }

  line(text, { pct = null, kind = 'out' } = {}) {
    const j = this.job; if (!j) return;
    const last = j.lines[j.lines.length - 1];
    // A progress bar redraws itself: replace the previous progress line instead of adding hundreds.
    if (pct != null && last?.pct != null && last.kind === kind) Object.assign(last, { at: Date.now(), text, pct });
    else j.lines.push({ at: Date.now(), text, pct, kind });
    if (j.lines.length > MAX_LINES) j.lines.splice(0, j.lines.length - MAX_LINES);
    if (pct != null) j.progress = pct;
    this.emit();
  }

  step(id, patch) {
    const s = this.job.steps.find(x => x.id === id);
    Object.assign(s, patch);
    if (patch.state === 'running') s.startedAt = Date.now();
    if (['done', 'error', 'skipped', 'cancelled'].includes(patch.state)) s.endedAt = Date.now();
    this.emit(true);
  }

  // Runs one lms command; resolves with its exit code. Output goes into the job's lines.
  run(args, timeoutMs, { progress = true } = {}) {
    return new Promise((resolve, reject) => {
      this.line(`> lms ${args.join(' ')}`, { kind: 'cmd' });
      let child;
      try { child = this.spawn(this.lms, args, { windowsHide: true }); } catch (e) { reject(e); return; }
      this.child = child;
      const timer = setTimeout(() => { this.line(`Gave up after ${Math.round(timeoutMs / 1000)} s.`, { kind: 'err' }); child.kill(); }, timeoutMs);
      const take = kind => d => { for (const l of parseOutput(d)) this.line(l.text, { pct: progress ? l.pct : null, kind }); };
      child.stdout?.on('data', take('out'));
      child.stderr?.on('data', take('err'));
      child.on('error', e => { clearTimeout(timer); this.child = null; reject(e); });
      child.on('close', code => { clearTimeout(timer); this.child = null; resolve(code); });
    });
  }

  // Every chat model downloaded in LM Studio, read from disk with `lms ls --json`, so it works with the server off.
  async listDownloaded() {
    if (!fs.existsSync(this.lms)) return { models: [], error: `LM Studio’s command line tool wasn’t found at ${this.lms}.` };
    return new Promise(resolve => {
      let out = '', child;
      try { child = this.spawn(this.lms, ['ls', '--json'], { windowsHide: true }); } catch (e) { resolve({ models: [], error: e.message }); return; }
      const timer = setTimeout(() => child.kill(), 20000);
      child.stdout?.on('data', d => { out += d; });
      child.on('error', e => { clearTimeout(timer); resolve({ models: [], error: e.message }); });
      child.on('close', () => {
        clearTimeout(timer);
        try {
          const models = JSON.parse(out).filter(m => m.type === 'llm').map(m => ({
            key: m.modelKey, name: m.displayName || m.modelKey, size: m.sizeBytes || 0, params: m.paramsString || '',
            quant: m.quantization?.name || '', maxContext: m.maxContextLength || null,
          }));
          resolve({ models });
        } catch { resolve({ models: [], error: 'Couldn’t read the model list from LM Studio.' }); }
      });
    });
  }

  // Starts the job and returns at once; follow it with snapshot() or the 'model.start' events.
  start() {
    if (this.running) return this.snapshot();
    const cfg = this.gateway.cfg;
    this.job = {
      id: ++this.n, state: 'running', startedAt: Date.now(), endedAt: null, model: cfg.model || null, progress: null, error: null,
      steps: [
        { id: 'server', label: 'Start LM Studio’s server', state: 'pending', startedAt: null, endedAt: null },
        { id: 'load', label: cfg.model ? `Load ${cfg.model}` : 'Load the model', state: 'pending', startedAt: null, endedAt: null },
        { id: 'check', label: 'Check it answers', state: 'pending', startedAt: null, endedAt: null },
      ],
      lines: [],
    };
    this.emit(true);
    this.work().catch(e => this.fail(e.message));
    return this.snapshot();
  }

  async work() {
    const j = this.job, gw = this.gateway, cfg = gw.cfg;
    if (!fs.existsSync(this.lms)) throw new Error(`LM Studio’s command line tool wasn’t found at ${this.lms}. Open LM Studio once, or start the server and load the model in LM Studio itself.`);
    const port = new URL(cfg.baseUrl).port || '1234';

    this.step('server', { state: 'running' });
    if ((await gw.refresh()).state !== 'offline') { this.line('The server is already running.', { kind: 'note' }); this.step('server', { state: 'skipped' }); }
    else {
      gw.setStatus({ state: 'loading' });
      const code = await this.run(['server', 'start', '--port', port], 60000);
      if (this.job !== j || j.state !== 'running') return;
      if (code !== 0 || (await gw.refresh()).state === 'offline') return this.fail('LM Studio’s server didn’t start. The lines above say why.', 'server');
      this.step('server', { state: 'done' });
    }

    this.step('load', { state: 'running' });
    if (gw.status.state === 'loaded') { this.line(`${gw.status.model} is already loaded.`, { kind: 'note' }); this.step('load', { state: 'skipped' }); }
    else if (!cfg.model) return this.fail('No model is loaded. Choose one here, or load one in LM Studio.', 'load');
    else {
      gw.setStatus({ state: 'loading' });
      // Show what the model needs before the long wait (memory estimate). Informational only.
      await this.run(['load', cfg.model, '--estimate-only', '-y'], 30000, { progress: false }).catch(() => {});
      if (this.job !== j || j.state !== 'running') return;
      const code = await this.run(['load', cfg.model, '-y'], 15 * 60000);
      if (this.job !== j || j.state !== 'running') return;
      if (code !== 0) return this.fail(`Loading ${cfg.model} failed. The lines above say why.`, 'load');
      this.step('load', { state: 'done' });
    }

    this.step('check', { state: 'running' });
    const st = await gw.refresh();
    if (st.state !== 'loaded') return this.fail(st.missing ? `LM Studio doesn’t list ${cfg.model}. Check the name in Settings → Model.` : `The model is ${st.state}.`, 'check');
    this.line(`Ready: ${st.model}${st.contextLength ? `, context ${st.contextLength} tokens` : ''}.`, { kind: 'note' });
    this.step('check', { state: 'done' });
    j.state = 'done'; j.endedAt = Date.now(); j.progress = 100;
    this.logger?.log(`Model ready after ${Math.round((j.endedAt - j.startedAt) / 1000)} s.`);
    this.emit(true);
  }

  fail(message, stepId) {
    const j = this.job; if (!j || j.state !== 'running') return;
    if (stepId) this.step(stepId, { state: 'error' });
    else for (const s of j.steps) if (s.state === 'running') s.state = 'error';
    for (const s of j.steps) if (s.state === 'pending') s.state = 'skipped';
    j.state = 'error'; j.error = message; j.endedAt = Date.now();
    this.line(message, { kind: 'err' });
    this.logger?.log('Model start failed:', message);
    this.gateway.refresh().catch(() => {});
    this.emit(true);
  }

  cancel() {
    const j = this.job; if (!j || j.state !== 'running') return this.snapshot();
    this.child?.kill();
    for (const s of j.steps) if (s.state === 'running' || s.state === 'pending') { s.state = 'cancelled'; s.endedAt = Date.now(); }
    j.state = 'cancelled'; j.endedAt = Date.now();
    this.line(j.kind === 'download' ? 'Cancelled. Check LM Studio’s Downloads if it carries on there.' : 'Cancelled. LM Studio may still finish loading on its own; use Unload to free the memory.', { kind: 'note' });
    this.gateway.refresh().catch(() => {});
    this.emit(true);
    return this.snapshot();
  }

  // Fetches STARTER_MODEL with `lms get`, as a job like the others so the screen shows its progress.
  download() {
    if (this.running) return this.snapshot();
    this.job = { id: ++this.n, state: 'running', kind: 'download', startedAt: Date.now(), endedAt: null, model: STARTER_MODEL.name, progress: null, error: null,
      steps: [{ id: 'download', label: `Download ${STARTER_MODEL.name} (about ${STARTER_MODEL.size})`, state: 'running', startedAt: Date.now(), endedAt: null }], lines: [] };
    this.emit(true);
    const j = this.job;
    (async () => {
      if (!fs.existsSync(this.lms)) return this.fail('LM Studio isn’t installed. Get it from lmstudio.ai, open it once, then press Download again.', 'download');
      const code = await this.run(['get', STARTER_MODEL.url, '--gguf', '-y'], 6 * 3600000);
      if (this.job !== j || j.state !== 'running') return;
      if (code !== 0) return this.fail('The download didn’t finish. The lines above say why; pressing Download again carries on.', 'download');
      this.step('download', { state: 'done' });
      j.state = 'done'; j.endedAt = Date.now(); j.progress = 100;
      this.emit(true);
    })().catch(e => this.fail(e.message, 'download'));
    return this.snapshot();
  }

  // Frees the model's memory. Runs as a short job of its own so the screen shows its output too.
  async unload() {
    if (this.running) this.cancel();
    if (!fs.existsSync(this.lms)) return { ok: false, error: `LM Studio’s command line tool wasn’t found at ${this.lms}.` };
    this.job = { id: ++this.n, state: 'running', kind: 'unload', startedAt: Date.now(), endedAt: null, model: this.gateway.cfg.model || null, progress: null, error: null,
      steps: [{ id: 'unload', label: 'Unload all models', state: 'running', startedAt: Date.now(), endedAt: null }], lines: [] };
    this.emit(true);
    let code;
    try { code = await this.run(['unload', '--all'], 60000); } catch (e) { this.fail(e.message, 'unload'); return { ok: false, error: e.message }; }
    if (code !== 0) { this.fail('Unloading failed. The lines above say why.', 'unload'); return { ok: false, error: this.job.error }; }
    this.step('unload', { state: 'done' });
    this.job.state = 'done'; this.job.endedAt = Date.now();
    await this.gateway.refresh().catch(() => {});
    this.emit(true);
    return { ok: true };
  }

  stop() { clearTimeout(this.emitTimer); if (this.running) this.child?.kill(); }
}
