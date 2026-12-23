// The Enter pipeline: 12 stages, each recorded for the Inspector.
// Dry run stops after stage 6 (the rest are recorded as skipped). Step mode pauses after stage 6
// with the full request body; resume() sends it, with the user's edited messages.
import { performance } from 'node:perf_hooks';
import { newId } from './canvasStore.js';
import { estimateTokens, estimateMessages, GatewayError, weighedWords } from './gateway.js';

export const STAGES = ['input', 'resolve', 'scope', 'compact', 'buildPrompt', 'budget', 'queue', 'send', 'receive', 'postProcess', 'write', 'hooks'];
const KEEP_RUNS = 200;

export class PipelineError extends Error {
  constructor(code, message, extra = {}) { super(message); this.code = code; Object.assign(this, extra); }
}

const clip = (s, n = 400) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n) + '…' : s; };
const nowIso = () => new Date().toISOString();

export class Pipeline {
  constructor({ gateway, logger, events, settings }) {
    this.gateway = gateway; this.logger = logger; this.events = events; this.settings = settings;
    this.sinks = new Map();      // where a reply goes: 'canvas' (core), 'quick' (quick-chat), …
    this.providers = {};         // filled by modules: voice(id), lens(id), compact(ctx), modeRules(ctx), tweaks(ctx)
    this.hookRunner = async () => []; // set by the module loader
    this.runs = new Map();
    this.live = new Map();       // runId → ctx, for paused (step) runs, cancel and retrying a failed write
  }

  registerSink(name, sink) { this.sinks.set(name, sink); return () => this.sinks.delete(name); }
  provide(name, fn) { this.providers[name] = fn; return () => { if (this.providers[name] === fn) delete this.providers[name]; }; }

  listRuns(limit = 50) { return [...this.runs.values()].slice(-limit).reverse().map(summary); }
  async getRun(runId) { return this.runs.get(runId) || this.logger.readRun(runId); }

  remember(rec) {
    this.runs.delete(rec.runId); this.runs.set(rec.runId, rec);
    while (this.runs.size > KEEP_RUNS) this.runs.delete(this.runs.keys().next().value);
  }

  // ---------- entry points ----------
  // onStart(runId) is called as soon as the run exists, so a caller can answer before it finishes.
  async run(request, { dryRun = false, step = false, onStart } = {}) {
    const s = this.settings();
    const ctx = { runId: newId('run'), requestId: newId('r'), raw: request || {}, settings: s, warnings: [], dryRun, step, abort: new AbortController() };
    const rec = {
      runId: ctx.runId, requestId: ctx.requestId, createdAt: nowIso(), kind: dryRun ? 'dry-run' : step ? 'step' : 'send',
      status: 'running', private: false, stages: [], result: null,
    };
    ctx.rec = rec;
    // Stage 1 first: empty input stops the run with no record at all.
    await this.stage(ctx, 'input', stInput);
    if (ctx.empty) return { empty: true };
    this.remember(rec);
    this.events?.emit('run.stage', { runId: ctx.runId, stage: rec.stages[0] });
    onStart?.(ctx.runId);
    this.live.set(ctx.runId, ctx);
    try {
      for (const name of STAGES.slice(1, 6)) await this.stage(ctx, name, STAGE_FNS[name].bind(this));
      if (dryRun) {
        for (const name of STAGES.slice(6)) this.skip(ctx, name, 'dry run');
        return await this.finish(ctx, { status: 'dry-run' });
      }
      if (step) {
        rec.status = 'paused';
        rec.pausedAfter = 'budget';
        rec.requestBody = this.requestBody(ctx);
        this.events?.emit('run.paused', { runId: ctx.runId, requestBody: rec.requestBody });
        return rec;
      }
      return await this.continueRun(ctx);
    } catch (e) { return this.fail(ctx, e); }
  }

