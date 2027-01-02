// Shell: router, live events from the server, and the host that module web files plug into.
import { blindsSwitch } from './switch-motion.js';
import './focus-ring.js';
import './press.js';
import { installIconLife, navigating } from './icon-life.js';
import { installLabelIcons } from './label-icons.js';
import * as ui from './ui.js';
import { confirmDialog } from './dialog.js';
const { api, h, toast, $ } = ui;
import { renderPlan } from './plan.js';
import { renderHome } from './home.js';
import { renderSettings } from './settings.js';
import { renderCanvas } from './canvas/canvas.js';
import { mountChrome, windowButtons } from './chrome.js';
import * as auth from './auth.js';
import { renderLogin, renderHandoff } from './login.js';
import { relay, probeRelay } from './relay.js';
import { scaffold, fileName, cleanTitle } from './files.js';
import * as drive from './drive.js';
import { newNode } from './canvas/canvas-ops.js';
import { renderWorkbench } from './workbench.js';
import { renderPage } from './page.js';
import { installAppChat } from './chat-dock.js';
import { installCompass } from './compass/compass.js';
import { applyLook } from './look.js';
import { installTheme } from './theme.js';
import { installSystemBars } from './system-bars.js';
import { showBoot } from './boot.js';
import { installSound, arrive } from './sound.js';
import { installEdgeFade } from './edge-fade.js';
import { installNotifications } from './notify.js';
import { renderCalendar } from './calendar.js';
import { renderQuotes } from './quotes.js';
import { renderTrash } from './trash.js';
import { shortcut, arrivedFor } from './shortcuts.js';
import { renderNotes } from './notes.js';
import { installCalendarReminders } from './calendar-store.js';
import { installSelectionEvents } from './textfx.js';
import { installTooltips } from './tooltip.js';
import { installFields } from './fields.js';
import { setupInstall } from './install.js';
import { isPhone, inPane } from './device.js';
import { installZoom } from './zoom.js';
import { waiting, passing, arrivedAt } from './loading.js';
import { installSplit } from './split.js';
import { installPane, leavesPane } from './pane.js';
import { build } from './game.js';
import { offerFullscreen } from './immerse.js';
import { installTyping } from './typing.js';
import { renderLost } from './lost.js';
import { installMoments } from './moments.js';
import { wantedTask } from './spot.js';
import { installHaptics } from './haptics.js';
import './spell.js';
import { oops } from './oops.js';
import { lock, watchSignIn } from './lock.js';

// the screens with no sequence of their own, and what each is built from, one element after another
const PARTS = {
  workbench: '.wb-head > *, .row--ghead, .tbl > .row--head, .tbl > .row--colhead, .tbl > .row--item, .tbl > .row--add, .tbl > .row--sum, .add-group',
  page: '.pg-crumbs, .pg-status, .pg-edited, .doc-title, .doc-editor .bn-block-outer',
  calendar: '.kal-head > *, .kal-dayhead, .kal-day, .kal-ev, .cal-side > *',
};

const EVENTS = ['hello', 'model.state', 'run.stage', 'run.finished', 'run.paused', 'node.created', 'node.updated', 'node.deleted', 'edge.created', 'edge.deleted',
  'frame.changed', 'canvas.updated', 'canvas.created', 'canvas.deleted', 'canvas.opened', 'mode.changed', 'request.queued', 'request.started', 'request.retry', 'request.done', 'request.error',
  'telemetry.sample', 'sound.play', 'modules.changed', 'settings.changed', 'quick.open', 'model.start', 'app.quitting'];

const listeners = new Map();
const windowId = crypto.randomUUID();

export const host = {
  api, h, toast, ui,
  windowId,
  state: { status: null, settings: null, modules: [], serverless: false },
  auth,
  homeSections: [], screens: new Map(), panels: [], nodeActions: [], commands: [], settingsSections: [],
  modes: [{ id: 'free', name: 'Blank board', chip: 'Free', text: 'One thought in the middle. Reply to anything, branch anywhere.', builtIn: true }],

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
    if (busy && !(await confirmDialog({ title: 'Quit Benchroom?', message: `${busy} ${busy === 1 ? 'reply is' : 'replies are'} still being written. ${busy === 1 ? 'It' : 'They'} will be lost.`, confirm: 'Quit anyway', danger: true }))) return;
    stopping = true;
    await api('/api/quit', { method: 'POST' }).catch(() => {});
    showStopped();
  },
};
let stopping = false;
// In the desktop app the window closes itself; a browser tab can't, so it says so.
function showStopped() {
  es?.close();
  document.body.replaceChildren(h('div.stopped', h('div', h('h1', 'Benchroom has stopped'), h('p.faint', 'You can close this tab. Start it again with OpenBenchroom.vbs or npm start.'))));
}
window.benchroom = host; // handy in the console

