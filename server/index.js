// Benchroom server: one local HTTP server on 127.0.0.1 for the API and the web UI.
// The desktop app is electron/main.js (`npm start`), which runs this server in-process.
// `npm run dev` (= node server/index.js --open) also opens the local build in your browser; `node server/index.js` runs the server alone (dev); `--app` also opens an Edge app window as a fallback.
import os from 'node:os';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Vault, defaultVaultPath, backupVault, atomicWriteJson, mergeDeep, readJson } from './core/vault.js';
import { EventBus } from './core/events.js';
import { Logger } from './core/logger.js';
import { CanvasStore, CanvasError } from './core/canvasStore.js';
import { Gateway } from './core/gateway.js';
import { Pipeline, PipelineError } from './core/pipeline.js';
import { canvasSink } from './core/canvasSink.js';
import { ModuleHost } from './core/modules.js';
import { Telemetry } from './core/telemetry.js';
import { linkPreview } from './core/linkPreview.js';
import { suggest } from './core/suggest.js';
import { pick } from './core/pick.js';
import { embed } from './core/embed.js';
import { ModelStarter } from './core/modelStarter.js';
import { Desktop, openPath } from './core/desktop.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const WEB = path.join(ROOT, 'web');
const LOCAL_FILE = path.join(ROOT, 'local.json'); // only says where the vault is

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg', '.md': 'text/markdown; charset=utf-8',
};

// Events the browser gets over /api/events.
const PUBLIC_EVENTS = new Set(['model.state', 'run.stage', 'run.finished', 'run.paused', 'node.created', 'node.updated', 'node.deleted', 'edge.created', 'edge.deleted', 'frame.changed', 'canvas.updated', 'canvas.opened',
  'canvas.created', 'canvas.deleted', 'mode.changed', 'request.queued', 'request.started', 'request.retry', 'request.done', 'request.error',
  'telemetry.sample', 'sound.play', 'modules.changed', 'settings.changed', 'quick.open', 'model.start', 'app.quitting']);

export async function createApp({ vaultPath, modulesDir = path.join(ROOT, 'modules'), fetchImpl, desktop: useDesktop = true, quiet = false } = {}) {
  const local = await readJson(LOCAL_FILE, {}).catch(() => ({}));
  const vault = await new Vault(vaultPath || local.vaultPath || process.env.BENCHROOM_VAULT || defaultVaultPath()).init();
  const logger = new Logger(vault);
  if (quiet) logger.log = (...a) => { try { fs.appendFileSync(logger.appLog, a.join(' ') + '\n'); } catch { /* ignore */ } };
  const events = new EventBus((...a) => logger.log(...a));
  const settings = () => vault.settings;
  const store = new CanvasStore(vault, events);
  const gateway = new Gateway({ settings, events, logger, fetchImpl });
  const pipeline = new Pipeline({ gateway, logger, events, settings });
  pipeline.registerSink('canvas', canvasSink(store));
  const telemetry = new Telemetry({ events, settings, gateway });
  const starter = new ModelStarter({ gateway, events, logger });
  gateway.isStarting = () => starter.running;
  // `desktop` may be a factory ({ logger }) => desktop; the Electron shell passes its own. Default: Edge app windows.
  const desktop = typeof useDesktop === 'function' ? useDesktop({ logger }) : useDesktop ? new Desktop({ logger }) : null;
  const app = { vault, logger, events, store, gateway, pipeline, telemetry, starter, desktop, port: null, server: null, windows: new Map() };
  const saveSettings = async patch => { const s = await vault.saveSettings(patch); events.emit('settings.changed', {}); return s; };
  app.modules = new ModuleHost({ dir: modulesDir, vault, events, pipeline, gateway, store, logger, settings, saveSettings, desktop, baseUrl: () => `http://127.0.0.1:${app.port}` });
  app.saveSettings = saveSettings;
  app.handler = (req, res) => handle(app, req, res).catch(e => {
    logger.log('Request failed:', req.method, req.url, e);
    if (!res.headersSent) send(res, 500, { error: e.message });
  });
  return app;
}