  async resume(runId, { messages } = {}) {
    const ctx = this.live.get(runId);
    if (!ctx || ctx.rec.status !== 'paused') throw new PipelineError('not-paused', 'That run isn’t waiting to be sent.');
    if (messages !== undefined) {
      if (!Array.isArray(messages) || !messages.every(m => m && ['system', 'user', 'assistant'].includes(m.role) && typeof m.content === 'string')) {
        throw new PipelineError('bad-messages', 'Messages must be a list of { role: system|user|assistant, content: text }.');
      }
      ctx.messages = messages.map(m => ({ role: m.role, content: m.content, source: m.source || 'edited' }));
      ctx.edited = true;
      ctx.tokenEstimate = estimateMessages(ctx.messages);
    }
    ctx.rec.status = 'running';
    delete ctx.rec.pausedAfter;
    try { return await this.continueRun(ctx); }
    catch (e) { return this.fail(ctx, e); }
  }

  async continueRun(ctx) {
    for (const name of STAGES.slice(6)) await this.stage(ctx, name, STAGE_FNS[name].bind(this));
    return this.finish(ctx, ctx.result);
  }

  // Retry only the write stage (the reply text is kept in memory).
  async retryWrite(runId) {
    const ctx = this.live.get(runId);
    if (!ctx || !ctx.rec.writeFailed) throw new PipelineError('nothing-to-retry', 'There is no failed write to retry for that run.');
    ctx.rec.stages = ctx.rec.stages.filter(s => s.name !== 'write' && s.name !== 'hooks');
    ctx.rec.status = 'running'; delete ctx.rec.writeFailed;
    try {
      await this.stage(ctx, 'write', stWrite.bind(this));
      await this.stage(ctx, 'hooks', stHooks.bind(this));
      return this.finish(ctx, ctx.result);
    } catch (e) { return this.fail(ctx, e); }
  }

  cancel(runId) {
    const ctx = this.live.get(runId);
    if (!ctx) return false;
    if (ctx.rec.status === 'paused') { this.fail(ctx, new PipelineError('cancelled', 'Cancelled before sending')); return true; }
    ctx.abort.abort(new GatewayError('cancelled', 'Cancelled'));
    this.gateway.cancel(ctx.requestId);
    return true;
  }

  // ---------- plumbing ----------
  async stage(ctx, name, fn) {
    const st = { name, status: 'running', startedAt: nowIso(), durationMs: 0, input: null, output: null, warnings: [] };
    ctx.rec.stages.push(st);
    const announce = name !== 'input'; // input is announced once we know the run isn't empty
    if (announce) this.events?.emit('run.stage', { runId: ctx.runId, stage: st });
    const t0 = performance.now();
    try {
      if (ctx.abort.signal.aborted) throw new PipelineError('cancelled', 'Cancelled');
      await fn(ctx, st);
      if (st.status === 'running') st.status = 'ok';
    } catch (e) {
      st.status = e.code === 'cancelled' ? 'cancelled' : 'error';
      st.error = { code: e.code || 'error', message: e.message };
      throw e;
    } finally {
      st.durationMs = Math.round((performance.now() - t0) * 10) / 10;
      if (announce) this.events?.emit('run.stage', { runId: ctx.runId, stage: st });
    }
  }

  skip(ctx, name, why) {
    const st = { name, status: 'skipped', startedAt: nowIso(), durationMs: 0, input: null, output: null, warnings: [why] };
    ctx.rec.stages.push(st);
    this.events?.emit('run.stage', { runId: ctx.runId, stage: st });
  }

  async finish(ctx, result) {
    const rec = ctx.rec;
    rec.status = result?.status === 'dry-run' ? 'dry-run' : 'done';
    rec.result = result || { status: 'done' };
    rec.finishedAt = nowIso();
    if (ctx.tokenEstimate != null) rec.tokenEstimate = ctx.tokenEstimate;
    if (!ctx.dryRun && !rec.writeFailed) this.live.delete(ctx.runId);
    if (ctx.dryRun) this.live.delete(ctx.runId);
    await this.persist(ctx);
    this.events?.emit('run.finished', { runId: rec.runId, nodeId: rec.result.nodeId ?? null, status: rec.status });
    return rec;
  }