// ---------- live events ----------
let es, downSince = 0;
for (const state of ['started', 'done', 'error']) host.on(`request.${state}`, d => dispatchEvent(new CustomEvent('benchroom-run', { detail: { id: d?.requestId, state } })));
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
// Files you open stay alive in the background, so going back to one is instant (no fetching, no rebuilding the editor).
// Home, Settings and the rest are rebuilt each time. At most MAX_LIVE files are kept; the one unused longest goes first.
const KEEP = new Set(['page', 'workbench', 'canvas']), MAX_LIVE = 8, views = new Map();
let active = null, routeSeq = 0;
host.dropView = (kind, id) => {
  const k = `${kind}/${id}`, v = views.get(k);
  if (!v) return;
  views.delete(k);
  let saved; // the screen's last save, for whoever opens the file next
  try { saved = v.cleanup?.(); } catch (e) { console.error(e); }
  v.box.remove();
  if (active === v) active = null;
  return saved;
};
const KEEP_SPLIT = ['page', 'workbench', 'canvas', 'plan'];
const split = inPane ? null : installSplit(host);
function buildIn(box, kind, wait) {
  if (!PARTS[kind]) return;
  const inside = [...box.querySelectorAll('*')].find(el => el.shadowRoot)?.shadowRoot || box; // Tasks keeps its page in a shadow root
  build(inside.querySelectorAll(PARTS[kind]), wait);
}
async function route() {
  const token = ++routeSeq;
  if (active) { // leave the screen we are on: a file stays alive (hidden), anything else is taken down
    if (active.key && views.get(active.key) === active) { active.box.hidden = true; active.title = document.title; try { active.cleanup?.onHide?.(); } catch (e) { console.error(e); } }
    else { try { active.cleanup?.(); } catch (e) { console.error(e); } active.box.remove(); }
    active = null;
  }
  if (inPane && leavesPane()) return;
  const root = $('#app');
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const instead = await shortcut(parts).catch(e => { toast(`Couldn’t do that: ${e.message}`); return '#/'; });
  if (token !== routeSeq) return;
  if (instead) { location.replace(instead); return; }
  if (split) {
    const file = KEEP_SPLIT.includes(parts[0]) && parts[1] ? { k: parts[0], id: parts[1] } : null;
    const shown = await split.show(file, root);
    if (token !== routeSeq) return;
    if (shown) {
      document.body.classList.remove('on-home');
      host.emit('routed', parts);
      return;
    }
  }
  const key = KEEP.has(parts[0]) && parts[1] ? `${parts[0]}/${parts[1]}` : null;
  const live = key && views.get(key);
  if (live) { // already open: just show it again
    live.box.hidden = false; live.at = Date.now(); active = live;
    document.title = live.title || 'Benchroom';
    try { live.cleanup?.onShow?.(); } catch (e) { console.error(e); }
    host.emit('routed', parts);
    pointOut(live, parts, true);
    return;
  }
  document.body.classList.toggle('on-home', !parts.length);
  const arrived = navigating();
  const box = h('div.view'); root.append(box);
  // a file takes a moment to fetch and build: a small loader stands in the page while it does
  const isFile = ['page', 'workbench', 'canvas'].includes(parts[0]) && !!parts[1];
  const mine = { box, key, cleanup: null, at: Date.now(), title: '' };
  active = mine;
  document.title = 'Benchroom';
  let cleanup = null, failed = false;
  const open = async () => {
    const began = performance.now();
    if (!parts.length) cleanup = await renderHome(box, host);
    else if (parts[0] === 'page' && parts[1]) cleanup = await renderPage(box, host, parts[1]);
    else if (parts[0] === 'workbench' && parts[1]) cleanup = await renderWorkbench(box, host, parts[1]);
    else if (parts[0] === 'canvas' && parts[1]) cleanup = await renderCanvas(box, host, parts[1]);
    else if (parts[0] === 'plan' && parts[1]) cleanup = await renderPlan(box, host, parts[1]);
    else if (parts[0] === 'calendar') cleanup = await renderCalendar(box, host);
    else if (parts[0] === 'quotes') cleanup = await renderQuotes(box);
    else if (parts[0] === 'trash') cleanup = await renderTrash(box);
    else if (parts[0] === 'notes') cleanup = await renderNotes(box, host, parts[1]);
    else if (parts[0] === 'settings') cleanup = await renderSettings(box, host, parts[1]);
    else if (parts[0] === 'model') location.replace('#/settings/ai'); // the old Model screen lives in Settings now
    else if (host.screens.has(parts[0])) cleanup = await host.screens.get(parts[0])(box, parts.slice(1), host);
    else cleanup = renderLost(box, host);
    // behind the loader the pieces wait their turn, and arrive as it leaves
    if (isFile) buildIn(box, parts[0], Math.max(0, 480 - (performance.now() - began)) + 160);
  };
  try {
    if (!isFile) await open();
    else {
      // the error is carried out, so the loader still leaves before it is shown
      const error = await passing(root, () => open().then(() => null, e => e));
      if (error) throw error;
    }
  } catch (e) {
    console.error(e); failed = true;
    box.replaceChildren(h('div.screen', oops('Something went wrong', e.message)));
  }
  mine.cleanup = cleanup;
  arrived(!failed);
  if (token !== routeSeq) { // you moved on while this was still loading: put it away
    try { cleanup?.(); } catch (e) { console.error(e); }
    box.remove(); if (active === mine) active = null;
    return;
  }
  if (key && !failed) {
    views.set(key, mine);
    while (views.size > MAX_LIVE) { // drop the file that has gone unused the longest (never the one on screen)
      const old = [...views.entries()].filter(([, v]) => v !== active).sort((a, b) => a[1].at - b[1].at)[0];
      if (!old) break;
      const [k, v] = old; views.delete(k); try { v.cleanup?.(); } catch (e) { console.error(e); } v.box.remove();
    }
  }
  if (!isFile && !failed) buildIn(box, parts[0], 0);
  host.emit('routed', parts);
  pointOut(mine, parts);
}
// a task was asked for by name (spot.js): its list points at it. Or an app-icon shortcut asked for something.
function pointOut(view, parts, stale) {
  arrivedFor(view, parts);
  const id = parts[0] === 'workbench' && view.cleanup?.locate && wantedTask(parts[1]);
  if (id) view.cleanup.locate(id, stale).catch(e => console.error(e));
}
// A new file's loading screen goes up at the press (loading.js `opening`) and comes down once its screen is here.
// Notes, Quotes and Settings open and close by a transition, out of whatever was pressed (user, 2027-01-01). Without a
// press (the browser's back, a reload) they are simply there.
const MOVING = new Set(['notes', 'quotes', 'settings']);
const screenOf = url => (url.split('#/')[1] || '').split(/[/?]/)[0];
let press = null;
addEventListener('click', e => {
  const el = e.composedPath().find(n => n.matches?.('button, a[href], [role="button"], [role="menuitem"]'));
  if (!el) return;
  const rect = el.getBoundingClientRect(); // kept now: a menu's row is gone by the time the screen changes
  press = { at: Date.now(), getBoundingClientRect: () => rect };
}, true);
addEventListener('hashchange', e => {
  const from = screenOf(e.oldURL), to = screenOf(e.newURL), go = () => route().finally(arrivedAt);
  if (from === to || !(MOVING.has(from) || MOVING.has(to))) return go();
  blindsSwitch(press && Date.now() - press.at < 1000 ? press : null, go, { back: !MOVING.has(to) });
});

