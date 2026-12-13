// Shell: router, live events from the server, and the host that module web files plug into.
import * as ui from './ui.js';
const { api, h, toast, $ } = ui;
import { renderHome } from './home.js';
import { renderSettings } from './settings.js';
import { renderCanvas } from './canvas/canvas.js';
import { renderModel } from './model.js';
import { mountChrome } from './chrome.js';
import * as auth from './auth.js';
import { renderLogin, renderHandoff } from './login.js';
import { relay, probeRelay } from './relay.js';
import { renderDriveCheck } from './drive-check.js';
import { scaffold, fileName, cleanTitle } from './files.js';
import * as drive from './drive.js';
import { newNode } from './canvas/canvas-ops.js';
import { renderWorkbench } from './workbench.js';
import { renderPage } from './page.js';
import { renderStyleguide } from './styleguide.js';
import { applyLook } from './look.js';
import { showBoot } from './boot.js';
import { installSound } from './sound.js';
import { installNotifications } from './notify.js';
import { maybeOpenDaily } from './daily.js';
import { isPhone } from './device.js';

const EVENTS = ['hello', 'model.state', 'run.stage', 'run.finished', 'run.paused', 'node.created', 'node.updated', 'node.deleted', 'edge.created', 'edge.deleted',
  'frame.changed', 'canvas.updated', 'canvas.created', 'canvas.deleted', 'canvas.opened', 'mode.changed', 'request.queued', 'request.started', 'request.retry',
  'telemetry.sample', 'sound.play', 'modules.changed', 'settings.changed', 'quick.open', 'model.start', 'app.quitting'];

const listeners = new Map();
const windowId = crypto.randomUUID();

export const host = {
  api, h, toast, ui,
  windowId,
  state: { status: null, settings: null, modules: [], serverless: false },
  auth,
  homeSections: [], screens: new Map(), panels: [], nodeActions: [], commands: [], settingsSections: [],
  modes: [{ id: 'free', name: 'Blank canvas', chip: 'Free', text: 'One thought in the middle. Reply to anything, branch anywhere.', builtIn: true }],

  on(name, fn) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); return () => listeners.get(name)?.delete(fn); },
  emit(name, payload) { for (const fn of [...(listeners.get(name) || [])]) { try { fn(payload); } catch (e) { console.error(`Listener for ${name} failed`, e); } } },

  registerHomeSection(s) { host.homeSections.push(s); },
  registerScreen(name, render) { host.screens.set(name, render); },
  registerPanel(p) { host.panels.push(p); },
  registerNodeAction(a) { host.nodeActions.push(a); },
  registerCommand(c) { host.commands.push(c); },
  registerMode(m) { host.modes.push(m); },
  registerSettingsSection(s) { host.settingsSections.push(s); },
  has(moduleId) { return host.state.modules.some(m => m.id === moduleId && m.state === 'running'); },
  navigate(hash) { if (location.hash === hash) route(); else location.hash = hash; },

  /** Hosted web app: look for the desktop app on this computer and, if it runs, use it for AI. */
  async connectRelay() {
    if (!host.state.serverless) return true;
    if (relay.base && host.state.status) return true;
    const st = await probeRelay();
    if (!st) return false;
    host.state.status = st; host.state.relay = true;
    connect(); host.emit('status', st); host.emit('relay', true);
    return true;
  },

  async refreshStatus() {
    try { host.state.status = await api('/api/status'); host.emit('status', host.state.status); } catch { /* server down: the event stream will say */ }
    return host.state.status;
  },
  async refreshSettings() { host.state.settings = await api('/api/settings'); host.emit('settings', host.state.settings); return host.state.settings; },

  async newCanvas({ title = 'Untitled', mode = 'free', rootText = '' } = {}) {
    // New canvases are files in Drive (the vault only holds the older ones).
    const doc = scaffold('canvas', cleanTitle(title)); doc.mode = mode;
    if (rootText) doc.nodes.push(newNode({ type: 'prompt', text: rootText, x: -230, y: -60, w: 460 }));
    const f = await drive.createFile(fileName(title, 'canvas'), doc);
    host.navigate(`#/canvas/${encodeURIComponent(f.id)}`);
    return f;
  },

  // Quits the whole app: every window and the server. Asks first if replies are still being written.
  async quit() {
    if (host.state.serverless) return; // nothing to quit on the web
    const st = await host.refreshStatus();
    const busy = (st?.active || 0) + (st?.queueDepth || 0);
    if (busy && !confirm(`${busy} ${busy === 1 ? 'reply is' : 'replies are'} still being written. Quit anyway? ${busy === 1 ? 'It' : 'They'} will be lost.`)) return;
    stopping = true;
    await api('/api/quit', { method: 'POST' }).catch(() => {});
    showStopped();
  },
};
let stopping = false;
// In the desktop app the window closes itself; a browser tab can't, so it says so.
function showStopped() {
  es?.close();
  document.body.replaceChildren(h('div.stopped', h('div', h('h1', 'Open Benchroom has stopped'), h('p.faint', 'You can close this tab. Start it again with OpenBenchroom.vbs or npm start.'))));
}
window.benchroom = host; // handy in the console