  async fail(ctx, e) {
    const rec = ctx.rec;
    const code = e.code || 'error';
    const failed = rec.stages.find(s => s.status === 'error' || s.status === 'cancelled');
    for (const name of STAGES) if (!rec.stages.some(s => s.name === name)) rec.stages.push({ name, status: 'not-run', startedAt: null, durationMs: 0, input: null, output: null, warnings: [] });
    rec.status = code === 'cancelled' ? 'cancelled' : 'error';
    rec.error = { code, message: e.message, stage: failed?.name ?? null, hint: e.hint };
    rec.result = { status: rec.status, nodeId: ctx.nodeId ?? null, text: ctx.text ?? null };
    rec.finishedAt = nowIso();
    ctx.release?.(e?.code === 'cancelled'); ctx.release = null;
    if (ctx.sink && ctx.nodeId && code !== 'write') {
      try { await ctx.sink.fail?.(ctx, { status: code === 'cancelled' ? 'cancelled' : 'error', error: e.message, code }); }
      catch (err) { this.logger.log('Could not mark the reply as failed:', err); }
    }
    if (code === 'write') rec.writeFailed = true; else this.live.delete(ctx.runId);
    await this.writeRequestLog(ctx, e).catch(err => this.logger.log('Request log failed:', err));
    await this.persist(ctx);
    this.events?.emit('run.finished', { runId: rec.runId, nodeId: ctx.nodeId ?? null, status: rec.status, error: rec.error });
    return rec;
  }

  async persist(ctx) {
    try { await this.logger.writeRun(ctx.rec, { isPrivate: !!ctx.target?.isPrivate }); }
    catch (e) { this.logger.log('Could not save the run record:', e); }
  }

  requestBody(ctx) {
    const t = ctx.target;
    return this.gateway.buildBody({ messages: ctx.messages, model: t.model, temperature: t.temperature, maxTokens: ctx.request.inspect || t.thinking ? Math.max(t.maxTokens, 2400) : t.maxTokens, thinking: t.thinking, inspect: ctx.request.inspect }); // thinking needs room of its own
  }

  async writeRequestLog(ctx, error = null) {
    if (!ctx.requestBody) return null;
    const record = {
      requestId: ctx.requestId,
      startedAt: ctx.sentAt || nowIso(),
      endpoint: `POST ${this.gateway.url('/v1/chat/completions')}`,
      requestBody: ctx.requestBody,
      attempts: ctx.attempts || error?.attempts || [],
      timing: ctx.timing || { queuedMs: ctx.queuedMs ?? null, firstTokenMs: null, totalMs: null },
      usage: ctx.usage || null,
      finishReason: ctx.finishReason || null,
      responseText: ctx.text ?? null,
      thinkingText: ctx.thinkingText ?? null,
      error: error ? { code: error.code || 'error', message: error.message } : null,
    };
    const file = await this.logger.writeRequest(record, { isPrivate: !!ctx.target?.isPrivate });
    ctx.requestLogPath = file;
    return file;
  }
}

const summary = r => ({ canvasId: r.canvasId ?? null, chatId: r.chatId ?? null, runId: r.runId, requestId: r.requestId, createdAt: r.createdAt, kind: r.kind, status: r.status, private: r.private, label: r.label, result: r.result, error: r.error });

