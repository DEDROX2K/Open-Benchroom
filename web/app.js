// Shell: router, live events from the server, and the host that module web files plug into.
import * as ui from './ui.js';
const { api, h, toast, $ } = ui;
import { renderHome } from './home.js';
import { renderSettings } from './settings.js';
import { renderCanvas } from './canvas/canvas.js';
import { mountChrome } from './chrome.js';

const EVENTS = ['hello', 'model.state', 'run.stage', 'run.finished', 'run.paused', 'node.created', 'node.updated', 'node.deleted', 'edge.created', 'edge.deleted',
  'frame.changed', 'canvas.updated', 'canvas.created', 'canvas.deleted', 'canvas.opened', 'mode.changed', 'request.queued', 'request.started', 'request.retry',
  'telemetry.sample', 'sound.play', 'modules.changed', 'settings.changed', 'quick.open'];

const listeners = new Map();
const windowId = crypto.randomUUID();

export const host = {
  api, h, toast, ui,
  windowId,
  state: { status: null, settings: null, modules: [] },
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

  async refreshStatus() {
    try { host.state.status = await api('/api/status'); host.emit('status', host.state.status); } catch { /* server down: the event stream will say */ }
    return host.state.status;
  },
  async refreshSettings() { host.state.settings = await api('/api/settings'); host.emit('settings', host.state.settings); return host.state.settings; },

  async newCanvas({ title = 'Untitled', mode = 'free', rootText = '' } = {}) {
    const c = await api('/api/canvases', { method: 'POST', body: { title, mode } });
    if (rootText) await api(`/api/canvases/${c.id}/ops`, { method: 'POST', body: { ops: [{ op: 'addNode', node: { type: 'prompt', text: rootText, x: -230, y: -60, w: 460 } }] } });
    host.navigate(`#/canvas/${c.id}`);
    return c;
  },
};
window.benchroom = host; // handy in the console

// ---------- live events ----------
let es, downSince = 0;
function connect() {
  es = new EventSource('/api/events');
  for (const name of EVENTS) es.addEventListener(name, e => { let d = {}; try { d = JSON.parse(e.data); } catch { /* keep {} */ } host.emit(name, d); });
  es.onopen = () => { if (downSince) { downSince = 0; host.emit('server', { up: true }); toast('Reconnected to the server'); host.refreshStatus(); } };
  es.onerror = () => { if (!downSince) { downSince = Date.now(); host.emit('server', { up: false }); } };
}
host.on('model.state', s => { if (host.state.status) host.state.status.model = { ...host.state.status.model, ...s }; host.refreshStatus(); });

// The server (in app mode) exits a little after the last window closes.
const beat = () => fetch('/api/heartbeat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: windowId }) }).catch(() => {});
setInterval(beat, 10000); beat();
addEventListener('pagehide', () => navigator.sendBeacon('/api/bye', new Blob([JSON.stringify({ id: windowId })], { type: 'application/json' })));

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
    else if (parts[0] === 'canvas' && parts[1]) cleanup = await renderCanvas(root, host, parts[1]);
    else if (parts[0] === 'settings') cleanup = await renderSettings(root, host);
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
});

(async function boot() {
  connect();
  await Promise.all([host.refreshStatus(), host.refreshSettings().catch(() => {})]);
  await loadModules().catch(e => toast(`Modules didn’t load: ${e.message}`));
  mountChrome(host);
  await route();
})();
