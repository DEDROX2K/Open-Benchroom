// Module loader. Every feature outside the core is a folder with a manifest.json.
// A broken module is skipped with a visible error; the app always starts.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { atomicWrite, atomicWriteJson } from './vault.js';
import { NODE_TYPES } from './canvasStore.js';

export const CORE_IDS = ['canvas', 'storage', 'gateway', 'pipeline', 'telemetry'];
export const HOOKS = ['beforeScope', 'beforeSend', 'afterResponse', 'onSave'];
const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;

export function validateManifest(m, folder) {
  const errs = [];
  const need = (ok, msg) => { if (!ok) errs.push(msg); };
  const arr = (v, name, each) => { need(v === undefined || Array.isArray(v), `${name} must be a list`); if (Array.isArray(v) && each) v.forEach((x, i) => each(x, `${name}[${i}]`)); };
  if (!m || typeof m !== 'object' || Array.isArray(m)) return ['manifest.json must be a JSON object'];
  need(typeof m.id === 'string' && ID.test(m.id), 'id must be lowercase letters, digits and dashes');
  need(!folder || m.id === folder, `id "${m.id}" must match its folder name "${folder}"`);
  need(typeof m.name === 'string' && m.name.trim(), 'name is required');
  need(typeof m.version === 'string' && /^\d+\.\d+\.\d+/.test(m.version), 'version must look like 1.2.3');
  need(m.entry === null || m.entry === undefined || (typeof m.entry === 'string' && /\.m?js$/.test(m.entry)), 'entry must be a .js file');
  need(m.entry || m.web, 'a module needs an entry, a web file, or both');
  need(m.web === undefined || (typeof m.web === 'string' && m.web.startsWith('web/')), 'web must be a file inside the module’s web/ folder');
  arr(m.requires, 'requires', (x, at) => need(typeof x === 'string', `${at} must be a module id`));
  arr(m.settings, 'settings', (x, at) => need(x && typeof x.key === 'string' && typeof x.type === 'string', `${at} needs key and type`));
  arr(m.commands, 'commands', (x, at) => need(x && typeof x.id === 'string' && typeof x.title === 'string', `${at} needs id and title`));
  arr(m.panels, 'panels', (x, at) => need(x && typeof x.id === 'string' && typeof x.where === 'string', `${at} needs id and where`));
  arr(m.nodeTypes, 'nodeTypes', (x, at) => need(NODE_TYPES.includes(x), `${at}: unknown node type "${x}"`));
  arr(m.vaultPaths, 'vaultPaths', (x, at) => need(typeof x === 'string' && !x.includes('..') && !path.isAbsolute(x), `${at} must be a path inside the vault`));
  arr(m.actions, 'actions', (x, at) => need(typeof x === 'string', `${at} must be an action name`));
  if (m.hooks !== undefined) {
    need(m.hooks && typeof m.hooks === 'object' && !Array.isArray(m.hooks), 'hooks must be an object');
    for (const [k, v] of Object.entries(m.hooks || {})) {
      need(HOOKS.includes(k), `unknown hook "${k}"`);
      need(v === null || typeof v === 'string', `hook ${k} must name an exported function or be null`);
    }
  }
  if (m.events !== undefined) {
    need(m.events && Array.isArray(m.events.emits ?? []) && Array.isArray(m.events.listens ?? []), 'events needs emits and listens lists');
  }
  return errs;
}

export class ModuleHost {
  constructor({ dir, vault, events, pipeline, gateway, store, logger, settings, saveSettings, desktop = null, baseUrl = () => null }) {
    Object.assign(this, { dir, vault, events, pipeline, gateway, store, logger, settings, saveSettings, desktop, baseUrl });
    this.mods = new Map(); // id → { id, manifest, dir, state, reason, error, exports, api, cleanups, routes }
    this.broken = [];      // folders whose manifest couldn't be read
    pipeline.hookRunner = (name, ctx) => this.runHook(name, ctx);
  }