// ---------- stages ----------
// 1. input: normalize text, excerpt, @mentions and a /command.
async function stInput(ctx, st) {
  const r = ctx.raw;
  const text = String(r.text ?? '').replace(/\r\n/g, '\n').trim();
  const attachments = Array.isArray(r.attachments) ? r.attachments : [];
  st.input = { text: clip(text), attachments: attachments.length, excerpt: r.excerpt ? clip(r.excerpt, 200) : null };
  if (!text && !attachments.length) { ctx.empty = true; return; }
  const slash = text.match(/^\/([a-z][\w-]*)\s*([\s\S]*)$/i);
  const mentions = [...text.matchAll(/(^|\s)@([a-z0-9][\w-]*)/gi)].map(m => m[2].toLowerCase());
  ctx.request = {
    text, attachments, excerpt: r.excerpt ? String(r.excerpt) : null, mentions,
    command: slash ? { name: slash[1].toLowerCase(), args: slash[2] } : null,
    sink: r.sink || 'canvas', canvasId: r.canvasId || null, parentId: r.parentId || null, chatId: r.chatId || null,
    voice: r.voice || null, lens: r.lens || null, mode: r.mode || null, tweaks: r.tweaks || null,
    model: r.model || null, temperature: r.temperature, maxTokens: r.maxTokens, thinking: r.thinking,
    private: !!r.private, position: r.position || null, inspect: !!r.inspect,
    memory: typeof r.memory === 'string' ? r.memory.trim().slice(0, 6000) : '', // the user's memory file, sent by the page
  };
  ctx.rec.label = clip(text, 80);
  st.output = { text: clip(text), mentions, command: ctx.request.command, sink: ctx.request.sink };
}

// 2. resolve: where it goes, which voice/lens/mode, and the model settings.
async function stResolve(ctx, st) {
  const q = ctx.request, s = ctx.settings, warn = w => { st.warnings.push(w); ctx.warnings.push(w); };
  st.input = { sink: q.sink, canvasId: q.canvasId, parentId: q.parentId, voice: q.voice, lens: q.lens, mode: q.mode };
  const sink = this.sinks.get(q.sink);
  if (!sink) throw new PipelineError('no-sink', `Nothing handles "${q.sink}" replies (is its module off?).`);
  ctx.sink = sink;
  const base = await sink.resolve(ctx);
  let voice = null, lens = null;
  const voiceId = q.voice || q.mentions[0] || null;
  if (voiceId) {
    if (this.providers.voice) voice = await this.providers.voice(voiceId, ctx);
    if (!voice) warn(this.providers.voice ? `No voice "${voiceId}"; the default model voice answers.` : 'Voices are off; the default model voice answers.');
  }
  if (q.lens) {
    if (this.providers.lens) lens = await this.providers.lens(q.lens, ctx);
    if (!lens) warn(this.providers.lens ? `No lens "${q.lens}"; answering without it.` : 'Lenses are off; answering without a lens.');
  }
  const d = s.defaults || {};
  let tweaks = q.tweaks || null;
  if (this.providers.tweaks) tweaks = await this.providers.tweaks(ctx, tweaks);
  const thinking = q.thinking ?? (q.inspect || (tweaks?.thinking ?? d.thinking ?? false)); // inspecting without a choice: think, so there is something to show
  ctx.target = {
    ...base, voice, lens, tweaks,
    mode: q.mode || base.mode || 'free',
    model: q.model || voice?.defaultModel || s.lmStudio.model,
    temperature: q.temperature ?? tweaks?.creativity ?? d.temperature ?? 0.7,
    maxTokens: q.maxTokens ?? tweaks?.maxTokens ?? d.maxTokens ?? 800,
    thinking: !!thinking,
    isPrivate: !!(base.isPrivate || q.private),
  };
  ctx.rec.private = ctx.target.isPrivate;
  ctx.rec.canvasId = base.canvasId ?? null;
  ctx.rec.chatId = base.chatId ?? null;
  st.output = {
    sink: q.sink, mode: ctx.target.mode, voice: voice?.id ?? null, lens: lens?.id ?? null, model: ctx.target.model,
    temperature: ctx.target.temperature, maxTokens: ctx.target.maxTokens, thinking: ctx.target.thinking, private: ctx.target.isPrivate,
    parent: base.parentNode ? { id: base.parentNode.id, type: base.parentNode.type } : null,
  };
}