// Bind to 127.0.0.1 on the first free port from `port` on.
export function listen(app, port = 4317, tries = 10) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app.handler);
    server.on('error', async e => {
      if (e.code !== 'EADDRINUSE') return reject(e);
      if (await isOurs(port)) return reject(Object.assign(new Error('already running'), { code: 'ALREADY_RUNNING', port }));
      if (tries <= 1) return reject(e);
      resolve(listen(app, port + 1, tries - 1));
    });
    server.listen(port, '127.0.0.1', () => { app.server = server; app.port = server.address().port; resolve(app); });
  });
}

async function isOurs(port) {
  try { const r = await fetch(`http://127.0.0.1:${port}/api/hello`, { signal: AbortSignal.timeout(1500) }); return (await r.json()).app === 'open-benchroom'; }
  catch { return false; }
}

export async function startServices(app, { backups = true } = {}) {
  await app.modules.loadAll();
  app.gateway.watch(5000);
  app.telemetry.start(250);
  app.logger.prune(app.vault.settings.logs?.retentionDays ?? 30).catch(e => app.logger.log('Log cleanup failed:', e));
  if (backups) {
    const daily = () => backupVault(app.vault).then(r => r.created && app.logger.log('Backup saved:', r.file, r.removed.length ? `(removed ${r.removed.join(', ')})` : ''))
      .catch(e => app.logger.log('Backup failed:', e.message));
    setTimeout(daily, 15000).unref();
    setInterval(daily, 60 * 60000).unref(); // makes today's backup once the date changes
  }
}

export async function stopApp(app) {
  app.telemetry.stop();
  app.starter?.stop();
  clearInterval(app.gateway.timer);
  await app.modules.stopAll();
  app.desktop?.stopHotkey();
  for (const c of app.sse || []) c.end();
  await new Promise(r => app.server ? app.server.close(r) : r());
}

// ---------- HTTP ----------
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req, limit = 20 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Request too large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(Object.assign(new Error('Body must be JSON'), { status: 400 })); } });
    req.on('error', reject);
  });
}

const errStatus = e => e.status || ({ 'not-found': 404, 'bad-id': 400, 'read-only': 409, 'invalid': 422, 'bad-op': 400, conflict: 409 })[e.code] || 400;

const LOCAL_ORIGIN = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;
const WEB_ORIGINS = ['https://open-benchroom.pages.dev'];
const RELAY_ROUTES = /^\/api\/(hello|status|events|model\/(start|unload)|scratch|run|suggest|pick|embed|m\/banter\/talk|m\/compass\/(ask|cards|rehearse|links)|preview|runs\/run_[\w-]+(\/cancel)?|canvases\/c_[\w-]+(\/ops)?)$/;

