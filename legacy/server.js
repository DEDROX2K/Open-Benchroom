// Open Benchroom — local server. Zero dependencies (Node 18+).
// Serves the canvas UI, stores pages + lens types as JSON, and streams from LM Studio's local API.
'use strict';

const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
// --data=<dir> keeps files somewhere else (handy for testing without touching your own).
const argOf = k => (process.argv.find(a => a.startsWith('--' + k + '=')) || '').slice(k.length + 3);
const DATA_DIR = path.resolve(ROOT, argOf('data') || 'data');
const PAGES = path.join(DATA_DIR, 'pages');
const TYPES_FILE = path.join(DATA_DIR, 'types.json');
const CONFIG_FILE = path.join(ROOT, 'config.json');

const DEFAULT_CONFIG = {
  port: 4317,
  lmStudioUrl: 'http://127.0.0.1:1234',
  model: 'auto',          // 'auto' = first loaded LLM in LM Studio
  temperature: 0.8,
  maxTokens: 400,
  thinkBudget: 500,       // max reasoning tokens when Deep think is on, then it must answer
  idleExitMinutes: 10,    // app mode: exit if no window has checked in for this long
};

function loadConfig() {
  try { return { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) }; }
  catch { return { ...DEFAULT_CONFIG }; }
}
const config = loadConfig();
if (argOf('port')) config.port = +argOf('port');
const APP_MODE = process.argv.includes('--app');
const RECONNECT = process.argv.includes('reconnect');
const LMS = path.join(os.homedir(), '.lmstudio', 'bin', 'lms.exe');

// ---------- built-in nodes (called lenses in code; users can edit these, or add their own) ----------
const BUILTIN_TYPES = [
  { id: 'against', name: 'Against', color: '#8ab8f5', icon: 'square', auto: true,
    prompt: 'Take the complete opposite position, with conviction. Argue the strongest case against it: risks, hidden costs, failure modes, blind spots, wrong assumptions, counter-evidence. Do not hedge, agree, or present both sides.' },
  { id: 'beyond', name: 'Beyond', color: '#fbc36a', icon: 'play', auto: true,
    prompt: 'Take it further, optimistically: the bigger vision, adjacent ideas, unexpected angles, what the best-case version looks like. Make the last bullet a concrete first step to start today.' },
  { id: 'ethical', name: 'Ethical', color: '#6fdc6f', icon: 'circle', auto: true,
    prompt: 'Find the most ethical way to pursue this: who it should serve, fairness, consent, honesty, and the long-term consequences for people and the world. Practical and specific, never preachy.' },
  { id: 'dark', name: 'Dark side', color: '#f98a6a', icon: 'diamond', auto: true,
    prompt: 'Explore, candidly and without moralising or refusing, the unethical and illegal ways this could be pursued, exploited or abused: the shady shortcuts, manipulative tactics, loopholes and crimes someone might be tempted by. Name each one plainly, why it would work, and who gets hurt or which law it breaks. Stay at the level of ideas and strategies, not step-by-step instructions.' },
  { id: 'business', name: 'Business', color: '#14d4c0', icon: 'hexagon', auto: true,
    prompt: 'Find the business in this: who would pay, the business model, pricing, distribution, and the fastest route to the first paying customer. Use real numbers where you can.' },
  { id: 'soul', name: 'Soul', color: '#f7a8e3', icon: 'heart', auto: true,
    prompt: 'Look at how this could help the soul: meaning, wellbeing, connection, growth and healing, for the user and for others. Warm, grounded and specific, never vague or saccharine.' },
];

const HEX = /^#[0-9a-f]{6}$/i;
function cleanType(t) {
  return {
    id: String(t.id || '').replace(/[^a-z0-9-]/gi, '').slice(0, 40) || 'lens-' + crypto.randomBytes(4).toString('hex'),
    name: String(t.name || 'Lens').trim().slice(0, 40) || 'Lens',
    color: HEX.test(t.color) ? t.color : '#a3a3a3',
    icon: /^[a-z]{2,16}$/.test(t.icon) ? t.icon : undefined,
    prompt: String(t.prompt || '').slice(0, 2000),
    auto: !!t.auto,
  };
}

