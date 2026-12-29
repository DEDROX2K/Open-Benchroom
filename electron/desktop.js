// Desktop glue for the Electron shell. Same interface as server/core/desktop.js (the Edge fallback),
// so modules call api.desktop.openWindow / startHotkey / helperCommand without knowing which one runs.
import { app as electron, BrowserWindow, globalShortcut, ipcMain, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ICON = path.join(HERE, process.platform === 'win32' ? 'icon.ico' : 'icon.png');
const PRELOAD = path.join(HERE, 'preload.cjs');

// The zoom is ours to remember, in the window data: what Chromium keeps for an address can come back after a reset,
// so every page is put at the saved size as it loads (100% until you choose).
const zoomFile = () => path.join(electron.getPath('userData'), 'zoom.json');
const inRange = z => Math.min(3, Math.max(0.5, Number(z) || 1));
const savedZoom = () => { try { return inRange(JSON.parse(fs.readFileSync(zoomFile(), 'utf8')).zoom); } catch { return 1; } };

const LOCAL = /^(127\.0\.0\.1|localhost)$/;
const isLocal = url => { try { return LOCAL.test(new URL(url).hostname); } catch { return false; } };

// "Ctrl+Alt+Space", "control+shift+k", "Win+J" → an Electron accelerator.
export function toAccelerator(hotkey) {
  return String(hotkey || '').split('+').map(p => p.trim()).filter(Boolean).map(p => {
    const k = p.toLowerCase();
    if (k === 'ctrl' || k === 'control') return 'Ctrl';
    if (k === 'win' || k === 'meta' || k === 'super') return 'Super';
    if (k === 'alt') return 'Alt';
    if (k === 'shift') return 'Shift';
    return p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1);
  }).join('+');
}

export class ElectronDesktop {
  constructor({ logger }) {
    this.logger = logger; this.accelerator = null; this.hotkeyState = null; this.lastFocused = null;
    // The window buttons the page draws (no native title bar).
    ipcMain.on('benchroom:window', (e, cmd, value) => {
      const win = BrowserWindow.fromWebContents(e.sender);
      if (!win || !isLocal(e.senderFrame?.url || '')) return;
      if (cmd === 'zoom') {
        e.sender.setZoomFactor(inRange(value));
        try { fs.writeFileSync(zoomFile(), JSON.stringify({ zoom: inRange(value) })); } catch (err) { this.logger.log('Zoom not saved:', err.message); }
      }
      else if (cmd === 'minimize') win.minimize();
      else if (cmd === 'maximize') win.isMaximized() ? win.unmaximize() : win.maximize();
      else if (cmd === 'close') win.close();
      else if (cmd === 'spell') {                        // a pick from the page's right-click menu on writing
        const { act, word } = value || {};
        if (act === 'replace') e.sender.replaceMisspelling(String(word));
        else if (act === 'learn') e.sender.session.addWordToSpellCheckerDictionary(String(word));
        else if (['cut', 'copy', 'paste', 'selectAll'].includes(act)) e.sender[act]();
      }
      else if (cmd === 'fullscreen') e.sender.executeJavaScript('document.documentElement.requestFullscreen()', true).catch(() => {}); // Esc leaves it
    });
  }

