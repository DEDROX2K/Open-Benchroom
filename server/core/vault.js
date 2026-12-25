// Vault: where all user data lives. Paths, atomic writes, settings, daily backups.
// Nothing outside the vault folder is ever written with user data.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';

export const VAULT_DIRS = [
  'canvas', 'daily', 'quick', 'voices', 'lenses', 'presets', 'summaries', 'logs',
  'private', 'private/canvas', 'private/daily', 'private/logs', 'backups',
];

export const DEFAULT_SETTINGS = {
  vaultPath: null, // filled in with the real path on first run
  lmStudio: { baseUrl: 'http://127.0.0.1:1234', model: '', maxConcurrent: 4 }, // '' = whatever LM Studio has loaded
  retry: { maxAttempts: 5, backoffMs: [1000, 2000, 4000, 8000, 16000] },
  timeouts: { firstTokenMs: 120000, totalMs: 300000 },
  defaults: { mode: 'launcher', temperature: 0.7, maxTokens: 800, thinking: false, tweakPreset: 'quick-answer' },
  contextTokenLimit: null, // never guessed: read from LM Studio when it says, otherwise set by the user
  backups: { keep: 14 },
  logs: { retentionDays: 30 },
  quickChatHotkey: 'Ctrl+Alt+Space',
  sound: { enabled: false, master: 0.5, signals: {} },
  theme: 'light',
  modules: { enabled: ['*'], disabled: [] },
};

export const defaultVaultPath = () => path.join(os.homedir(), 'Benchroom');

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
// Saved values win; keys the app doesn't know about are kept as they are.
export function mergeDefaults(defaults, saved) {
  if (!isObj(saved)) return structuredClone(defaults);
  const out = { ...saved };
  for (const [k, v] of Object.entries(defaults)) {
    if (!(k in saved)) out[k] = structuredClone(v);
    else if (isObj(v) && isObj(saved[k])) out[k] = mergeDefaults(v, saved[k]);
  }
  return out;
}

// ---------- atomic writes ----------
// Write <file>.tmp, flush it to disk, then rename over the target. A crash at any point
// leaves either the old file or the new one, never half of one.
// opts.beforeRename is a test hook: it runs after the .tmp is on disk.
export async function atomicWrite(file, data, opts = {}) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  const fh = await fsp.open(tmp, 'w');
  try {
    await fh.writeFile(data);
    await fh.sync();
  } finally { await fh.close(); }
  if (opts.beforeRename) await opts.beforeRename(tmp);
  await renameWithRetry(tmp, file);
}

export const atomicWriteJson = (file, obj, opts) => atomicWrite(file, JSON.stringify(obj, null, 2) + '\n', opts);