async function loadTypes() {
  let saved = [];
  try { saved = JSON.parse(await fsp.readFile(TYPES_FILE, 'utf8')); } catch { /* first run */ }
  const byId = new Map(saved.map(t => [t.id, t]));
  const out = BUILTIN_TYPES.map(b => ({ ...b, ...(byId.get(b.id) || {}), id: b.id, builtin: true, default: b }));
  for (const t of saved) if (!BUILTIN_TYPES.some(b => b.id === t.id)) out.push({ ...cleanType(t), builtin: false });
  return out;
}

// ---------- prompt building ----------
const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; };

function buildMessages(body) {
  const lens = body.lens || {};
  const name = clip(lens.name || 'Lens', 60);
  const how = clip(lens.prompt || 'Offer a sharp, useful perspective.', 2000);
  const mode = body.mode === 'reply' ? 'reply' : 'lens';

  const system = [
    `You are "${name}", one lens on Open Benchroom, a thinking canvas where a single topic grows outward into many perspectives.`,
    `Your lens: ${how}`,
    'Be concrete and specific to what the user wrote; never generic. Never begin with "Yes", "No", "Sure" or "Great".',
    mode === 'reply'
      ? 'The user is replying to something you said. Answer them directly, staying fully in your lens: push back, concede only what is genuinely right, or build on it. 2-4 sentences or up to 3 short bullets, 80 words maximum. No preamble.'
      : 'Format: one sharp opening sentence, then exactly 3 short bullet points ("- "), each one sentence. 90 words maximum. No preamble, no headings, no closing line.',
  ].join('\n');

  const pathIn = Array.isArray(body.path) ? body.path.slice(-8) : [];
  const fmt = p => {
    const who = p.who === 'user' ? 'User' : (p.who === name ? `${name} (you)` : clip(p.who, 60));
    return `${who}${p.quote ? ` (about the excerpt "${clip(p.quote, 400)}")` : ''}: ${clip(p.text, 1500)}`;
  };
  const last = pathIn[pathIn.length - 1] || { who: 'user', text: '' };
  const lines = [];
  // Other pages of the same file: shared context, so every page builds on the rest.
  const ctx = Array.isArray(body.context) ? body.context.slice(0, 8) : [];
  if (ctx.length) {
    lines.push('Context from other pages of this same file (use it where it helps, but focus on the thread below):');
    let budget = 2400;
    for (const pg of ctx) {
      const items = (Array.isArray(pg.items) ? pg.items : []).slice(0, 8).map(it => `${it.who === 'user' ? 'User' : clip(it.who, 40)}: ${clip(it.text, 300)}`);
      const block = `Page ${Number(pg.page) || '?'}:\n` + items.join('\n');
      if (block.length > budget) break;
      budget -= block.length; lines.push(block);
    }
    lines.push('');
  }
  if (pathIn.length > 1) {
    lines.push('The thread so far, from the original topic down:');
    for (const p of pathIn.slice(0, -1)) lines.push(fmt(p));
    lines.push('');
  }
  if (body.quote) {
    lines.push(`Apply your lens ONLY to this excerpt: "${clip(body.quote, 800)}"`, `It comes from — ${fmt(last)}`);
  } else {
    lines.push(mode === 'reply' ? 'The user replies to you:' : (pathIn.length > 1 ? 'Now apply your lens to this:' : 'The topic:'), fmt(last));
  }
  return [{ role: 'system', content: system }, { role: 'user', content: lines.join('\n') }];
}

// ---------- LM Studio helpers ----------
async function lmModels() {
  const r = await fetch(`${config.lmStudioUrl}/v1/models`, { signal: AbortSignal.timeout(2500) });
  if (!r.ok) throw new Error(`LM Studio ${r.status}`);
  const j = await r.json();
  return (j.data || []).map(m => m.id);
}

