// LM Studio client: request body, FIFO queue (max concurrent from settings), retries, cancel,
// and the model state shown in the footer. v0.3 is non-streaming; streaming arrives in v0.4.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { execFile } from 'node:child_process';

export const OFFLINE_HINT = 'LM Studio isn’t answering on 127.0.0.1:1234. Open LM Studio and start its server (Developer → Start server), or run "lms server start", then load your model.';

export class GatewayError extends Error {
  constructor(code, message, extra = {}) { super(message); this.code = code; Object.assign(this, extra); }
}

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(signal.reason);
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason); }, { once: true });
});

const isRefused = e => {
  const codes = [e?.code, e?.cause?.code, ...(e?.cause?.errors || []).map(x => x.code)];
  return codes.includes('ECONNREFUSED');
};

export class Gateway {
  constructor({ settings, events, logger, fetchImpl = globalThis.fetch }) {
    this.settings = settings; // () => current settings
    this.events = events; this.logger = logger; this.fetch = fetchImpl;
    this.active = 0; this.waiting = []; this.controllers = new Map();
    this.status = { state: 'unknown', model: null, available: [], missing: false, contextLength: null, error: null };
  }

  get cfg() { return this.settings().lmStudio; }
  url(p) { return this.cfg.baseUrl.replace(/\/+$/, '') + p; }

  setStatus(patch) {
    const before = this.status.state + '|' + this.status.model;
    this.status = { ...this.status, ...patch };
    if (before !== this.status.state + '|' + this.status.model) {
      this.events?.emit('model.state', { state: this.status.state, model: this.status.model });
    }
  }

  // ---------- model state ----------
  async refresh() {
    let ids;
    try {
      const r = await this.fetch(this.url('/v1/models'), { signal: AbortSignal.timeout(4000) });
      if (!r.ok) throw new GatewayError('http', `LM Studio answered ${r.status}`);
      ids = ((await r.json()).data || []).map(m => m.id).filter(Boolean);
    } catch (e) {
      this.setStatus({ state: 'offline', error: isRefused(e) ? OFFLINE_HINT : (e.message || 'LM Studio is not reachable') });
      return this.status;
    }
    const want = this.cfg.model;
    // LM Studio's own REST API (still on 127.0.0.1:1234) says whether a model is loaded and with what context length.
    let detail = null;
    try {
      const r = await this.fetch(this.url('/api/v0/models'), { signal: AbortSignal.timeout(4000) });
      if (r.ok) detail = ((await r.json()).data || []).find(m => m.id === want) || null;
    } catch { /* older LM Studio: fall back to /v1/models only */ }
    const available = ids.filter(id => !/embed|whisper|tts/i.test(id));
    const missing = !!want && !ids.includes(want) && !detail;
    let state = 'loaded';
    if (missing) state = 'unloaded';
    else if (detail?.state && detail.state !== 'loaded') state = detail.state === 'loading' ? 'loading' : 'unloaded';
    const contextLength = Number(detail?.loaded_context_length) || null;
    this.setStatus({ state, model: missing ? null : want, available, missing, contextLength, error: null });
    return this.status;
  }

  watch(ms = 5000) {
    this.refresh().catch(() => {});
    this.timer = setInterval(() => this.refresh().catch(() => {}), ms);
    this.timer.unref?.();
  }

  // Starts LM Studio's server and loads the configured model with the lms CLI (Windows).
  async startLmStudio() {
    const lms = path.join(os.homedir(), '.lmstudio', 'bin', process.platform === 'win32' ? 'lms.exe' : 'lms');
    if (!fs.existsSync(lms)) throw new GatewayError('no-lms', `LM Studio's command line tool wasn't found at ${lms}.`);
    const run = (args, timeout) => new Promise((resolve, reject) =>
      execFile(lms, args, { timeout, windowsHide: true }, (err, out, errOut) => err ? reject(new Error((errOut || err.message).trim())) : resolve(out)));
    const port = new URL(this.cfg.baseUrl).port || '1234';
    if ((await this.refresh()).state === 'offline') {
      this.setStatus({ state: 'loading' });
      await run(['server', 'start', '--port', port], 30000);
    }
    if ((await this.refresh()).state !== 'loaded' && this.cfg.model) {
      this.setStatus({ state: 'loading' });
      await run(['load', this.cfg.model, '-y'], 300000);
    }
    return this.refresh();
  }