  // ---------- discovery ----------
  async discover() {
    this.mods.clear(); this.broken = [];
    let folders = [];
    try { folders = (await fsp.readdir(this.dir, { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name).sort(); } catch { /* no modules */ }
    for (const folder of folders) {
      const dir = path.join(this.dir, folder);
      let manifest;
      try { manifest = JSON.parse(await fsp.readFile(path.join(dir, 'manifest.json'), 'utf8')); }
      catch (e) {
        this.broken.push({ id: folder, name: folder, state: 'error', error: e.code === 'ENOENT' ? 'manifest.json is missing' : `manifest.json can’t be read: ${e.message}` });
        continue;
      }
      const errs = validateManifest(manifest, folder);
      if (errs.length) { this.broken.push({ id: folder, name: manifest?.name || folder, state: 'error', error: errs.join('; ') }); continue; }
      this.mods.set(manifest.id, { id: manifest.id, manifest, dir, state: 'pending', reason: null, error: null, cleanups: [], routes: new Map(), panels: [], commands: [] });
    }
  }

  wanted(m) {
    const cfg = this.settings().modules || {};
    if ((cfg.disabled || []).includes(m.id)) return { on: false, reason: 'turned off in Settings' };
    const enabled = cfg.enabled || ['*'];
    if (enabled.includes(m.id)) return { on: true };
    if (m.manifest.defaultEnabled === false) return { on: false, reason: 'off by default' };
    return enabled.includes('*') ? { on: true } : { on: false, reason: 'not enabled in Settings' };
  }

  // Requires: a module whose requirement is off or broken is off too, with the reason.
  resolveRequires() {
    for (const m of this.mods.values()) {
      const w = this.wanted(m);
      m.state = w.on ? 'pending' : 'disabled'; m.reason = w.reason || null;
    }
    let changed = true;
    while (changed) {
      changed = false;
      for (const m of this.mods.values()) {
        if (m.state !== 'pending') continue;
        for (const r of m.manifest.requires || []) {
          if (CORE_IDS.includes(r)) continue;
          const dep = this.mods.get(r);
          const why = !dep ? `requires "${r}", which isn’t installed` : dep.state === 'error' ? `requires "${r}", which failed to load`
            : dep.state === 'disabled' ? `requires "${r}", which is off` : null;
          if (why) { m.state = 'disabled'; m.reason = why; changed = true; break; }
        }
      }
    }
  }

  order() {
    const out = [], seen = new Set();
    const visit = m => {
      if (seen.has(m.id)) return; seen.add(m.id);
      for (const r of m.manifest.requires || []) { const d = this.mods.get(r); if (d) visit(d); }
      out.push(m);
    };
    for (const m of this.mods.values()) visit(m);
    return out;
  }

  async loadAll() {
    await this.discover();
    this.resolveRequires();
    for (const m of this.order()) if (m.state === 'pending') await this.init(m);
    // A module that failed in init takes its dependents down with it.
    this.resolveFailedDeps();
    for (const m of this.order()) if (m.state === 'inited') await this.start(m);
    for (const b of this.broken) this.logger.log(`Module ${b.id} skipped: ${b.error}`);
    return this.status();
  }

  resolveFailedDeps() {
    let changed = true;
    while (changed) {
      changed = false;
      for (const m of this.mods.values()) {
        if (m.state !== 'inited') continue;
        const bad = (m.manifest.requires || []).find(r => !CORE_IDS.includes(r) && this.mods.get(r)?.state === 'error');
        if (bad) { m.state = 'disabled'; m.reason = `requires "${bad}", which failed to load`; this.cleanup(m); changed = true; }
      }
    }
  }

  async init(m) {
    try {
      m.exports = m.manifest.entry ? await import(pathToFileURL(path.join(m.dir, m.manifest.entry)).href + `?v=${Date.now()}`) : {};
      m.api = this.makeApi(m);
      await m.exports.init?.(m.api);
      m.state = 'inited';
    } catch (e) {
      this.cleanup(m);
      m.state = 'error'; m.error = e.message;
      this.logger.log(`Module ${m.id} failed to load:`, e);
    }
  }

  async start(m) {
    try { await m.exports.start?.(m.api); m.state = 'running'; }
    catch (e) { this.cleanup(m); m.state = 'error'; m.error = e.message; this.logger.log(`Module ${m.id} failed to start:`, e); }
  }

  async stop(m) {
    if (m.state === 'running' || m.state === 'inited') {
      try { await m.exports.stop?.(m.api); } catch (e) { this.logger.log(`Module ${m.id} failed to stop cleanly:`, e); }
    }
    this.cleanup(m);
  }

  cleanup(m) {
    for (const fn of m.cleanups.splice(0)) { try { fn(); } catch { /* already gone */ } }
    m.routes.clear(); m.panels = []; m.commands = [];
  }

  async stopAll() { for (const m of this.order().reverse()) await this.stop(m); }

  // Turning a module on or off reloads every module, so requirements stay consistent.
  async setEnabled(id, on) {
    const cfg = { ...(this.settings().modules || { enabled: ['*'], disabled: [] }) };
    const disabled = new Set(cfg.disabled || []), enabled = new Set(cfg.enabled || ['*']);
    if (on) { disabled.delete(id); if (!enabled.has('*')) enabled.add(id); if (this.mods.get(id)?.manifest.defaultEnabled === false) enabled.add(id); }
    else { disabled.add(id); enabled.delete(id); }
    await this.saveSettings({ modules: { enabled: [...enabled], disabled: [...disabled] } });
    await this.stopAll();
    return this.loadAll();
  }

  status() {
    const list = [...this.mods.values()].map(m => ({
      id: m.id, name: m.manifest.name, version: m.manifest.version, description: m.manifest.description || '',
      state: m.state, reason: m.reason, error: m.error, requires: m.manifest.requires || [],
      web: m.state === 'running' && m.manifest.web ? `/modules/${m.id}/${m.manifest.web}` : null,
      panels: m.panels, commands: m.commands, settings: m.manifest.settings || [],
    }));
    return [...list, ...this.broken].sort((a, b) => a.id.localeCompare(b.id));
  }

  running(id) { const m = this.mods.get(id); return m && m.state === 'running' ? m : null; }

  // ---------- hooks, routes, actions ----------
  async runHook(name, ctx) {
    const warnings = [];
    for (const m of this.order()) {
      if (m.state !== 'running') continue;
      const fnName = m.manifest.hooks?.[name];
      if (!fnName) continue;
      const fn = m.exports[fnName];
      if (typeof fn !== 'function') { warnings.push(`${m.id}: hook ${name} names "${fnName}", which it doesn’t export`); continue; }
      try { await fn(ctx, m.api); }
      catch (e) { warnings.push(`${m.id}: ${name} failed: ${e.message}`); this.logger.log(`Hook ${m.id}.${name} failed:`, e); }
    }
    return warnings;
  }

  // /api/m/<id>/<route>
  findRoute(method, id, sub) {
    const m = this.running(id);
    if (!m) return null;
    for (const [key, handler] of m.routes) {
      const [meth, pattern] = key.split(' ');
      if (meth !== method) continue;
      const params = matchPath(pattern, sub);
      if (params) return { handler, params };
    }
    return null;
  }

  // Static files from a running module's web/ folder.
  webFile(id, rel) {
    const m = this.running(id);
    if (!m) return null;
    const base = path.join(m.dir, 'web');
    const file = path.resolve(m.dir, rel);
    return file.startsWith(base + path.sep) ? file : null;
  }

  async call(fromId, toId, action, args) {
    const m = this.running(toId);
    if (!m) throw new Error(`Module "${toId}" isn’t running`);
    if (!(m.manifest.actions || []).includes(action)) throw new Error(`Module "${toId}" doesn’t offer the action "${action}"`);
    const fn = m.exports.actions?.[action];
    if (typeof fn !== 'function') throw new Error(`Module "${toId}" declares "${action}" but doesn’t export it`);
    return fn(args, { from: fromId });
  }

  makeApi(m) {
    const host = this;
    const track = off => { m.cleanups.push(off); return off; };
    const allowed = (m.manifest.vaultPaths || []).map(p => p.replace(/\\/g, '/').replace(/\/+$/, ''));
    const vaultPath = rel => {
      const norm = String(rel).replace(/\\/g, '/').replace(/^\/+/, '');
      if (!allowed.some(a => norm === a || norm.startsWith(a + '/'))) throw new Error(`Module "${m.id}" didn’t declare the vault path "${rel}"`);
      return host.vault.path(norm);
    };
    return {
      id: m.id, manifest: m.manifest, dir: m.dir,
      log: (...a) => host.logger.log(`[${m.id}]`, ...a),
      events: { on: (n, fn) => track(host.events.on(n, fn)), emit: (n, p) => host.events.emit(n, p) },
      storage: {
        path: vaultPath,
        async readText(rel) { return fsp.readFile(vaultPath(rel), 'utf8'); },
        async writeText(rel, text) { return atomicWrite(vaultPath(rel), text); },
        async readJson(rel, fallback) { try { return JSON.parse(await fsp.readFile(vaultPath(rel), 'utf8')); } catch (e) { if (fallback !== undefined && e.code === 'ENOENT') return fallback; throw e; } },
        async writeJson(rel, obj) { return atomicWriteJson(vaultPath(rel), obj); },
        async list(rel) { try { return await fsp.readdir(vaultPath(rel)); } catch { return []; } },
        exists(rel) { return fs.existsSync(vaultPath(rel)); },
        async append(rel, text) { await fsp.mkdir(path.dirname(vaultPath(rel)), { recursive: true }); const p = vaultPath(rel); const old = fs.existsSync(p) ? await fsp.readFile(p, 'utf8') : ''; return atomicWrite(p, old + text); },
        own(rel) { const f = path.resolve(m.dir, rel); if (!f.startsWith(m.dir + path.sep)) throw new Error('Outside the module folder'); return f; },
      },
      gateway: {
        run: (request, opts) => host.pipeline.run(request, opts),
        status: () => host.gateway.status,
        // One quick completion outside the pipeline (no canvas, no run record): for small helpers like banter.
        chat: async (messages, { maxTokens = 200, temperature = 0.9, timeoutMs = 25000 } = {}) => {
          const body = host.gateway.buildBody({ messages, temperature, maxTokens, thinking: false });
          const out = await host.gateway.post(body, { signal: AbortSignal.timeout(timeoutMs) });
          return String(out.json?.choices?.[0]?.message?.content ?? '');
        },
      },
      pipeline: {
        registerSink: (name, sink) => track(host.pipeline.registerSink(name, sink)),
        provide: (name, fn) => track(host.pipeline.provide(name, fn)),
      },
      canvas: {
        list: () => host.store.list(), load: id => host.store.load(id), create: o => host.store.create(o),
        applyOps: (id, ops) => host.store.applyOps(id, ops, { source: m.id }),
      },
      ui: {
        registerPanel: p => { m.panels.push({ ...p, module: m.id }); },
        registerCommand: c => { m.commands.push({ ...c, module: m.id }); },
      },
      http: { route: (method, pattern, handler) => { m.routes.set(`${method.toUpperCase()} ${pattern}`, handler); } },
      call: (toId, action, args) => host.call(m.id, toId, action, args),
      desktop: {
        openWindow: (urlPath, opts) => host.desktop?.openWindow(host.baseUrl() + urlPath, opts),
        startHotkey: (hotkey, onPress) => { const r = host.desktop?.startHotkey(hotkey, onPress); track(() => host.desktop?.stopHotkey()); return r; },
        helperCommand: (cmd, title) => host.desktop?.helperCommand(cmd, title) ?? false,
        focusApp: () => host.desktop?.focusApp?.() ?? false,
        hotkeyState: () => host.desktop?.hotkeyState ?? null,
      },
      settings: () => moduleSettings(m.manifest, host.settings()),
      appSettings: () => host.settings(),
    };
  }
}

export function moduleSettings(manifest, settings) {
  const saved = settings.moduleSettings?.[manifest.id] || {};
  const out = {};
  for (const s of manifest.settings || []) out[s.key] = s.key in saved ? saved[s.key] : s.default;
  return out;
}

export function matchPath(pattern, sub) {
  const a = pattern.split('/').filter(Boolean), b = String(sub).split('/').filter(Boolean);
  if (a.length !== b.length) return null;
  const params = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}