let cachedModel = null;
const displayNames = {};
async function resolveModel() {
  if (config.model && config.model !== 'auto') return config.model;
  if (cachedModel) return cachedModel;
  const loaded = await lmsLoaded().catch(() => []);
  const ids = await lmModels();
  const llm = ids.filter(id => !/embed|phonon|whisper|tts/i.test(id));
  cachedModel = loaded.find(id => llm.includes(id)) || llm[0];
  if (!cachedModel) throw new Error('No chat model available in LM Studio');
  return cachedModel;
}

function runLms(args, timeout = 120000) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(LMS)) return reject(new Error('LM Studio CLI (lms.exe) not found'));
    execFile(LMS, args, { timeout, windowsHide: true }, (err, stdout, stderr) =>
      err ? reject(new Error(stderr || err.message)) : resolve(stdout));
  });
}

async function lmsLoaded() {
  const out = await runLms(['ps', '--json'], 10000);
  try {
    return JSON.parse(out).filter(m => !m.type || m.type === 'llm').map(m => {
      if (m.displayName) displayNames[m.identifier || m.modelKey] = m.displayName;
      return m.identifier || m.modelKey;
    }).filter(Boolean);
  } catch { return []; }
}

async function ensureLmStudio() {
  try { await lmModels(); }
  catch { await runLms(['server', 'start', '--port', String(new URL(config.lmStudioUrl).port || 1234)], 30000); }
  const loaded = await lmsLoaded().catch(() => []);
  if (!loaded.filter(id => !/embed|phonon|whisper|tts/i.test(id)).length) {
    const want = config.model !== 'auto' ? config.model : null;
    if (want) await runLms(['load', want, '-y'], 300000);
    else {
      const ls = JSON.parse(await runLms(['ls', '--llm', '--json'], 20000));
      const first = ls[0] && (ls[0].modelKey || ls[0].path);
      if (!first) throw new Error('No LLM downloaded in LM Studio');
      await runLms(['load', first, '-y'], 300000);
    }
  }
  cachedModel = null;
  return resolveModel();
}

// ---------- HTTP helpers ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.png': 'image/png', '.json': 'application/json',
};

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req, limit = 20 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

const safeId = id => /^[a-z0-9-]{4,64}$/i.test(id) ? id : null;
const isOffline = e => /fetch failed|ECONNREFUSED|ECONNRESET|No chat model/i.test(`${e.message} ${e.cause?.code || ''}`);

// Every failure the client sees carries a code, so it can show the right state and the right fix:
//   offline  LM Studio isn't reachable / no model      loading  LM Studio 5xx (usually mid-load)
//   context  prompt too long for the model             model    any other LM Studio error
class LmError extends Error { constructor(code, detail) { super(detail); this.code = code; } }
function classify(e) {
  if (e instanceof LmError) return { code: e.code, detail: e.message };
  if (isOffline(e)) return { code: 'offline', detail: e.cause?.code || e.message };
  return { code: 'model', detail: e.message };
}
async function upstreamError(r) {
  const raw = (await r.text().catch(() => '')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400);
  const detail = `LM Studio ${r.status}${raw ? `: ${raw}` : ''}`;
  if (r.status >= 500) return new LmError('loading', detail);
  if (/context|too long|n_ctx|exceed|token/i.test(raw)) return new LmError('context', detail);
  return new LmError('model', detail);
}

// ---------- crash safety: log, don't die ----------
const LOG_FILE = path.join(DATA_DIR, 'benchroom.log');
function log(...args) {
  const line = `[${new Date().toISOString()}] ${args.map(a => (a instanceof Error ? a.stack : String(a))).join(' ')}\n`;
  process.stdout.write(line);
  fs.mkdir(DATA_DIR, { recursive: true }, () => fs.appendFile(LOG_FILE, line, () => {}));
}
process.on('uncaughtException', e => log('Uncaught exception (kept running):', e));
process.on('unhandledRejection', e => log('Unhandled rejection (kept running):', e));