// Windows can briefly lock a file (antivirus, indexer, a reader); retry the rename a few times.
async function renameWithRetry(from, to) {
  for (let i = 0; ; i++) {
    try { return await fsp.rename(from, to); }
    catch (e) {
      if (i >= 8 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      await new Promise(r => setTimeout(r, 25 * (i + 1)));
    }
  }
}

export async function readJson(file, fallback = undefined) {
  try { return JSON.parse(await fsp.readFile(file, 'utf8')); }
  catch (e) { if (fallback !== undefined && (e.code === 'ENOENT')) return fallback; throw e; }
}

// ---------- the vault ----------
export class Vault {
  constructor(root) { this.root = path.resolve(root); this.settings = null; }

  path(...parts) {
    const p = path.resolve(this.root, ...parts);
    if (p !== this.root && !p.startsWith(this.root + path.sep)) throw new Error('Path escapes the vault: ' + parts.join('/'));
    return p;
  }

  async init() {
    for (const d of VAULT_DIRS) await fsp.mkdir(this.path(d), { recursive: true });
    await this.cleanTmp();
    this.settings = await this.loadSettings();
    return this;
  }

  // Leftover .tmp files mean a write was interrupted before its rename: the target is intact, drop them.
  async cleanTmp(dir = this.root, depth = 0) {
    if (depth > 4) return;
    let ents = [];
    try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'backups') await this.cleanTmp(p, depth + 1); }
      else if (e.name.endsWith('.tmp')) await fsp.rm(p, { force: true });
    }
  }

  async loadSettings() {
    const file = this.path('settings.json');
    let saved = null;
    try { saved = JSON.parse(await fsp.readFile(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const s = mergeDefaults(DEFAULT_SETTINGS, saved);
    s.vaultPath = this.root;
    if (!saved || JSON.stringify(saved) !== JSON.stringify(s)) await atomicWriteJson(file, s);
    return s;
  }

  async saveSettings(patch) {
    const next = mergeDeep(this.settings, patch);
    next.vaultPath = this.root;
    await atomicWriteJson(this.path('settings.json'), next);
    this.settings = next;
    return next;
  }
}

export function mergeDeep(base, patch) {
  if (!isObj(patch)) return patch === undefined ? base : patch;
  const out = { ...(isObj(base) ? base : {}) };
  for (const [k, v] of Object.entries(patch)) out[k] = isObj(v) && isObj(out[k]) ? mergeDeep(out[k], v) : v;
  return out;
}

// ---------- dates ----------
export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ---------- backups ----------
// backups/YYYY-MM-DD.zip, one per day, newest `keep` kept. Zipped with PowerShell's Compress-Archive
// on Windows (zip on other systems, for development only).
export function zipWithSystem(sources, dest) {
  return new Promise((resolve, reject) => {
    if (process.platform === 'win32') {
      const list = sources.map(s => `'${s.replace(/'/g, "''")}'`).join(',');
      const cmd = `$ErrorActionPreference='Stop'; Compress-Archive -LiteralPath ${list} -DestinationPath '${dest.replace(/'/g, "''")}' -Force`;
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { windowsHide: true, timeout: 10 * 60000 },
        (err, _o, stderr) => err ? reject(new Error(stderr?.trim() || err.message)) : resolve());
    } else {
      const cwd = path.dirname(sources[0]);
      execFile('zip', ['-r', '-q', dest, ...sources.map(s => path.relative(cwd, s))], { cwd, timeout: 10 * 60000 },
        (err, _o, stderr) => err ? reject(new Error(stderr?.trim() || err.message)) : resolve());
    }
  });
}

export async function backupVault(vault, { now = new Date(), keep, zip = zipWithSystem, force = false } = {}) {
  keep = keep ?? vault.settings?.backups?.keep ?? 14;
  const dir = vault.path('backups');
  await fsp.mkdir(dir, { recursive: true });
  const name = `${localDate(now)}.zip`;
  const dest = path.join(dir, name);
  let created = false;
  if (force || !fs.existsSync(dest)) {
    const sources = (await fsp.readdir(vault.root)).filter(n => n !== 'backups' && n !== 'logs' && !n.endsWith('.tmp')).map(n => path.join(vault.root, n)); // logs/ is left out: older versions wrote conversations there
    if (sources.length) {
      // Compress-Archive insists on a .zip name, so the partial file is .partial.zip, renamed when complete.
      const partial = path.join(dir, `${localDate(now)}.partial.zip`);
      await fsp.rm(partial, { force: true });
      await zip(sources, partial);
      await renameWithRetry(partial, dest);
      created = true;
    }
  }
  const removed = await pruneBackups(dir, keep);
  return { file: dest, created, removed };
}

export async function pruneBackups(dir, keep) {
  const zips = (await fsp.readdir(dir)).filter(n => /^\d{4}-\d{2}-\d{2}\.zip$/.test(n)).sort(); // oldest first
  const removed = [];
  while (zips.length > keep) {
    const n = zips.shift();
    await fsp.rm(path.join(dir, n), { force: true });
    removed.push(n);
  }
  return removed;
}