/* ---------- live: the same file open somewhere else (user, 2026-12-28) ---------- */
// Drive can't tell us, so the screen you're on asks every second and a half, and at once when you come back to the
// window. A cursor resting in the writing doesn't hold it up: only typing just now does, or words in a field you
// haven't left. Each screen keeps what it holds if something of its own is still waiting to be saved.
const LIVE_MS = 1500, TYPING_MS = 5000;
let asking = false, pressing = false; // never mid-drag
addEventListener('pointerdown', () => { pressing = true; }, true);
for (const t of ['pointerup', 'pointercancel', 'blur']) addEventListener(t, () => { pressing = false; }, true);
let typed = null, typedAt = 0;
addEventListener('input', e => { typed = e.composedPath()[0]; typedAt = Date.now(); }, true);
addEventListener('focusout', () => { typed = null; }, true);
const writingHere = () => {
  if (!document.hasFocus()) return false;
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  if (el?.matches?.('input.rename')) return true;
  if (!el || !typed || (el !== typed && !el.contains(typed))) return false;
  return el.isContentEditable ? Date.now() - typedAt < TYPING_MS : !el.matches('[type=search], .home-find');
};
const look = async () => {
  const poll = active?.cleanup?.onPoll;
  if (!poll || asking || pressing || !auth.isSignedIn() || document.hidden || !navigator.onLine || writingHere() || document.querySelector('.dlg-scrim, .menu, .is-carried')) return;
  asking = true;
  try { await poll(); } catch { /* offline, or signed out: the next save or visit says so */ }
  asking = false;
};
setInterval(look, LIVE_MS);
addEventListener('focus', look);
document.addEventListener('visibilitychange', look);