// ---------- generation (SSE passthrough, simplified) ----------
let active = 0; // generations in flight — the server never exits while one is running
async function handleGenerate(req, res) {
  const body = await readBody(req);
  active++;
  const messages = buildMessages(body);

  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
  const emit = obj => res.write(`data: ${JSON.stringify(obj)}\n\n`);
  const ctrl = new AbortController();
  res.on('close', () => ctrl.abort());

  async function stream(model, msgs, opts) {
    // LM Studio answers 5xx while it (re)loads a model on demand — wait and retry before giving up.
    let upstream;
    for (let attempt = 0; ; attempt++) {
      upstream = await fetch(`${config.lmStudioUrl}/v1/chat/completions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages: msgs, stream: true, temperature: config.temperature, ...opts }),
        signal: ctrl.signal,
      });
      if (upstream.ok || upstream.status < 500 || attempt >= 4) break;
      await upstream.text().catch(() => {});
      emit({ t: 'wait' });
      await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
    }
    if (!upstream.ok) throw await upstreamError(upstream);
    const decoder = new TextDecoder();
    let buf = '', reasoning = '', content = '';
    for await (const chunk of upstream.body) {
      buf += decoder.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        try {
          const d = JSON.parse(data).choices?.[0]?.delta || {};
          if (d.reasoning_content) { reasoning += d.reasoning_content; emit({ t: 'r', d: d.reasoning_content }); }
          if (d.content) { content += d.content; emit({ t: 'c', d: d.content }); }
        } catch { /* ignore partial */ }
      }
    }
    return { reasoning, content };
  }

  try {
    const model = await resolveModel();
    if (!body.think) {
      await stream(model, messages, { max_tokens: config.maxTokens, reasoning_effort: 'none' });
    } else {
      // Phase 1: reason within a hard budget. Phase 2: if it hasn't answered, answer from its notes.
      const first = await stream(model, messages, { max_tokens: config.thinkBudget });
      if (!first.content.trim()) {
        await stream(model, [
          messages[0],
          { role: 'user', content: `${messages[1].content}\n\n(Your private working notes so far — use them, don't repeat them:\n${first.reasoning.slice(-6000)}\n)\n\nNow give your final answer in the required format.` },
        ], { max_tokens: config.maxTokens, reasoning_effort: 'none' });
      }
    }
    emit({ t: 'done' });
  } catch (e) {
    if (!ctrl.signal.aborted) {
      const { code, detail } = classify(e);
      if (code === 'offline') cachedModel = null;
      if (code === 'model') log('Generate failed:', detail);
      emit({ t: 'error', code, d: detail });
    }
  } finally {
    active--;
  }
  res.end();
}