// 3. scope: what the model may see, and what it may not (with reasons).
async function stScope(ctx, st) {
  st.input = { rules: ctx.sink.scopeRules?.(ctx) || 'thread' };
  st.warnings.push(...await this.hookRunner('beforeScope', ctx));
  const { included = [], excluded = [] } = await ctx.sink.scope(ctx);
  ctx.scoped = { included: included.map(i => ({ ...i, tokens: estimateTokens(i.text) })), excluded };
  st.output = {
    included: ctx.scoped.included.map(i => ({ id: i.id, who: i.who, reason: i.reason, tokens: i.tokens, text: clip(i.text, 120) })),
    excluded: excluded.map(x => ({ id: x.id, reason: x.reason })),
  };
}

// 4. compact: shrink the context if it doesn't fit (the context module does the summarising).
async function stCompact(ctx, st) {
  const limit = contextLimit(this, ctx);
  const total = ctx.scoped.included.reduce((a, i) => a + i.tokens, 0) + estimateTokens(ctx.request.text);
  st.input = { tokens: total, limit };
  ctx.summarized = [];
  if (limit && total > limit * 0.85) {
    if (this.providers.compact) {
      const out = await this.providers.compact(ctx); // must throw on failure: never send a partial context
      ctx.scoped.included = out.included;
      ctx.summarized = out.summarized || [];
    } else st.warnings.push('Over 85% of the context limit and nothing can compact it (the context module is off).');
  }
  st.output = { summarized: ctx.summarized, included: ctx.scoped.included.length };
}

// 5. buildPrompt: system prompt (voice/lens, mode rules, tweak instructions), the thread, the message.
async function stBuildPrompt(ctx, st) {
  const t = ctx.target, q = ctx.request;
  const parts = [];
  if (t.voice?.systemPrompt) parts.push({ source: `voice:${t.voice.id}`, text: t.voice.systemPrompt });
  if (t.lens?.systemPrompt) parts.push({ source: `lens:${t.lens.id}`, text: t.lens.systemPrompt });
  if (!parts.length) parts.push({ source: 'default', text: 'You are a thoughtful assistant on Open Benchroom, a local thinking bench. Be concrete and specific to what the user wrote.' });
  if (q.memory) parts.push({ source: 'memory', text: `What to remember about the user (from their memory file; use it quietly, don't recite it):\n${q.memory}` });
  if (this.providers.modeRules) for (const r of (await this.providers.modeRules(ctx)) || []) parts.push(r);
  for (const ins of t.tweaks?.instructions || []) parts.push({ source: `tweak:${ins.control}`, text: ins.text });
  const messages = [{ role: 'system', content: parts.map(p => p.text).join('\n\n'), source: parts.map(p => p.source).join(' + ') }];
  for (const i of ctx.scoped.included) {
    const role = i.role === 'assistant' ? 'assistant' : 'user';
    messages.push({ role, content: i.who && role === 'assistant' && i.who !== 'Model' ? `[${i.who}] ${i.text}` : i.text, source: `${i.reason}:${i.id}` });
  }
  const text = q.excerpt ? `> ${q.excerpt.replace(/\n/g, '\n> ')}\n\n${q.text}` : q.text;
  messages.push({ role: 'user', content: text, source: q.excerpt ? 'input+excerpt' : 'input' });
  ctx.messages = messages;
  ctx.systemParts = parts;
  st.input = { parts: parts.map(p => p.source), thread: ctx.scoped.included.length };
  st.output = { instructions: parts.map(p => ({ source: p.source, text: clip(p.text, 300) })), messages: messages.map(m => ({ role: m.role, source: m.source, chars: m.content.length })) };
}

// 6. budget: estimate tokens (~4 chars each), warn above 85%, stop above 100%.
async function stBudget(ctx, st) {
  const limit = contextLimit(this, ctx);
  ctx.tokenEstimate = estimateMessages(ctx.messages);
  st.input = { messages: ctx.messages.length };
  st.output = { tokenEstimate: ctx.tokenEstimate, tokenLimit: limit, percent: limit ? Math.round(ctx.tokenEstimate / limit * 100) : null };
  if (!limit) { st.warnings.push('The context token limit isn’t set. Set it in Settings → Model to match the loaded model.'); return; }
  if (ctx.tokenEstimate > limit) {
    throw new PipelineError('over-budget', `This needs ~${ctx.tokenEstimate} tokens but the limit is ${limit}. Compact the thread or trim it, then send again.`);
  }
  if (ctx.tokenEstimate > limit * 0.85) st.warnings.push(`~${Math.round(ctx.tokenEstimate / limit * 100)}% of the context limit.`);
}