  /** Open a web address in the user's default browser (http and https only). */
  openExternal(url) { if (/^https?:\/\//.test(url)) shell.openExternal(url); }

  openWindow(url, { width = 1400, height = 900 } = {}) {
    const win = new BrowserWindow({
      width, height, minWidth: 720, minHeight: 480, show: false, autoHideMenuBar: true, backgroundColor: '#EDEDEF', icon: ICON,
      titleBarStyle: 'hidden', // the page draws the title bar: logo, tabs and window buttons
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true, preload: PRELOAD },
    });
    win.once('ready-to-show', () => win.show());
    win.webContents.on('dom-ready', () => win.webContents.setZoomFactor(savedZoom()));
    win.on('focus', () => { this.lastFocused = win; });
    const sendMax = () => { if (!win.isDestroyed()) win.webContents.send('benchroom:maximized', win.isMaximized()); };
    win.on('maximize', sendMax); win.on('unmaximize', sendMax); win.webContents.on('did-finish-load', sendMax);
    // Links to the app open in a new app window; anything else goes to the user's browser.
    win.webContents.setWindowOpenHandler(({ url: to }) => {
      if (isLocal(to)) this.openWindow(to);
      else if (/^https?:/.test(to)) shell.openExternal(to);
      return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (e, to) => { if (!isLocal(to)) { e.preventDefault(); if (/^https?:/.test(to)) shell.openExternal(to); } });
    // Ctrl+W would close the whole window (the default menu owns it): hand it to the page, which closes the current tab instead.
    win.webContents.on('before-input-event', (e, input) => {
      if (input.type === 'keyDown' && (input.control || input.meta) && !input.shift && !input.alt && String(input.key).toLowerCase() === 'w') {
        e.preventDefault();
        win.webContents.executeJavaScript("window.dispatchEvent(new Event('benchroom-close-tab'))").catch(() => {});
      }
    });
    // Right-click on writing: the page draws the menu, with the spelling fixes. Nothing typed is kept.
    win.webContents.on('context-menu', (e, p) => {
      if (!p.isEditable) return;
      const { canCut, canCopy, canPaste } = p.editFlags;
      win.webContents.send('benchroom:spell', { word: p.misspelledWord, words: p.dictionarySuggestions.slice(0, 5), canCut, canCopy, canPaste });
    });
    win.loadURL(url);
    return win;
  }

  startHotkey(hotkey, onPress) {
    this.stopHotkey();
    const acc = toAccelerator(hotkey);
    let ok = false;
    try { ok = globalShortcut.register(acc, () => onPress?.()); }
    catch (e) { this.hotkeyState = { hotkey, state: 'error', error: `Can't read the hotkey '${hotkey}'.` }; this.logger.log('Hotkey:', e.message); return { ok: false, reason: 'bad-hotkey' }; }
    if (!ok) {
      this.hotkeyState = { hotkey, state: 'error', error: 'That hotkey is already taken by another app. Pick another in Settings > Quick chat.' };
      this.logger.log(`Global hotkey ${hotkey} is taken.`);
      return { ok: false, reason: 'taken' };
    }
    this.accelerator = acc;
    this.hotkeyState = { hotkey, state: 'ready', error: null };
    this.logger.log(`Global hotkey ${hotkey} registered.`);
    return { ok: true };
  }

  stopHotkey() {
    if (this.accelerator) { try { globalShortcut.unregister(this.accelerator); } catch { /* gone */ } }
    this.accelerator = null;
    if (this.hotkeyState?.state === 'ready') this.hotkeyState.state = 'stopped';
  }

  // Brings the last used app window to the front. False when there is no window.
  focusApp() {
    const wins = BrowserWindow.getAllWindows().filter(w => !w.isDestroyed());
    const win = wins.includes(this.lastFocused) ? this.lastFocused : wins[0];
    if (!win) return false;
    if (win.isMinimized()) win.restore();
    win.show(); win.focus();
    return true;
  }

  // topmost|notopmost|focus <window title>. A window that is still loading may not have its title yet:
  // look for it for up to 5 seconds, like the PowerShell helper did.
  helperCommand(cmd, title, tries = 25) {
    const win = BrowserWindow.getAllWindows().find(w => !w.isDestroyed() && w.getTitle().startsWith(title));
    if (!win) { if (tries > 0) setTimeout(() => this.helperCommand(cmd, title, tries - 1), 200); return true; }
    if (cmd === 'topmost') win.setAlwaysOnTop(true);
    else if (cmd === 'notopmost') win.setAlwaysOnTop(false);
    else if (cmd === 'focus') { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
    return true;
  }
}
