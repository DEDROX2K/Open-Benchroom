// Benchroom desktop app: Electron runs the same server in-process and shows it in its own windows.
// Start with `npm start` (or OpenBenchroom.vbs). `node server/index.js` still runs the server alone for dev.
// Options: --port=3000, --vault=<path>, --profile=<dir> (window data; a different one allows a second,
// separate instance, e.g. a test copy next to the one you use).
import { app as electron, BrowserWindow, session } from 'electron';
import path from 'node:path';
import os from 'node:os';
import { createApp, listen, startServices, stopApp, VERSION } from '../server/index.js';
import { ElectronDesktop } from './desktop.js';
import { APP_ID, setTaskbarDetails, installShortcuts } from './shortcuts.js';

const arg = k => { const a = process.argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : null; };

// Window data (cache, cookies) is browser state, not user data: keep it out of the vault.
electron.setPath('userData', path.resolve(arg('profile') || path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'OpenBenchroom', 'electron')));
electron.setName('Benchroom');
electron.setAppUserModelId(APP_ID);
if (process.platform === 'win32') electron.on('browser-window-created', (_e, win) => setTaskbarDetails(win));

// install-shortcut.ps1: write the shortcuts and leave, with no window.
if (process.argv.includes('--install-shortcuts')) electron.whenReady().then(() => electron.exit(installShortcuts() ? 0 : 1));
else if (!electron.requestSingleInstanceLock()) electron.quit();
else main().catch(e => { console.error(e); electron.exit(1); });

async function main() {
  await electron.whenReady();

  // The page may talk only to this machine and to the Google hosts the web app needs (Drive, the profile picture,
  // fonts). Sign-in itself happens in the user's own browser. Everything else is blocked.
  session.defaultSession.webRequest.onBeforeRequest((details, done) => {
    let host = '';
    try { host = new URL(details.url).hostname; } catch { /* data:, blob: and similar */ }
    const allowed = /^(127\.0\.0\.1|localhost|\[::1\]|www\.googleapis\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|[\w-]+\.googleusercontent\.com)$/.test(host);
    const external = /^(https?|wss?|ftp):/.test(details.url) && !allowed;
    done({ cancel: external });
  });
  session.defaultSession.setPermissionRequestHandler((_wc, perm, ok) => ok(['clipboard-sanitized-write', 'fullscreen'].includes(perm)));

  let app = null, url;
  let desktop;
  try {
    app = await createApp({ vaultPath: arg('vault'), desktop: ({ logger }) => (desktop = new ElectronDesktop({ logger })) });
    await listen(app, Number(arg('port')) || 3000);
    url = `http://127.0.0.1:${app.port}/`;
  } catch (e) {
    // An older `node server/index.js` is already serving: just show it.
    if (e.code !== 'ALREADY_RUNNING') throw e;
    app.logger.log(`Benchroom is already running on port ${e.port}; opening a window on it.`);
    desktop.openWindow(`http://127.0.0.1:${e.port}/`);
    electron.on('window-all-closed', () => electron.quit());
    return;
  }

  process.on('uncaughtException', e => app.logger.log('Unexpected error (kept running):', e));
  process.on('unhandledRejection', e => app.logger.log('Unexpected error (kept running):', e));
  await startServices(app);
  app.logger.log(`Benchroom ${VERSION} (Electron ${process.versions.electron}) running at ${url} (vault: ${app.vault.root})`);
  desktop.openWindow(url);

  electron.on('second-instance', () => desktop.openWindow(url));

  // Last window closed: let running requests finish, then stop. A window opened meanwhile (hotkey) cancels it.
  let quitting = false;
  // Quit (title bar, Ctrl+Q): the page has already asked about running replies, so stop now.
  app.quit = () => {
    if (quitting) return;
    quitting = true;
    for (const w of BrowserWindow.getAllWindows()) w.destroy();
    stopApp(app).catch(e => app.logger.log('Stop failed:', e)).finally(() => electron.quit());
  };
  electron.on('window-all-closed', () => {
    const tryQuit = () => {
      if (quitting || BrowserWindow.getAllWindows().length) return;
      if (app.gateway.active > 0) return void setTimeout(tryQuit, 1000);
      quitting = true;
      app.logger.log('Window closed. Bye.');
      stopApp(app).catch(e => app.logger.log('Stop failed:', e)).finally(() => electron.quit());
    };
    tryQuit();
  });
}