// 7. queue: wait for one of the gateway's slots (FIFO).
async function stQueue(ctx, st) {
  st.input = { queueDepth: this.gateway.queueDepth };
  await ctx.sink.begin?.(ctx); // shows the reply node as queued
  const t0 = performance.now();
  const got = this.gateway.acquire(ctx.requestId);
  const aborted = new Promise((_, reject) => ctx.abort.signal.addEventListener('abort', () => reject(new PipelineError('cancelled', 'Cancelled while queued')), { once: true }));
  try { ctx.release = await Promise.race([got, aborted]); }
  catch (e) { got.then(release => release()); throw e; }
  ctx.queuedMs = Math.round(performance.now() - t0);
  st.output = { queuedMs: ctx.queuedMs };
}

// 8. send: the HTTP request. Retries on 500/503 happen here, with the spec's backoff.
async function stSend(ctx, st) {
  ctx.requestBody = this.requestBody(ctx); // from ctx.messages, which step mode may have edited
  ctx.sentAt = nowIso();
  if (ctx.rec) { ctx.rec.endpoint = `POST ${this.gateway.url('/v1/chat/completions')}`; ctx.rec.requestBody = ctx.requestBody; } // the API tab shows exactly what was sent
  st.input = { endpoint: `POST ${this.gateway.url('/v1/chat/completions')}`, body: { ...ctx.requestBody, messages: `${ctx.requestBody.messages.length} messages` } };
  await ctx.sink.sending?.(ctx);
  const t0 = performance.now();
  try {
    const onDelta = d => { if (ctx.rec) ctx.rec.live = d; }; // read by GET /api/runs/:id while it is written
    const out = await this.gateway.post(ctx.requestBody, { requestId: ctx.requestId, signal: ctx.abort.signal, onDelta });
    ctx.http = out; ctx.attempts = out.attempts;
  } catch (e) {
    ctx.attempts = e.attempts;
    if (e.code === 'offline') e.hint = 'Start LM Studio’s server and load the model, then try again.';
    throw e;
  } finally {
    ctx.sendMs = Math.round(performance.now() - t0);
  }
  st.output = { status: ctx.http.status, attempts: ctx.attempts };
  for (const a of ctx.attempts) if (a.status && a.status >= 500) st.warnings.push(`Attempt ${a.n}: ${a.status} (${a.reason}), waited ${a.waitedMs} ms`);
}

// 9. receive: the reply text, usage and timing.
async function stReceive(ctx, st) {
  const j = ctx.http.json || {};
  const choice = j.choices?.[0] || {};
  ctx.rawText = String(choice.message?.content ?? '');
  ctx.thinkingText = choice.message?.reasoning_content || choice.message?.reasoning || null;
  ctx.finishReason = choice.finish_reason || null;
  ctx.usage = j.usage || null;
  ctx.timing = { queuedMs: ctx.queuedMs ?? 0, firstTokenMs: ctx.sendMs, totalMs: ctx.sendMs };
  ctx.release?.(); ctx.release = null;
  if (ctx.rec) ctx.rec.response = { status: ctx.http.status, finishReason: ctx.finishReason, usage: ctx.usage, timing: ctx.timing, text: ctx.rawText, thinking: ctx.thinkingText };
  if (ctx.rec) { delete ctx.rec.live; if (choice.logprobs) ctx.rec.response.words = weighedWords(choice.logprobs); }
  const est = ctx.tokenEstimate, real = ctx.usage?.prompt_tokens;
  st.input = { status: ctx.http.status };
  st.output = { chars: ctx.rawText.length, finishReason: ctx.finishReason, usage: ctx.usage, timing: ctx.timing,
    estimate: est, estimateDiff: real != null ? real - est : null, text: clip(ctx.rawText, 300) };
  if (real != null) this.logger.log(`Token estimate ~${est}, real ${real} (diff ${real - est}) for ${ctx.requestId}`);
}