async function handle(app, req, res) {
  const url = new URL(req.url, 'http://127.0.0.1');
  const p = url.pathname;
  const m = req.method;

  // The hosted web app (Cloudflare Pages) may use the AI relay on this machine: only the routes below, only from the
  // origins in WEB_ORIGINS (plus settings.webOrigins). Everything else stays local-only.
  const origin = req.headers.origin;
  if (p.startsWith('/api/') && origin && !LOCAL_ORIGIN.test(origin) && [...WEB_ORIGINS, ...(app.vault.settings.webOrigins || [])].includes(origin)) {
    if (!RELAY_ROUTES.test(p)) return send(res, 403, { error: 'not available to the web app' });
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.setHeader('Access-Control-Max-Age', '600');
    if (m === 'OPTIONS') { res.writeHead(204); return res.end(); }
    return api(app, req, res, url, p, m).catch(e => send(res, e instanceof CanvasError || e instanceof PipelineError || e.status ? errStatus(e) : 500, { error: e.message, code: e.code }));
  }

  // Only this machine's pages may call the API (blocks other websites reaching it through the browser).
  if (p.startsWith('/api/') && m !== 'GET' && req.headers.origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.origin)) {
    return send(res, 403, { error: 'forbidden origin' });
  }

  if (p.startsWith('/api/')) {
    try { return await api(app, req, res, url, p, m); }
    catch (e) {
      if (e instanceof CanvasError || e instanceof PipelineError || e.status) return send(res, errStatus(e), { error: e.message, code: e.code });
      throw e;
    }
  }

  if (m !== 'GET' && m !== 'HEAD') return send(res, 405, 'method not allowed', 'text/plain');
  // Module web files: /modules/<id>/web/...
  const mm = p.match(/^\/modules\/([a-z0-9-]+)\/(web\/.+)$/);
  let file;
  if (mm) file = app.modules.webFile(mm[1], decodeURIComponent(mm[2]));
  else {
    const rel = p === '/' ? 'index.html' : decodeURIComponent(p).replace(/^\/+/, '');
    file = path.resolve(WEB, rel);
    if (file !== WEB && !file.startsWith(WEB + path.sep)) file = null;
  }
  if (!file) return send(res, 404, 'not found', 'text/plain');
  try { return send(res, 200, await fsp.readFile(file), MIME[path.extname(file)] || 'application/octet-stream'); }
  catch { return send(res, 404, 'not found', 'text/plain'); }
}

const NONCE = /^[a-f0-9-]{36}$/;
const handoffs = new Map();
const pruneHandoffs = () => { for (const [k, v] of handoffs) if (Date.now() - v.at > 5 * 60e3) handoffs.delete(k); };

