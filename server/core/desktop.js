// Fallback desktop glue for `node server/index.js --app` (the desktop app uses electron/desktop.js):
// Edge app windows, and the hidden PowerShell helper that owns the global quick-chat hotkey and can keep
// a window on top. On other systems these fall back to the default browser.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const isWin = process.platform === 'win32';

export function findBrowser() {
  const pf86 = process.env['ProgramFiles(x86)'] || '', pf = process.env.ProgramFiles || '';
  return [
    path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ].find(c => c && fs.existsSync(c)) || null;
}

export class Desktop {
  constructor({ logger }) { this.logger = logger; this.helper = null; this.onHotkey = null; }

  // Browser window data (cache, cookies). Not user data: nothing the app saves lives here.
  profileDir() { return path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'OpenBenchroom', 'window'); }

  openWindow(url, { width = 1400, height = 900 } = {}) {
    const browser = isWin ? findBrowser() : null;
    if (browser) {
      spawn(browser, [`--app=${url}`, `--user-data-dir=${this.profileDir()}`, `--window-size=${width},${height}`, '--no-first-run', '--no-default-browser-check'],
        { detached: true, stdio: 'ignore' }).unref();
    } else if (isWin) {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else {
      spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  }

  // ---------- hotkey helper ----------
  startHotkey(hotkey, onPress) {
    this.onHotkey = onPress;
    this.stopHotkey();
    if (!isWin) { this.logger.log('Global hotkey: only on Windows.'); return { ok: false, reason: 'windows-only' }; }
    const script = path.join(ROOT, 'scripts', 'hotkey-helper.ps1');
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script, '-Hotkey', hotkey],
      { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    this.helper = ps;
    this.hotkeyState = { hotkey, state: 'starting', error: null };
    let buf = '';
    ps.stdout.on('data', d => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (line === 'hotkey') this.onHotkey?.();
        else if (line === 'ready') { this.hotkeyState.state = 'ready'; this.logger.log(`Global hotkey ${hotkey} registered.`); }
        else if (line.startsWith('error')) { this.hotkeyState = { hotkey, state: 'error', error: line.slice(6) }; this.logger.log('Hotkey helper:', line); }
      }
    });
    ps.stderr.on('data', d => this.logger.log('Hotkey helper:', d.toString().trim()));
    ps.on('exit', code => { if (this.helper === ps) { this.helper = null; if (this.hotkeyState.state !== 'error') this.hotkeyState.state = 'stopped'; this.logger.log('Hotkey helper exited', code); } });
    ps.stdin.on('error', () => {});
    return { ok: true };
  }

  stopHotkey() {
    if (!this.helper) return;
    const h = this.helper; this.helper = null;
    try { h.stdin.end(); } catch { /* gone */ }
    setTimeout(() => { try { h.kill(); } catch { /* gone */ } }, 1500).unref();
  }

  // Brings an app window to the front (the Edge fallback can only find the home page by its title).
  focusApp() { return this.helperCommand('focus', 'Open Benchroom'); }

  // Commands the helper understands: topmost|notopmost|focus <window title>
  openExternal(url) { openExternal(url); }

  helperCommand(cmd, title) {
    if (!this.helper) return false;
    try { this.helper.stdin.write(`${cmd} ${title}\n`); return true; } catch { return false; }
  }
}

export function openExternal(url) {
  if (!/^https?:\/\/[\w.:/?=&%-]+$/.test(url)) return;
  if (isWin) spawn('cmd.exe', ['/c', 'start', '""', url.replace(/&/g, '^&')], { detached: true, stdio: 'ignore' }).unref();
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
}

export function openPath(p) {
  if (isWin) spawn('explorer.exe', [p], { detached: true, stdio: 'ignore' }).unref();
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [p], { detached: true, stdio: 'ignore' }).unref();
}