// ---------- lens suggestions ----------
async function handleSuggest(req, res) {
  const body = await readBody(req);
  const existing = (Array.isArray(body.existing) ? body.existing : []).map(s => clip(s, 40)).join(', ');
  const thread = (Array.isArray(body.path) ? body.path.slice(-6) : [])
    .map(p => `${p.who === 'user' ? 'User' : clip(p.who, 40)}: ${clip(p.text, 800)}`).join('\n');
  const messages = [
    { role: 'system', content: 'You design "lenses" for Open Benchroom, a thinking canvas. A lens is a distinct perspective that grows a topic in a new direction (e.g. History, Health, Legal, Kids, 10 years later, Science, Spiritual, Engineering, Psychology, Contrarian investor). Reply with ONLY a JSON array, no prose, no code fences.' },
    { role: 'user', content: `${thread}\n\nSuggest 4 lenses that would be the most illuminating, surprising and relevant for exploring the LAST item above. Avoid these existing lenses: ${existing || 'none'}.\nReturn: [{"name": "1-3 words", "prompt": "one sentence, at most 25 words, on exactly how this lens should think"}]` },
  ];
  try {
    const model = await resolveModel();
    const r = await fetch(`${config.lmStudioUrl}/v1/chat/completions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, max_tokens: 320, temperature: 0.9, reasoning_effort: 'none' }),
    });
    if (!r.ok) throw await upstreamError(r);
    const text = (await r.json()).choices?.[0]?.message?.content || '';
    const json = text.slice(text.indexOf('['), text.lastIndexOf(']') + 1);
    let list;
    try { list = JSON.parse(json); } catch { throw new LmError('garbled', 'Suggestions came back in a format Open Benchroom couldn’t read.'); }
    list = (Array.isArray(list) ? list : [])
      .filter(x => x && x.name && x.prompt)
      .slice(0, 6)
      .map(x => ({ name: clip(String(x.name).trim(), 40), prompt: clip(String(x.prompt).trim(), 600) }));
    if (!list.length) throw new LmError('empty', 'The model didn’t suggest anything usable.');
    send(res, 200, { ok: true, lenses: list });
  } catch (e) {
    const { code, detail } = classify(e);
    send(res, 200, { ok: false, code, error: detail });
  }
}

// ---------- pages ----------
async function listPages() {
  await fsp.mkdir(PAGES, { recursive: true });
  const files = (await fsp.readdir(PAGES)).filter(f => f.endsWith('.json'));
  const pages = [];
  for (const f of files) {
    try {
      const p = JSON.parse(await fsp.readFile(path.join(PAGES, f), 'utf8'));
      pages.push({ id: p.id, title: p.title || 'Untitled', updated: p.updated || 0, sheets: Array.isArray(p.sheets) ? p.sheets.length : 1 });
    } catch { /* skip corrupt */ }
  }
  return pages.sort((a, b) => b.updated - a.updated);
}

async function writeJsonAtomic(file, data) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  await fsp.writeFile(tmp, JSON.stringify(data));
  await fsp.rename(tmp, file);
}

// ---------- app-mode lifetime (close the window → server exits) ----------
// Two signals: the window says goodbye when it really closes (exit ~20s later unless it
// comes back, e.g. a reload), and a long heartbeat timeout as a fallback. Minimised windows
// get their timers throttled to about once a minute, so the timeout must be generous.
let lastBeat = Date.now(), byeAt = 0;
if (APP_MODE) {
  setInterval(() => {
    if (active > 0) return;
    const idle = Date.now() - lastBeat;
    if ((byeAt && Date.now() - byeAt > 20000 && byeAt > lastBeat) || idle > config.idleExitMinutes * 60000) {
      log(byeAt > lastBeat ? 'Window closed — bye.' : `No window for ${config.idleExitMinutes} min — bye.`);
      process.exit(0);
    }
  }, 5000);
}

// ---------- router ----------
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;

    if (p === '/api/heartbeat') { lastBeat = Date.now(); return send(res, 200, { ok: true }); }
    if (p === '/api/bye') { byeAt = Date.now(); return send(res, 200, { ok: true }); }

    if (p === '/api/status') {
      const launcher = path.join(ROOT, 'OpenBenchroom.vbs');
      try {
        const model = await resolveModel();
        return send(res, 200, { ok: true, model, name: displayNames[model] || model, launcher });
      } catch (e) { cachedModel = null; return send(res, 200, { ok: false, code: classify(e).code, error: e.message, launcher }); }
    }

    if (p === '/api/lm/start' && req.method === 'POST') {
      try { return send(res, 200, { ok: true, model: await ensureLmStudio() }); }
      catch (e) { return send(res, 200, { ok: false, error: e.message }); }
    }

    if (p === '/api/generate' && req.method === 'POST') return handleGenerate(req, res);
    if (p === '/api/suggest' && req.method === 'POST') return handleSuggest(req, res);

    if (p === '/api/types' && req.method === 'GET') return send(res, 200, await loadTypes());
    if (p === '/api/types' && req.method === 'PUT') {
      const body = await readBody(req);
      const list = (Array.isArray(body) ? body : []).map(cleanType);
      await writeJsonAtomic(TYPES_FILE, list);
      return send(res, 200, await loadTypes());
    }

    if (p === '/api/pages' && req.method === 'GET') return send(res, 200, await listPages());
    if (p === '/api/pages' && req.method === 'POST') {
      const page = { id: crypto.randomUUID(), v: 3, title: 'Untitled', updated: Date.now(), sheets: [{ id: crypto.randomUUID(), nodes: [], view: null }], cur: 0 };
      await writeJsonAtomic(path.join(PAGES, page.id + '.json'), page);
      return send(res, 200, page);
    }

    const m = p.match(/^\/api\/pages\/([^/]+)$/);
    if (m) {
      const id = safeId(m[1]);
      if (!id) return send(res, 400, { error: 'bad id' });
      const file = path.join(PAGES, id + '.json');
      if (req.method === 'GET') {
        try { return send(res, 200, await fsp.readFile(file, 'utf8')); }
        catch { return send(res, 404, { error: 'not found' }); }
      }
      if (req.method === 'PUT') {
        const page = await readBody(req);
        page.id = id; page.updated = Date.now();
        await writeJsonAtomic(file, page);
        return send(res, 200, { ok: true, updated: page.updated });
      }
      if (req.method === 'DELETE') {
        await fsp.rm(file, { force: true });
        return send(res, 200, { ok: true });
      }
    }

    // static
    if (req.method === 'GET') {
      const rel = p === '/' ? 'index.html' : decodeURIComponent(p).replace(/^\/+/, '');
      const file = path.resolve(PUBLIC, rel);
      if (!file.startsWith(PUBLIC)) return send(res, 403, 'forbidden', 'text/plain');
      try {
        const buf = await fsp.readFile(file);
        return send(res, 200, buf, MIME[path.extname(file)] || 'application/octet-stream');
      } catch { return send(res, 404, 'not found', 'text/plain'); }
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    log("Request failed:", req.method, req.url, e);
    if (!res.headersSent) send(res, 500, { error: e.message });
  }
});

function openAppWindow(url) {
  const candidates = [
    path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env.ProgramFiles || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env.ProgramFiles || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ];
  const browser = candidates.find(c => c && fs.existsSync(c));
  const base = process.env.LOCALAPPDATA || os.tmpdir();
  const profile = path.join(base, 'OpenBenchroom', 'window');
  // Carry the window profile (and its saved settings) over from the app's old name, once.
  const oldProfile = path.join(base, 'Ezuthu', 'window');
  if (!fs.existsSync(profile) && fs.existsSync(oldProfile)) {
    try { fs.mkdirSync(path.dirname(profile), { recursive: true }); fs.renameSync(oldProfile, profile); }
    catch (e) { log('Could not move the old window profile:', e.message); }
  }
  if (browser) {
    spawn(browser, [`--app=${url}`, `--user-data-dir=${profile}`, '--window-size=1400,900', '--no-first-run', '--no-default-browser-check'],
      { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  }
}

server.on('error', e => {
  if (e.code === 'EADDRINUSE') {
    log(`Open Benchroom is already running on port ${config.port}.`);
    if (APP_MODE && !RECONNECT) openAppWindow(`http://127.0.0.1:${config.port}/`);
    setTimeout(() => process.exit(0), 500);
  } else { log("Server error:", e); process.exit(1); }
});

server.listen(config.port, '127.0.0.1', async () => {
  const url = `http://127.0.0.1:${config.port}/`;
  log(`Open Benchroom running at ${url}`);
  if (APP_MODE) {
    ensureLmStudio().then(m => log('Model:', m)).catch(e => log('LM Studio:', e.message));
    if (!RECONNECT) openAppWindow(url); // reconnect: a window is already open and will find us
  }
});