async function api(app, req, res, url, p, m) {
  const { vault, store, pipeline, gateway, modules } = app;
  const body = m === 'POST' || m === 'PUT' || m === 'PATCH' ? await readBody(req) : null;
  let r;

  if (p === '/api/preview' && m === 'GET') {
    try { return send(res, 200, await linkPreview(url.searchParams.get('url'))); }
    catch (e) { return send(res, e.status || 502, { error: e.name === 'TimeoutError' ? 'the page took too long' : e.name === 'TypeError' && !e.status ? 'not a valid link' : e.message }); }
  }
  if (p === '/api/hello') return send(res, 200, { app: 'open-benchroom', version: VERSION });
  if (p === '/api/events' && m === 'GET') return sse(app, req, res, url);
  // Each window beats every 10 s and says bye when it closes; see main() for how the server decides to exit.
  if (p === '/api/heartbeat') { app.windows.set(String(body?.id || 'window'), Date.now()); app.lastBeat = Date.now(); return send(res, 200, { ok: true }); }
  // Quit the whole app (Quit in the title bar, Ctrl+Q). The Electron shell sets app.quit; the plain server exits.
  if (p === '/api/quit' && m === 'POST') {
    send(res, 200, { ok: true });
    setTimeout(() => {
      app.logger.log('Quit from the app.');
      app.events.emit('app.quitting', {});
      if (app.quit) return app.quit();
      stopApp(app).catch(e => app.logger.log('Stop failed:', e)).finally(() => process.exit(0));
    }, 100);
    return;
  }
  if (p === '/api/bye') { app.windows.delete(String(body?.id || 'window')); app.byeAt = Date.now(); return send(res, 200, { ok: true }); }

  if (p === '/api/status' && m === 'GET') {
    return send(res, 200, { version: VERSION, vaultPath: vault.root, model: gateway.status, queueDepth: gateway.queueDepth, active: gateway.active, starting: app.starter.running,
      contextTokenLimit: vault.settings.contextTokenLimit, hotkey: app.desktop?.hotkeyState ?? null, platform: process.platform });
  }
  if (p === '/api/model/refresh' && m === 'POST') return send(res, 200, await gateway.refresh());
  // Starting the model runs in the background; the Model screen follows it (GET, and 'model.start' events).
  if (p === '/api/model/start' && m === 'GET') return send(res, 200, { job: app.starter.snapshot(), status: gateway.status, lms: app.starter.lms, memory: { total: os.totalmem(), free: os.freemem() } });
  if (p === '/api/model/list' && m === 'GET') return send(res, 200, await app.starter.listDownloaded());
  if (p === '/api/model/start' && m === 'POST') {
    // Optional { model }: load that one and remember it as the model to use.
    if (body?.model && !app.starter.running && body.model !== vault.settings.lmStudio?.model) { await app.saveSettings({ lmStudio: { model: String(body.model) } }); await gateway.refresh().catch(() => {}); }
    return send(res, 200, { job: app.starter.start() });
  }
  if (p === '/api/model/download' && m === 'POST') return send(res, 200, { job: app.starter.download() });
  if (p === '/api/model/cancel' && m === 'POST') return send(res, 200, { job: app.starter.cancel() });
  if (p === '/api/model/unload' && m === 'POST') return send(res, 200, await app.starter.unload());

  // settings
  if (p === '/api/settings' && m === 'GET') return send(res, 200, vault.settings);
  if (p === '/api/settings' && m === 'PATCH') {
    const patch = { ...body };
    let restart = false;
    if (patch.vaultPath && path.resolve(patch.vaultPath) !== vault.root) {
      await atomicWriteJson(LOCAL_FILE, { vaultPath: path.resolve(patch.vaultPath) });
      restart = true;
    }
    delete patch.vaultPath;
    const s = await app.saveSettings(patch);
    if ('quickChatHotkey' in patch) app.events.emit('settings.hotkey', { hotkey: s.quickChatHotkey });
    if (patch.lmStudio) gateway.refresh().catch(() => {});
    return send(res, 200, { settings: s, restart });
  }

  // modules
  if (p === '/api/modules' && m === 'GET') return send(res, 200, modules.status());
  if ((r = p.match(/^\/api\/modules\/([a-z0-9-]+)$/)) && m === 'POST') {
    const list = await modules.setEnabled(r[1], !!body.enabled);
    app.events.emit('modules.changed', {});
    return send(res, 200, list);
  }
  if ((r = p.match(/^\/api\/m\/([a-z0-9-]+)\/(.*)$/))) {
    const route = modules.findRoute(m, r[1], r[2]);
    if (!route) return send(res, 404, { error: `No route ${m} ${p}` });
    const out = await route.handler({ body, query: Object.fromEntries(url.searchParams), params: route.params, req });
    return out && out.raw !== undefined ? send(res, out.status || 200, out.raw, out.type || 'text/plain; charset=utf-8') : send(res, 200, out ?? { ok: true });
  }

  // canvases
  if (p === '/api/canvases' && m === 'GET') return send(res, 200, await store.list());
  if (p === '/api/canvases' && m === 'POST') {
    const c = await store.create({ title: body.title, mode: body.mode || 'free', private: !!body.private, nodes: body.nodes, edges: body.edges });
    return send(res, 200, c);
  }
  // Sign-in hand-off for the desktop app: Google refuses to sign in inside an embedded window, so the app opens
  // the default browser on this server (http://localhost:<port>/?handoff=<nonce>); that page signs in with Google and
  // posts the token here, and the app picks it up once. Held in memory for 5 minutes.
  if (p === '/api/auth/open-browser' && m === 'POST') {
    const nonce = String(body?.nonce || '');
    if (!NONCE.test(nonce)) return send(res, 400, { error: 'bad nonce' });
    pruneHandoffs(); handoffs.set(nonce, { at: Date.now() });
    const to = `http://localhost:${app.port}/?handoff=${nonce}`;
    app.desktop?.openExternal?.(to);
    return send(res, 200, { url: to });
  }
  if (p === '/api/auth/handoff' && m === 'POST') {
    const nonce = String(body?.nonce || ''), e = handoffs.get(nonce);
    if (!NONCE.test(nonce) || !e || e.token) return send(res, 400, { error: 'unknown or used nonce' });
    if (typeof body.token !== 'string' || body.token.length < 20 || body.token.length > 4096) return send(res, 400, { error: 'bad token' });
    handoffs.set(nonce, { at: Date.now(), token: body.token, expiresAt: Number(body.expiresAt) || Date.now() + 3300e3, profile: body.profile && typeof body.profile === 'object' ? { name: String(body.profile.name || ''), email: String(body.profile.email || ''), picture: String(body.profile.picture || '') } : null });
    return send(res, 200, { ok: true });
  }
  if (p === '/api/auth/handoff' && m === 'GET') {
    const nonce = String(url.searchParams.get('nonce') || ''), e = handoffs.get(nonce);
    if (!NONCE.test(nonce) || !e) return send(res, 404, { error: 'unknown nonce' });
    if (!e.token) return send(res, 200, { pending: true });
    handoffs.delete(nonce);
    return send(res, 200, { token: e.token, expiresAt: e.expiresAt, profile: e.profile });
  }

  // a canvas kept on Drive, lent to the pipeline for AI runs (memory only; the browser keeps the real copy)
  if (p === '/api/scratch' && m === 'POST') return send(res, 200, store.putMemory(body.canvas));
  if ((r = p.match(/^\/api\/canvases\/(c_[\w-]+)$/))) {
    if (m === 'GET') { const { canvas, readOnly } = await store.load(r[1]); app.events.emit('canvas.opened', { canvasId: canvas.id }); return send(res, 200, { canvas, readOnly }); }
    if (m === 'DELETE') { await store.remove(r[1]); return send(res, 200, { ok: true }); }
  }
  if ((r = p.match(/^\/api\/canvases\/(c_[\w-]+)\/ops$/)) && m === 'POST') {
    const out = await store.applyOps(r[1], body.ops || [], { source: body.client || 'ui' });
    return send(res, 200, { results: out.results, updatedAt: out.updatedAt, canvas: body.returnCanvas ? out.canvas : undefined });
  }

  // next words for the Pages screen: straight to the model, nothing recorded
  // the words for something the chat would add (server/core/pick.js): nothing recorded
  if (p === '/api/pick' && m === 'POST') {
    try { return send(res, 200, await pick(gateway, body || {})); }
    catch (e) { return send(res, 502, { error: e.message, code: e.code }); }
  }
  // search by meaning for the chat (server/core/embed.js): nothing recorded
  if (p === '/api/embed' && m === 'POST') {
    try { return send(res, 200, await embed(gateway, body || {})); }
    catch (e) { return send(res, 502, { error: e.message }); }
  }
  if (p === '/api/suggest' && m === 'POST') {
    try { return send(res, 200, await suggest(gateway, body || {})); }
    catch (e) { return send(res, 502, { error: e.message, code: e.code }); }
  }

  // pipeline
  if (p === '/api/run' && m === 'POST') {
    let answered = false;
    const reply = v => { if (!answered) { answered = true; send(res, 200, v); } };
    const done = pipeline.run(body.request || {}, { dryRun: !!body.dryRun, step: !!body.step, onStart: runId => { if (!body.wait) reply({ runId, started: true }); } });
    done.then(rec => reply(rec.empty ? { empty: true } : rec)).catch(e => { app.logger.log('Run failed:', e); if (!answered) send(res, 500, { error: e.message }); });
    return;
  }
  if (p === '/api/runs' && m === 'GET') return send(res, 200, pipeline.listRuns(Number(url.searchParams.get('limit')) || 50));
  if ((r = p.match(/^\/api\/runs\/(run_[\w-]+)$/)) && m === 'GET') {
    const run = await pipeline.getRun(r[1]);
    return run ? send(res, 200, run) : send(res, 404, { error: 'No such run' });
  }
  if ((r = p.match(/^\/api\/runs\/(run_[\w-]+)\/(resume|cancel|retry-write)$/)) && m === 'POST') {
    if (r[2] === 'cancel') return send(res, 200, { ok: pipeline.cancel(r[1]) });
    const work = r[2] === 'resume' ? pipeline.resume(r[1], { messages: body.messages }) : pipeline.retryWrite(r[1]);
    if (body.wait) return send(res, 200, await work);
    work.catch(e => app.logger.log('Run failed:', e));
    return send(res, 200, { runId: r[1], started: true });
  }

  // vault
  if (p === '/api/backup' && m === 'POST') {
    try { return send(res, 200, await backupVault(vault, { force: true })); }
    catch (e) { return send(res, 500, { error: `Backup failed: ${e.message}` }); }
  }
  if (p === '/api/open-folder' && m === 'POST') {
    const target = { vault: vault.root, logs: vault.path('logs'), backups: vault.path('backups') }[body.which] || vault.root;
    openPath(target);
    return send(res, 200, { ok: true, path: target });
  }

  send(res, 404, { error: `No route ${m} ${p}` });
}