// ---------- live events ----------
let es, downSince = 0;
function connect() {
  es?.close();
  es = new EventSource(`${relay.base}/api/events`);
  for (const name of EVENTS) es.addEventListener(name, e => { let d = {}; try { d = JSON.parse(e.data); } catch { /* keep {} */ } host.emit(name, d); });
  es.onopen = () => { if (downSince) { downSince = 0; host.emit('server', { up: true }); toast('Reconnected to the server'); host.refreshStatus(); } };
  es.onerror = () => { if (stopping) return; if (!downSince) { downSince = Date.now(); host.emit('server', { up: false }); } };
}
host.on('model.state', s => { if (host.state.status) host.state.status.model = { ...host.state.status.model, ...s }; host.refreshStatus(); });

// The server (in app mode) exits a little after the last window closes.
function startHeartbeat() {
const beat = () => fetch('/api/heartbeat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: windowId }) }).catch(() => {});
setInterval(beat, 10000); beat();
addEventListener('pagehide', () => navigator.sendBeacon('/api/bye', new Blob([JSON.stringify({ id: windowId })], { type: 'application/json' })));
}

// ---------- modules ----------
async function loadModules() {
  host.state.modules = await api('/api/modules');
  for (const m of host.state.modules) {
    if (!m.web) continue;
    try { const mod = await import(m.web); await mod.default?.(host, m); }
    catch (e) { console.error(`Module ${m.id} web part failed`, e); m.webError = e.message; toast(`The ${m.name} module couldn’t load its screen: ${e.message}`); }
  }
}
host.on('modules.changed', () => location.reload());
host.on('app.quitting', () => { stopping = true; showStopped(); }); // quit from another window

// ---------- router ----------
let cleanup = null;
async function route() {
  try { cleanup?.(); } catch (e) { console.error(e); }
  cleanup = null;
  const root = $('#app');
  root.replaceChildren();
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  document.title = 'Open Benchroom';
  try {
    if (!parts.length) cleanup = await renderHome(root, host);
    else if (parts[0] === 'page' && parts[1]) cleanup = await renderPage(root, host, parts[1]);
    else if (parts[0] === 'workbench' && parts[1]) cleanup = await renderWorkbench(root, host, parts[1]);
    else if (parts[0] === 'canvas' && parts[1] && isPhone()) { root.append(h('div.screen', h('div.settings', h('h1', 'Canvases are for the web and desktop app'), h('p', 'Open this canvas on a computer. Documents and workbenches work here.'), h('a', { href: '#/' }, 'Go home')))); }
    else if (parts[0] === 'canvas' && parts[1]) cleanup = await renderCanvas(root, host, parts[1]);
    else if (parts[0] === 'styleguide') cleanup = renderStyleguide(root);
    else if (parts[0] === 'drive-check') cleanup = await renderDriveCheck(root, host);
    else if (parts[0] === 'settings') cleanup = await renderSettings(root, host);
    else if (parts[0] === 'model') cleanup = await renderModel(root, host);
    else if (host.screens.has(parts[0])) cleanup = await host.screens.get(parts[0])(root, parts.slice(1), host);
    else { root.append(h('div.screen', h('div.empty', 'Nothing here. ', h('a', { href: '#/' }, 'Go home')))); }
  } catch (e) {
    console.error(e);
    root.replaceChildren(h('div.screen', h('div.settings', h('h1', 'Something went wrong'), h('p', e.message), h('a', { href: '#/' }, 'Go home'))));
  }
  host.emit('routed', parts);
}
addEventListener('hashchange', route);

addEventListener('keydown', e => {
  if (e.key === ',' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); host.navigate('#/settings'); }
  if (e.key.toLowerCase() === 'q' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) { e.preventDefault(); host.quit(); }
});

// Signed out (or the Google session ended): show the sign-in page, never the app.
auth.onChange(what => { if (what === 'expired' || what === 'out') location.reload(); });

(async function boot() {
  applyLook(); showBoot();
  document.fonts?.load('20px "Material Symbols Outlined"').then(f => { if (f.length) document.documentElement.classList.add('ms-ready'); }).catch(() => {});
  // Opened by the desktop app to sign in through this browser (see auth.signInViaBrowser).
  const handoff = new URLSearchParams(location.search).get('handoff');
  if (handoff && /^[a-f0-9-]{36}$/.test(handoff) && !auth.isDesktop()) { renderHandoff($('#app'), handoff); return; }
  if (location.hash === '#/styleguide') { await route(); return; } // design reference, needs no sign-in
  if (!auth.isSignedIn()) { renderLogin($('#app'), { appName: 'Open Benchroom' }); return; }
  await Promise.all([host.refreshStatus(), host.refreshSettings().catch(() => {})]);
  // The local server is optional: on the web (Cloudflare Pages) there is none and its URLs just return the page.
  host.state.serverless = !host.state.status;
  if (host.state.serverless) await host.connectRelay();
  if (host.state.serverless) document.documentElement.dataset.auto = 'os'; // the web app follows the system light/dark setting
  if (!host.state.serverless) {
    connect();
    startHeartbeat();
    await loadModules().catch(e => toast(`Modules didn’t load: ${e.message}`));
  }
  mountChrome(host);
  installSound(host);
  installNotifications(host);
  await route();
  maybeOpenDaily(host);
})();