  // ---------- queue (FIFO) ----------
  acquire(requestId) {
    const max = Math.max(1, Number(this.cfg.maxConcurrent) || 4);
    this.events?.emit('request.queued', { requestId, depth: this.waiting.length + (this.active >= max ? 1 : 0) });
    return new Promise(resolve => {
      const grant = () => {
        this.active++;
        let done = false;
        this.events?.emit('request.started', { requestId });
        resolve(() => { if (done) return; done = true; this.active--; this.next(); });
      };
      if (this.active < max && !this.waiting.length) grant();
      else this.waiting.push(grant);
    });
  }

  next() {
    const max = Math.max(1, Number(this.cfg.maxConcurrent) || 4);
    while (this.active < max && this.waiting.length) this.waiting.shift()();
  }

  get queueDepth() { return this.waiting.length; }

  // ---------- requests ----------
  // The exact body from the spec (section 4.1). Thinking stays off with reasoning_effort "none";
  // only when the user turns thinking on is the field left out.
  buildBody({ messages, model, temperature, maxTokens, thinking = false, stream = false }) {
    const body = {
      model: model || this.cfg.model,
      messages: messages.map(m => ({ role: m.role, content: m.content })),
      temperature,
      max_tokens: maxTokens,
      stream,
    };
    if (!thinking) body.reasoning_effort = 'none';
    return body;
  }

  cancel(requestId) {
    const c = this.controllers.get(requestId);
    if (!c) return false;
    c.abort(new GatewayError('cancelled', 'Cancelled'));
    return true;
  }

  // POST /v1/chat/completions with retries on 500/503. Returns { json, status, attempts }.
  async post(body, { requestId, signal } = {}) {
    const s = this.settings();
    const backoff = s.retry?.backoffMs || [1000, 2000, 4000, 8000, 16000];
    const maxAttempts = Math.max(1, s.retry?.maxAttempts || 5);
    const ctl = new AbortController();
    if (requestId) this.controllers.set(requestId, ctl);
    if (signal) signal.addEventListener('abort', () => ctl.abort(signal.reason), { once: true });
    const attempts = [];
    try {
      for (let n = 1; ; n++) {
        const attempt = { n, status: null, waitedMs: 0 };
        attempts.push(attempt);
        let res;
        try {
          res = await this.fetch(this.url('/v1/chat/completions'), {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
            signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(s.timeouts?.totalMs || 300000)]),
          });
        } catch (e) {
          if (ctl.signal.aborted) throw new GatewayError('cancelled', 'Cancelled', { attempts });
          if (e?.name === 'TimeoutError') { attempt.reason = 'timeout'; throw new GatewayError('timeout', 'No reply from the model in time.', { attempts }); }
          if (isRefused(e)) {
            attempt.reason = 'connection refused';
            this.setStatus({ state: 'offline', error: OFFLINE_HINT });
            throw new GatewayError('offline', OFFLINE_HINT, { attempts });
          }
          attempt.reason = e.message;
          throw new GatewayError('network', e.message, { attempts });
        }
        attempt.status = res.status;
        if (res.ok) {
          let json;
          try { json = await res.json(); }
          catch (e) {
            if (ctl.signal.aborted) throw new GatewayError('cancelled', 'Cancelled', { attempts });
            throw new GatewayError('bad-response', 'LM Studio sent a reply that isn’t JSON.', { attempts });
          }
          if (this.status.state !== 'loaded') this.setStatus({ state: 'loaded', model: body.model, error: null });
          return { json, status: res.status, attempts };
        }
        const text = await res.text().catch(() => '');
        attempt.reason = /load/i.test(text) ? 'model loading' : (text.slice(0, 200) || res.statusText || 'error');
        if ((res.status === 500 || res.status === 503) && n < maxAttempts) {
          attempt.waitedMs = backoff[Math.min(n - 1, backoff.length - 1)];
          this.events?.emit('request.retry', { requestId, attempt: n, status: res.status, waitMs: attempt.waitedMs });
          try { await sleep(attempt.waitedMs, ctl.signal); }
          catch { throw new GatewayError('cancelled', 'Cancelled', { attempts }); }
          continue;
        }
        const code = /context|too long|exceed/i.test(text) ? 'context' : 'http';
        throw new GatewayError(code, `LM Studio answered ${res.status}: ${attempt.reason}`, { attempts, status: res.status, raw: text });
      }
    } finally {
      if (requestId) this.controllers.delete(requestId);
    }
  }
}

// 4 characters per token, shown with "~" until LM Studio reports the real count.
export const estimateTokens = text => Math.ceil(String(text || '').length / 4);
export const estimateMessages = msgs => msgs.reduce((s, m) => s + estimateTokens(m.content) + 4, 0);