// 10. postProcess: drop thinking when it's off, trim, retry once on an empty reply.
async function stPostProcess(ctx, st) {
  st.input = { chars: ctx.rawText.length, thinking: ctx.target.thinking };
  const clean = raw => {
    let t = raw;
    if (!ctx.target.thinking) t = t.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s\S]*?<\/think>/i, '');
    return t.trim();
  };
  let text = clean(ctx.rawText);
  if (!text && !ctx.retriedEmpty) {
    ctx.retriedEmpty = true;
    st.warnings.push('Empty reply: retried once.');
    ctx.release = await this.gateway.acquire(ctx.requestId);
    try {
      const out = await this.gateway.post(ctx.requestBody, { requestId: ctx.requestId, signal: ctx.abort.signal });
      ctx.http = out; ctx.attempts = [...(ctx.attempts || []), ...out.attempts];
      const choice = out.json?.choices?.[0] || {};
      ctx.rawText = String(choice.message?.content ?? '');
      ctx.finishReason = choice.finish_reason || ctx.finishReason;
      ctx.usage = out.json?.usage || ctx.usage;
    } finally { ctx.release?.(); ctx.release = null; }
    text = clean(ctx.rawText);
  }
  if (!text) throw new PipelineError('empty', 'The model sent back an empty reply.');
  if (ctx.finishReason === 'length') st.warnings.push('The reply hit the max tokens limit and may be cut off.');
  ctx.text = text;
  st.output = { chars: text.length, text: clip(text, 300) };
}

// 11. write: the reply node (or chat message), request log and context packet.
async function stWrite(ctx, st) {
  st.input = { sink: ctx.request.sink, chars: ctx.text.length };
  try {
    await this.writeRequestLog(ctx);
    ctx.contextPacketPath = await this.logger.writeContextPacket(contextPacket(this, ctx), { isPrivate: !!ctx.target.isPrivate });
    ctx.result = { status: 'done', ...(await ctx.sink.write(ctx)) };
  } catch (e) {
    throw new PipelineError('write', `Couldn’t save the reply: ${e.message}`, { cause: e });
  }
  st.output = { ...ctx.result, requestLog: ctx.requestLogPath, contextPacket: ctx.contextPacketPath };
}

// 12. hooks: modules run after the save. A failing hook is logged and doesn't undo anything.
async function stHooks(ctx, st) {
  st.input = { hooks: ['afterResponse', 'onSave'] };
  const warnings = [...await this.hookRunner('afterResponse', ctx), ...await this.hookRunner('onSave', ctx)];
  st.warnings.push(...warnings);
  for (const w of warnings) this.logger.log('Hook:', w);
  st.output = { ran: true };
}

const STAGE_FNS = { resolve: stResolve, scope: stScope, compact: stCompact, buildPrompt: stBuildPrompt, budget: stBudget,
  queue: stQueue, send: stSend, receive: stReceive, postProcess: stPostProcess, write: stWrite, hooks: stHooks };

function contextLimit(p, ctx) { return Number(ctx.settings.contextTokenLimit) || p.gateway.status.contextLength || null; }

function contextPacket(p, ctx) {
  return {
    requestId: ctx.requestId,
    nodeId: ctx.nodeId ?? null,
    included: ctx.scoped.included.map(i => ({ nodeId: i.id, reason: i.reason, tokens: i.tokens })),
    summarized: ctx.summarized || [],
    excluded: ctx.scoped.excluded.map(x => ({ nodeId: x.id, reason: x.reason })),
    tokenCount: ctx.usage?.prompt_tokens ?? ctx.tokenEstimate,
    tokenLimit: contextLimit(p, ctx),
    finalMessages: ctx.requestBody.messages,
  };
}