/** Draws the file on screen again from what Drive now holds, behind the one you see, and swaps them: no loading screen. */
host.reloadView = async () => {
  const old = active, parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const render = { page: renderPage, canvas: renderCanvas, plan: renderPlan, workbench: renderWorkbench }[parts[0]];
  if (!old || !render || !parts[1]) return;
  const box = h('div.view.is-next'); $('#app').append(box);
  let cleanup = null;
  try { cleanup = await render(box, host, parts[1]); } catch (e) { console.error(e); box.remove(); return; }
  if (active !== old) { try { cleanup?.(); } catch (e) { console.error(e); } box.remove(); return; }
  const places = [...old.box.querySelectorAll('*')].filter(el => el.scrollTop > 0 && el.className).map(el => [el.className, el.scrollTop]);
  try { old.cleanup?.(); } catch (e) { console.error(e); }
  old.box.remove(); box.classList.remove('is-next');
  for (const [cls, top] of places) { const el = [...box.querySelectorAll('*')].find(x => x.className === cls); if (el) el.scrollTop = top; }
  const mine = { box, key: old.key, cleanup, at: Date.now(), title: document.title };
  active = mine;
  if (old.key) views.set(old.key, mine);
};

addEventListener('keydown', e => {
  if (e.key.toLowerCase() === 'q' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) { e.preventDefault(); host.quit(); }
});

// Signed out (or the Google session ended): show the sign-in page, never the app.
auth.onChange(what => { if (what === 'expired' || what === 'out') location.reload(); });

// An hour's token has run out and nothing can renew it quietly: the sign-in screen covers everything (lock.js), and
// whatever wanted Drive waits for it (user, 2026-12-30).
auth.onAsk(lock);

(async function boot() {
  applyLook(); installTheme(); installSystemBars(); showBoot(); installFields(); installEdgeFade(); installZoom();
  // Opened by the desktop app to sign in through this browser (see auth.signInViaBrowser).
  const handoff = new URLSearchParams(location.search).get('handoff');
  if (handoff && /^[a-f0-9-]{36}$/.test(handoff) && !auth.isDesktop()) { installSound(host); installMoments(); installHaptics(); installIconLife(); renderHandoff($('#app'), handoff); return; }
  if (!auth.isSignedIn()) await auth.resume();
  else auth.resume(); // learns whether the site keeps you signed in, without holding the start up
  if (inPane) { installPane(host); if (!auth.isSignedIn()) return; await start(); return; }
  // The very first time on this device, the loading screen shows for two seconds, whatever there is to wait for.
  const first = !localStorage.getItem('benchroom.seen');
  localStorage.setItem('benchroom.seen', '1');
  // with no connection there is nothing to sign in to: someone who has been here opens their own copy
  const away = !navigator.onLine && !!auth.rememberedEmail();
  if (!auth.isSignedIn() && !away) {
    if (first) await waiting('Benchroom', () => {}, { after: 0, least: 2000 });
    installSound(host); installMoments(); installHaptics(); installIconLife(); renderLogin($('#app'), { appName: 'Benchroom' });
    const buttons = windowButtons(); // there is no top bar here to hold them
    if (buttons) { buttons.classList.add('solo'); document.body.append(buttons); }
    return;
  }
  // Signed in: start the app. If that takes a while, the loading screen covers the wait.
  await waiting(localStorage.getItem('benchroom.side') === 'compass' ? 'Blindspot' : 'Benchroom', first ? start : start(), first ? { after: 0, least: 2000 } : { after: 600, unless: () => $('#app').childElementCount > 0 });
  offerFullscreen();
  installTyping();
})();

async function start() {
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
  const markAi = () => document.documentElement.classList.toggle('no-ai', isPhone() || (host.state.serverless && !host.state.relay));
  markAi(); host.on('relay', markAi);
  if (!inPane) mountChrome(host);
  installSound(host); installMoments(); installHaptics();
  installSelectionEvents(); installTooltips(); setupInstall(); installIconLife(); installLabelIcons();
  if (!inPane) {
    installNotifications(host);
    installCalendarReminders();
    // send what was changed offline, keep a copy of everything for the next time, and let old trash go
    const catchUp = async () => {
      if (!navigator.onLine || !auth.isSignedIn()) return;
      navigator.serviceWorker?.ready.then(r => r.active?.postMessage('warm'));
      const waited = drive.unsentCount();
      await drive.catchUp().catch(() => {});
      if (waited && !drive.unsentCount()) toast('Back online. Your changes are saved', null, 'success');
      await drive.purgeTrash().catch(() => {});
    };
    setTimeout(catchUp, 4000); // after the screen you asked for
    addEventListener('online', catchUp);
    addEventListener('offline', () => toast('You’re offline. Changes are kept and sent when you’re back'));
    if (!isPhone()) installAppChat(host);
  }
  watchSignIn();
  await route();
  // Blindspot is part of the web app too. On a computer its module switch in Settings can turn it off.
  if (!inPane && (host.state.serverless || host.has('compass'))) installCompass(host);
}