// Server-sent events: everything in PUBLIC_EVENTS. Telemetry samples only when asked for (?telemetry=1).
function sse(app, req, res, url) {
  const wantTelemetry = url.searchParams.get('telemetry') === '1';
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
  res.write(`event: hello\ndata: ${JSON.stringify({ version: VERSION, model: app.gateway.status })}\n\n`);
  const off = app.events.on('*', (name, payload) => {
    if (!PUBLIC_EVENTS.has(name)) return;
    if (name === 'telemetry.sample' && !wantTelemetry) return;
    res.write(`event: ${name}\ndata: ${JSON.stringify(payload)}\n\n`);
  });
  const ping = setInterval(() => res.write(': ping\n\n'), 20000);
  app.sse = app.sse || new Set(); app.sse.add(res);
  req.on('close', () => { off(); clearInterval(ping); app.sse.delete(res); });
}

// ---------- command line ----------
/** Open the local build in the default browser (npm run dev). Detached, so it never holds the server up. */
function openInBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref(); } catch { /* the link is printed anyway */ }
}

async function main() {
  const arg = k => { const a = process.argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : null; };
  const APP_MODE = process.argv.includes('--app');
  const OPEN = process.argv.includes('--open');
  const RECONNECT = process.argv.includes('reconnect');
  const app = await createApp({ vaultPath: arg('vault') });
  try { await listen(app, Number(arg('port')) || 4317); }
  catch (e) {
    if (e.code === 'ALREADY_RUNNING') {
      app.logger.log(`Benchroom is already running on port ${e.port}.`);
      if (APP_MODE && !RECONNECT) app.desktop.openWindow(`http://127.0.0.1:${e.port}/`);
      else if (OPEN) openInBrowser(`http://127.0.0.1:${e.port}/`);
      setTimeout(() => process.exit(0), 300);
      return;
    }
    throw e;
  }
  await startServices(app);
  const url = `http://127.0.0.1:${app.port}/`;
  app.logger.log(`Benchroom ${VERSION} running at ${url} (vault: ${app.vault.root})`);
  if (OPEN && !APP_MODE) { app.logger.log(`Opening ${url} in your browser. This local build talks to LM Studio directly, so the AI features work here (the hosted site can't reach it).`); openInBrowser(url); }
  process.on('uncaughtException', e => app.logger.log('Unexpected error (kept running):', e));
  process.on('unhandledRejection', e => app.logger.log('Unexpected error (kept running):', e));
  if (APP_MODE) {
    if (!RECONNECT) app.desktop.openWindow(url);
    // Exit ~20 s after the last open window says bye (unless one comes back, e.g. a reload).
    // Fallback: no heartbeat from any window for 10 minutes (minimised windows beat slowly).
    app.lastBeat = Date.now(); app.byeAt = 0;
    setInterval(() => {
      if (app.gateway.active > 0) return;
      const t = Date.now();
      for (const [id, at] of app.windows) if (t - at > 10 * 60000) app.windows.delete(id);
      if ((!app.windows.size && app.byeAt && t - app.byeAt > 20000) || t - app.lastBeat > 10 * 60000) {
        app.logger.log('Window closed. Bye.');
        stopApp(app).finally(() => process.exit(0));
      }
    }, 5000).unref();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => { console.error(e); process.exit(1); });
}

export { mergeDeep };
