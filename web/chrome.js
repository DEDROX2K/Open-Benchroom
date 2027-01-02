// The shell: one thin bar (wordmark = home, current screen's title, a status stamp, MENU) and the command menu
// The logo opens the blue left panel: Home, new files, open files, recent files, Settings. Window buttons only appear in the desktop app, which has no native title bar.
import { popSquares } from './pop-squares.js';
import { themeButton } from './theme.js';
import { play, arrive } from './sound.js';
import { clip, finished } from './icon-life.js';
import { h, toast, vanish } from './ui.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import { KINDS, createNew } from './files.js';
import { takeIn } from './folders.js';
import { opening } from './loading.js';
import { mountMascot } from './mascot.js';
import { dueCount, recentNotices, onNotify, scanAll, extraNotices, cleared, dueShown, clearNotices } from './notify.js';
import { icon } from './ui.js';
import { installMode, onInstallChange, promptInstall } from './install.js';
import { look, setLook } from './look.js';
import { isPhone } from './device.js';
import { roomForSplit } from './split.js';
import { logoSvg, tileIcon } from './logo-anim.js';
import { soundOn, setSound, onSoundChange } from './sound.js';
import { canBuzz, hapticsOn, setHaptics } from './haptics.js';
import { pickImport } from './import.js';
import { installAiButton } from './ai-button.js';
import { isFolder } from './folders.js';
import { inSpace } from './spaces.js';
import { FOLDER_COLOURS } from './folder-art.js';
import { still } from './game.js';

const SUFFIX = /\s*—\s*Benchroom$/;

// The model's name and a small icon for its state: bouncing bars = loaded and running, an error badge = not loaded,
// the two loaders taking turns = loading, an unplugged server = LM Studio is off.
const GLYPH = { loaded: 'model-loaded', loading: 'loading', unloaded: 'model-unloaded', offline: 'model-offline' };
export const modelGlyph = state => `<span class="mglyph">${icon(GLYPH[state] || GLYPH.unloaded, 16)}</span>`;
/** { name, state, text, title } for the model the app is talking to (LM Studio). */
export function modelInfo(status) {
  const m = status?.model || {}, state = m.state || 'unknown';
  const name = m.model ? String(m.model).split('/').pop() : '';
  const text = state === 'offline' ? 'LM Studio offline' : state === 'loaded' ? (name || 'Model ready') : name ? `${name} · ${state === 'loading' ? 'loading' : 'not loaded'}` : state === 'loading' ? 'Loading model' : state === 'unknown' ? 'Checking…' : 'No model loaded';
  const title = { loaded: 'The model is loaded and running', loading: 'The model is loading', unloaded: 'The model is not loaded', offline: 'LM Studio is not running' }[state] || 'Checking the model';
  return { name, state, text, title: (m.model ? m.model + ': ' : '') + title };
}

/** Minimise, maximise and close, drawn by the page (the desktop app has no title bar). Null in a browser. */
export function windowButtons() {
  const win = window.benchroomWindow;
  if (!win) return null;
  const winBtn = (cls, title, name, run) => h(`button.ch-win.${cls}`, { type: 'button', title, 'aria-label': title, html: icon(name, 14), on: { click: run } });
  const max = winBtn('max', 'Maximise', 'fit', () => win.maximize());
  win.onMaximized(on => { document.body.classList.toggle('win-max', on); max.title = on ? 'Restore' : 'Maximise'; });
  return h('div.ch-winbox', winBtn('min', 'Minimise', 'minus', () => win.minimize()), max, winBtn('close', 'Close', 'x', () => win.close()));
}

export function mountChrome(host) {
  const titleEl = h('span.bar-title', 'Home');
  const dot = h('span.dot'), stampText = h('span.stamp-name', '…');
  const stamp = h('button.stamp.dim', { type: 'button', 'aria-label': 'AI', on: { click: () => host.navigate('#/settings/ai') } }, dot, stampText);
  // Top left, like Confluence and Jira: a button for the left panel, then the logo, which goes straight home.
  const navBtn = h('button.nav-toggle', { type: 'button', 'aria-label': 'Expand sidebar', 'aria-expanded': 'false', 'aria-controls': 'nv', on: { click: () => toggleNav() } },
    h('span.nav-ic', { html: icon('panel-open', 20) }));
  const wordmark = h('button.bar-mark', { type: 'button', title: 'Home', 'aria-label': 'Home', on: { click: () => goHome() } },
    h('span.bar-house', { 'aria-hidden': 'true', html: icon('home', 14) }));
  // on Home already and inside a folder, Home means out of the folder (user, 2026-12-29)
  const goHome = () => { if (/^#?\/?$/.test(location.hash) && document.querySelector('.home-folders .hf-back')) dispatchEvent(new Event('benchroom-home')); else host.navigate('#/'); };
  // The browser tab's icon says where you are (user): the kind of file you are in, red in Blindspot, else the app's green.
  // Only the tab: the logo in the bar stays as it is.
  const GROUND = { workbench: '#FFAC2F', page: '#55CDDA', canvas: '#D98BC9', plan: '#57DB87' };
  const paintMark = () => {
    const compass = document.body.classList.contains('compass-open');
    const ground = compass ? '#E5372F' : GROUND[location.hash.match(/^#\/(\w+)\//)?.[1]] || '#AEF25F';
    const tab = document.querySelector('link[rel="icon"]');
    if (tab) tab.href = tileIcon(ground);
  };
  paintMark(); host.on('routed', paintMark);
  new MutationObserver(paintMark).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  const win = window.benchroomWindow;
  const winBox = windowButtons();

  // ---------- notifications: the bell shows how many tasks are overdue or due today; its panel lists them ----------
  const badge = h('span.bell-n');
  const bell = h('button.bell', { title: 'Notifications', 'aria-label': 'Notifications', 'aria-haspopup': 'dialog', html: icon('bell', 20) + icon('eye', 20) });
  bell.append(badge);
  const recentLeft = () => { const { at } = cleared(); return recentNotices().filter(r => r.at > at); };
  const othersLeft = () => { const { ids } = cleared(); return extraNotices().filter(x => !ids.has(x.id)); };
  const waiting = () => dueCount() + recentLeft().length + othersLeft().length;
  const paintBell = () => { bell.classList.toggle('blink', waiting() > Number(sessionStorage.getItem('benchroom.seen') || 0)); const n = dueCount(); badge.textContent = n > 9 ? '9+' : String(n); badge.hidden = !n; bell.classList.toggle('has', !!n); };
  paintBell(); onNotify(paintBell);
  let panel = null;
  const closePanel = () => { vanish(panel); panel = null; };
  function openPanel() {
    if (panel) return closePanel();
    const paint = () => {
      const d = dueShown(), row = (i, cls) => h('button.nrow' + cls, { on: { click: () => { closePanel(); host.navigate(`#/workbench/${encodeURIComponent(i.wb)}`); } } }, h('span.tag', { html: icon(cls ? 'error-badge' : 'calendar', 14) }), h('span.grow', h('b', i.name || 'Untitled'), h('span.meta', `${i.wbTitle} · ${i.date.slice(5)}`)));
      const sect = (title, list) => list.length ? [h('div.nhead', title), ...list] : [];
      const recent = recentLeft().map(r => h('button.nrow', { on: { click: () => { closePanel(); if (r.href) host.navigate(r.href); } } }, h('span.tag', new Date(r.at).toTimeString().slice(0, 5)), h('span.grow', r.text)));
      const other = othersLeft().map(x => h('button.nrow', { on: { click: () => { closePanel(); x.run(); } } }, h('span.tag', { html: icon('compass', 14) }), h('span.grow', h('b', x.title), h('span.meta', x.meta))));
      const body = [...sect('Blindspot', other), ...sect('Overdue', d.overdue.map(i => row(i, '.late'))), ...sect('Due today', d.today.map(i => row(i, ''))), ...sect('This session', recent)];
      panel.querySelector('.nbody').replaceChildren(...(body.length ? body : [h('div.nempty', { html: `${clip('empty-shrug')}<span>Nothing needs you right now.</span>` })]));
    };
    const again = h('button.icon-btn', { type: 'button', title: 'Check again', 'aria-label': 'Check again', html: icon('refresh', 14), on: { click: async () => { again.disabled = true; try { await scanAll(true); } catch { /* offline */ } paint(); again.disabled = false; } } });
    const clear = h('button.icon-btn', { type: 'button', title: 'Clear all', 'aria-label': 'Clear all', html: icon('trash', 14), on: { click: () => { clearNotices(); paint(); } } });
    panel = h('div.notif.win', h('div.nbar', h('b.ntitle', 'Notifications'), again, clear), h('div.nbody'));
    document.body.append(panel); paint();
    setTimeout(() => addEventListener('pointerdown', function away(e) { if (!panel || panel.contains(e.target) || bell.contains(e.target) || e.composedPath().some(n => n.dataset?.bell)) { if (panel) addEventListener('pointerdown', away, { once: true }); return; } closePanel(); }, { once: true }), 0);
  }
  bell.addEventListener('click', () => { sessionStorage.setItem('benchroom.seen', String(waiting())); bell.classList.remove('blink'); openPanel(); if (panel) arrive(); });
  host.on('routed', closePanel); // the panel doesn't follow you to the next screen

  const SCREEN_ICON = { calendar: 'calendar', quotes: 'quote', notes: 'quick-note', trash: 'trash' }, OWN_HEAD = ['quotes'];
  const tabsEl = h('nav.bar-tabs', { 'aria-label': 'Open files' });
  tabsEl.addEventListener('wheel', e => { if (e.deltaY) { tabsEl.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  const newTabBtn = h('button.tab-new', { type: 'button', title: 'New or open a file', 'aria-label': 'New or open a file', html: icon('plus', 16), on: { click: () => openCmd() } });
  // Screens that are not files (Settings, Notes, Quotes, Calendar, Journal) are tabs like any other (user, 2026-12-30).
  // A phone, which has no row of tabs to spare, and an address that leads nowhere keep a bar of their own, with a way out.
  let lastPlace = '#/';                    // Home or the file you were on: where Close goes back to
  const screenIcon = h('span.tk'), screenName = h('span.tt');
  const closeScreen = () => host.navigate(lastPlace);
  const screenBar = h('div.bar-screen', { hidden: true }, h('div.tab.on', { 'aria-current': 'page' }, screenIcon, screenName,
    h('button.tx', { type: 'button', title: 'Close and go back (Ctrl+W)', 'aria-label': 'Close', html: icon('x', 12), on: { click: closeScreen } })));
  const bar = h('header.chrome', h('div.bar-brand', navBtn, wordmark), screenBar, tabsEl, newTabBtn, h('div.ch-drag'), themeButton(), bell, stamp, winBox);
  document.body.classList.add('has-chrome');
  if (win) document.body.classList.add('frameless');
  document.body.prepend(bar);

  // ---------- tabs: every file you open stays in a row under the bar, so you can jump between them ----------
  const TABS_KEY = 'benchroom.tabs', MAX_TABS = 12, TAG = { page: 'Page', workbench: 'Tasks', canvas: 'Board', plan: 'Plan', settings: 'Settings', calendar: 'Calendar', notes: 'Notes', quotes: 'Quotes', journal: 'Journal', trash: 'Trash' }, KIND_ICON = { settings: 'settings', calendar: 'calendar', notes: 'quick-note', quotes: 'quote', journal: 'journal', plan: 'calendar', page: 'file', workbench: 'list', canvas: 'canvas', trash: 'trash' };
  let tabs = [];
  try { tabs = (JSON.parse(localStorage.getItem(TABS_KEY)) || []).filter(t => t && TAG[t.k] && t.id); } catch { tabs = []; }

  const isFileKind = k => k === 'page' || k === 'workbench' || k === 'canvas' || k === 'plan';
  const hereOf = () => { const sc = location.hash.match(/^#\/(settings|calendar|notes|quotes|journal|trash)(?=[/?]|$)/); if (sc) return { k: sc[1], id: sc[1] }; const m = location.hash.match(/^#\/(page|workbench|canvas|plan)\/([^/?#]+)/); return m ? { k: m[1], id: decodeURIComponent(m[2]) } : null; };
  const saveTabs = () => localStorage.setItem(TABS_KEY, JSON.stringify(tabs));
  const goTab = t => host.navigate(!isFileKind(t.k) ? `#/${t.k}` : `#/${t.k}/${encodeURIComponent(t.id)}`);
  const heard = new Map();                 // file id -> the name its screen last said
  const closed = [];                       // tabs you closed, newest last: Ctrl+Shift+T brings the last one back
  function closeTab(t) {
    const i = tabs.indexOf(t), here = hereOf(), wasHere = here && here.k === t.k && here.id === t.id;
    if (i < 0) return;
    closed.push({ k: t.k, id: t.id, t: t.t }); if (closed.length > 12) closed.shift();
    tabs.splice(i, 1); saveTabs(); paintTabs();
    window.benchroomSplit?.drop(t); // half of a split: the other half stays
    paintTabs();
    host.dropView?.(t.k, t.id); // the file's screen, kept alive in the background, goes with its tab
    if (wasHere) { const next = tabs[i] || tabs[i - 1]; next ? goTab(next) : host.navigate('#/'); }
  }
  // moving a tab along the bar: the others step aside as it is carried, and the order is kept when it lands
  let carrying = false;
  function mover() {
    let el = null;
    const api = {
      from: null,
      lift(node) { el = node; api.from = el.getBoundingClientRect(); carrying = true; el.classList.add('is-placeholder'); },
      move(x) {
        const r = tabsEl.getBoundingClientRect();
        if (x < r.left + 40) tabsEl.scrollLeft -= 12; else if (x > r.right - 40) tabsEl.scrollLeft += 12;
        const others = [...tabsEl.querySelectorAll('.tab')].filter(n => n !== el);
        const before = others.find(n => { const b = n.getBoundingClientRect(); return x < b.left + b.width / 2; }) || null;
        const after = [...tabsEl.querySelectorAll('.tab')];
        if (before ? after[after.indexOf(el) + 1] === before : after[after.length - 1] === el) return;
        const first = new Map(others.map(n => [n, n.getBoundingClientRect().left]));
        others.forEach(n => n.getAnimations().forEach(a => a.cancel()));
        tabsEl.insertBefore(el, before);
        for (const n of others) { const dx = first.get(n) - n.getBoundingClientRect().left; if (Math.abs(dx) > .5) n.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 240, easing: 'steps(3, end)' }); }
        play('tick');
      },
      drop() {
        if (!carrying) return;
        carrying = false;
        const order = [...tabsEl.querySelectorAll('.tab')].map(n => n.dataset.key);
        tabs.sort((a, b) => order.indexOf(`${a.k}/${a.id}`) - order.indexOf(`${b.k}/${b.id}`));
        saveTabs(); paintTabs();
      },
    };
    return api;
  }
  function paintTabs() {
    if (carrying) return; // never redraw under the hand
    const here = hereOf(), phone = isPhone(), route = location.hash.replace(/^#\/?/, '').split('/')[0];
    const barred = !!here && phone && !isFileKind(here.k) && here.k !== 'settings';
    const away = barred || (!here && !!route);
    screenBar.hidden = !away; tabsEl.hidden = newTabBtn.hidden = away;
    if (away) {
      screenName.textContent = SCREEN_ICON[route] || host.screens.has(route) ? (route[0].toUpperCase() + route.slice(1)).replace(/-/g, ' ') : 'Not found';
      screenIcon.innerHTML = icon(SCREEN_ICON[route] || 'file', 14);
      screenBar.classList.toggle('own-head', OWN_HEAD.includes(route)); // these say their name themselves on a phone
    }
    else lastPlace = location.hash || '#/';
    // the halves of a split sit side by side, left one first, with the link between them
    const split = window.benchroomSplit, s = split?.state;
    const find = f => f && tabs.find(x => x.k === f.k && x.id === f.id);
    const left = find(s?.a), right = find(s?.b), paired = !!left && !!right && !phone;
    if (paired && tabs.indexOf(right) !== tabs.indexOf(left) + 1) { tabs.splice(tabs.indexOf(right), 1); tabs.splice(tabs.indexOf(left) + 1, 0, right); saveTabs(); }
    // between two tabs: nothing until the pointer is there, then the way to put them side by side
    const canSplit = !!split && roomForSplit();
    const splitGap = (a, b) => h('span.tab-gap', h('button.tab-split', { type: 'button', title: 'Split screen with these two (Ctrl+\\)', 'aria-label': `Split ${a.t || 'Untitled'} and ${b.t || 'Untitled'}`,
      on: { click: () => split.open(a, b, here && [a, b].some(f => f.k === here.k && f.id === here.id) ? tabs.find(x => x.k === here.k && x.id === here.id) : a) } }));
    tabsEl.replaceChildren(
      ...tabs.flatMap((t, i) => {
        const on = !!here && here.k === t.k && here.id === t.id;
        const pair = paired && (t === left || t === right);
        const tab = h('div.tab' + (on ? '.on' : '') + (pair ? '.pair' : ''), { 'data-key': `${t.k}/${t.id}`, title: t.t || 'Untitled', 'aria-current': on ? 'page' : null,
          on: { click: e => { if (!e.target.closest('.tx')) goTab(t); }, auxclick: e => { if (e.button === 1) { e.preventDefault(); closeTab(t); } } } },
          h('span.tk', { title: TAG[t.k], html: icon(KIND_ICON[t.k], 14) }), h('span.tt', t.t || 'Untitled'),
          h('button.tx', { type: 'button', title: 'Close tab', 'aria-label': `Close ${t.t || 'tab'}`, html: icon('x', 12), on: { click: () => closeTab(t) } }));
        tab.addEventListener('pointerdown', e => split?.grab(e, t, tab, mover()));
        if (pair && t === left) return [tab, h('button.tab-link', { type: 'button', title: 'Close split screen (Ctrl+\\)', 'aria-label': 'Close split screen', on: { click: () => split.close(here) } })];
        const after = tabs[i + 1];
        return canSplit && after && isFileKind(t.k) && isFileKind(after.k) ? [tab, splitGap(t, after)] : [tab];
      }));
    tabsEl.querySelector('.tab.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function syncTabs() {
    const here = hereOf();
    if (here && !(isPhone() && !isFileKind(here.k) && here.k !== 'settings') && !tabs.some(x => x.k === here.k && x.id === here.id)) {
      const t = { ...here, t: isFileKind(here.k) ? heard.get(here.id) || '' : TAG[here.k] }; tabs.push(t);
      while (tabs.length > MAX_TABS) tabs.splice(tabs.findIndex(x => x !== t), 1); // the oldest goes first
      saveTabs();
    }
    paintTabs();
  }
  // Each screen says its own file's name (screenTitle in ui.js). The window's title is one for the whole app, so a file
  // that finished loading late used to give its name to the tab you had moved on to (user, 2026-12-29).
  /** Names every open tab after its file as Drive has it: mends names mixed up before, and files renamed elsewhere. */
  async function nameTabs() {
    let files;
    try { files = await drive.listFiles(); } catch { return; }
    let changed = false;
    for (const t of tabs) {
      const f = isFileKind(t.k) && t.k !== 'plan' && files.find(x => x.id === t.id);
      const name = f && drive.titleOf(f.name);
      if (name && t.t !== name) { t.t = name; changed = true; }
    }
    if (changed) { saveTabs(); paintTabs(); }
  }
  // ---------- keyboard: move between tabs like a browser ----------
  // Ctrl+Tab / Ctrl+Shift+Tab or Ctrl+PageDown / PageUp: next / previous (Home counts as the first stop).
  // Ctrl+1..8 or Alt+1..8: that file tab, Ctrl+9 / Alt+9: the last one. Ctrl+W: close this tab. Ctrl+Shift+T: bring back the last closed tab.
  // (A web browser keeps Ctrl+Tab, Ctrl+W and Ctrl+Shift+T for itself; Alt+1..9 and Ctrl+Alt+arrows work there. The desktop app takes them all.)
  function stops() { return [{ home: true }, ...tabs]; }
  function stopIndex() { const here = hereOf(); if (!here) return 0; const i = stops().findIndex(s => s.k === here.k && s.id === here.id); return i < 0 ? 0 : i; }
  function goStop(i) { const list = stops(), s = list[(i + list.length) % list.length]; s.home ? host.navigate('#/') : goTab(s); }
  function reopenTab() {
    const t = closed.pop(); if (!t) return;
    if (!tabs.some(x => x.k === t.k && x.id === t.id)) { tabs.push({ ...t }); saveTabs(); }
    goTab(t);
  }
  function closeCurrent() {
    const here = hereOf(), t = here && tabs.find(x => x.k === here.k && x.id === here.id);
    if (t) closeTab(t);
    else if (!screenBar.hidden) closeScreen(); // on Home there is nothing to close, and Ctrl+W never closes the app
  }
  addEventListener('keydown', e => {
    if (document.querySelector('.dlg-scrim')) return;
    const mod = e.ctrlKey || e.metaKey, k = e.key;
    if (mod && !e.altKey && k === 'Tab') { e.preventDefault(); goStop(stopIndex() + (e.shiftKey ? -1 : 1)); }
    else if (mod && !e.altKey && (k === 'PageDown' || k === 'PageUp')) { e.preventDefault(); goStop(stopIndex() + (k === 'PageDown' ? 1 : -1)); }
    else if (mod && e.altKey && (k === 'ArrowRight' || k === 'ArrowLeft')) { e.preventDefault(); goStop(stopIndex() + (k === 'ArrowRight' ? 1 : -1)); }
    else if (/^[1-9]$/.test(k) && ((mod && !e.altKey && !e.shiftKey) || (e.altKey && !mod && !e.shiftKey))) {
      const list = stops().slice(1); if (!list.length) return;
      e.preventDefault(); goTab(k === '9' ? list[list.length - 1] : list[Number(k) - 1] || list[list.length - 1]);
    }
    else if (mod && !e.altKey && !e.shiftKey && k.toLowerCase() === 'w') { e.preventDefault(); closeCurrent(); }
    else if (mod && !e.altKey && e.shiftKey && k.toLowerCase() === 't') { e.preventDefault(); reopenTab(); }
  });
  addEventListener('benchroom-close-tab', closeCurrent); // sent by the desktop app, which would otherwise close the window on Ctrl+W
  host.on('routed', syncTabs);
  addEventListener('benchroom-split', () => paintTabs());
  addEventListener('resize', () => { if (tabsEl.querySelector('.tab-gap') ? !roomForSplit() : roomForSplit() && tabs.length > 1) paintTabs(); });
  host.openTabs = () => tabs;
  nameTabs();
  // a screen says its name while it is still loading, before its tab is made: it is remembered for then
  addEventListener('benchroom-tab-title', e => { const { k, id, t: name } = e.detail; if (name) heard.set(id, name); const t = tabs.find(x => x.k === k && x.id === id); if (t && name && t.t !== name) { t.t = name; saveTabs(); paintTabs(); } });
  host.on('file.deleted', p => { const t = tabs.find(x => x.id === p?.id); if (t) closeTab(t); });
  paintTabs();

  // ---------- the AI button ----------
  installAiButton(host, { stamp, dot, text: stampText, glyph: modelGlyph });

  // ---------- title follows the screen ----------
  const titleNow = () => document.title.replace(SUFFIX, '').trim();
  const paintTitle = () => { const t = titleNow(); titleEl.textContent = !t || t === 'Benchroom' ? 'Home' : t; };
  host.on('routed', parts => { paintTitle(); if (!parts.length) titleEl.textContent = 'Home'; });
  new MutationObserver(paintTitle).observe(document.querySelector('title'), { childList: true, characterData: true, subtree: true });

  // ---------- left panel: opened by the button at the top left ----------
  // On a wide screen the button docks the panel and the page moves over to make room; it stays that way next time.
  // On a phone the panel slides over the page instead, with a scrim, and closes when you pick something.
  const NAV_PIN = 'benchroom.navPinned';
  let nav = null, navScrim = null, navDocked = false, navPeek = false, navFiles = null, navFetched = 0, navOpenKinds = null;
  const narrow = matchMedia('(max-width: 700px)');
  const overlayNav = () => isPhone() || narrow.matches;
  const settle = () => setTimeout(() => dispatchEvent(new Event('resize')), 260);   // screens that measure themselves redraw at the new width
  // "Install app": a real prompt where the browser has one, the two-step instructions on iPhone and iPad
  function installBtn() {
    const m = installMode(); if (!m) return null;
    const b = h('button.nv-install', { type: 'button', html: `${icon('download', 18)}<span>Install app</span>` });
    b.addEventListener('click', async () => {
      if (installMode() === 'ready') { await promptInstall(); return; }
      toast('On iPhone or iPad: tap Share, then “Add to Home Screen”.');
    });
    onInstallChange(() => { if (!installMode()) b.remove(); });
    return b;
  }
  function paintNavBtn() {
    const on = !!nav && !navPeek;
    navBtn.innerHTML = `<span class="nav-ic">${icon(on ? 'panel-close' : 'panel-open', 20)}</span>`;   // the icon shows what a click will do
    navBtn.setAttribute('aria-expanded', String(on)); navBtn.setAttribute('aria-label', on ? 'Collapse sidebar' : 'Expand sidebar'); navBtn.classList.toggle('on', on);
  }
  function closeNav(instant = false) {
    if (!nav) return;
    const n = nav, sc = navScrim, was = navDocked; nav = navScrim = null; navDocked = false; navPeek = false; clearTimeout(peekT);
    document.body.classList.remove('nv-open', 'nv-docked', 'nv-peek');
    if (instant) document.body.classList.add('nv-instant');
    n.classList.remove('open'); sc?.classList.remove('open');
    setTimeout(() => { n.remove(); sc?.remove(); }, instant ? 0 : 220);
    if (instant) requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove('nv-instant')));
    paintNavBtn();
    if (was) settle();
  }
  // Clicking the button docks the panel (or collapses it); resting the pointer on it shows the panel over the page until you move away.
  let peekT = 0;
  function toggleNav() {
    clearTimeout(peekT);
    if (nav && navPeek) { dockNav(); return; }
    if (nav) { if (navDocked) localStorage.setItem(NAV_PIN, '0'); closeNav(); }
    else openNav();
  }
  function dockNav() {
    navPeek = false; navDocked = true; localStorage.setItem(NAV_PIN, '1');
    nav.classList.remove('peek'); nav.classList.add('docked');
    document.body.classList.remove('nv-peek'); document.body.classList.add('nv-docked');
    fillNav(); paintNavBtn(); settle();
  }
  const peekOk = e => !e || e.pointerType === 'mouse';
  const wantPeek = e => { if (!peekOk(e) || nav || overlayNav()) return; clearTimeout(peekT); peekT = setTimeout(() => { if (!nav) openNav(false, true); }, 110); };
  const wantLeave = () => { clearTimeout(peekT); if (!nav || !navPeek) return; peekT = setTimeout(() => { if (navPeek && !nav.matches(':hover') && !navBtn.matches(':hover')) closeNav(); }, 260); };
  navBtn.addEventListener('pointerenter', wantPeek); navBtn.addEventListener('pointerleave', wantLeave);
  function openNav(instant = false, peek = false) {
    if (nav) return;
    closeCmd();
    navPeek = peek && !overlayNav();
    navDocked = !navPeek && !overlayNav();
    if (navDocked) localStorage.setItem(NAV_PIN, '1');
    nav = h('aside.nv' + (navDocked ? '.docked' : navPeek ? '.peek' : ''), { id: 'nv', 'aria-label': 'Menu' });
    if (navPeek) { nav.addEventListener('pointerenter', () => clearTimeout(peekT)); nav.addEventListener('pointerleave', wantLeave); }
    if (!navDocked && !navPeek) { navScrim = h('div.nv-scrim', { on: { pointerdown: () => closeNav() } }); document.body.append(navScrim); }
    document.body.append(nav);
    if (instant) document.body.classList.add('nv-instant');
    document.body.classList.add(navDocked ? 'nv-docked' : navPeek ? 'nv-peek' : 'nv-open');
    fillNav(); paintNavBtn();
    if (instant) { nav.classList.add('open'); requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.remove('nv-instant'))); }
    else requestAnimationFrame(() => { nav?.classList.add('open'); navScrim?.classList.add('open'); });
    if (navDocked) settle(); else if (!navPeek) nav.querySelector('.nv-item')?.focus();
  }
  function fillNav() {
    if (!nav) return;
    const keep = nav.querySelector('.nv-body')?.scrollTop || 0;
    const here = hereOf(), route = location.hash.replace(/^#\/?/, '').split('/')[0];
    const go = fn => () => { if (!navDocked) closeNav(); fn(); };   // a panel over the page (hover or phone) closes when you pick something
    const item = (iconName, label, run, { on = false, meta = '', cls = '' } = {}) => h('button.nv-item' + (on ? '.on' : '') + cls, { type: 'button', 'aria-current': on ? 'page' : null, on: { click: go(run) } },
      h('span.nv-ic', { html: iconName ? icon(iconName, 16) : '' }), h('span.grow', label), meta ? h('span.nv-meta', meta) : null);
    const base = baseItems(), pick = l => base.find(i => i.label === l);
    const link = (ic, label, on) => { const it = pick(label); return it ? item(KNOWN_ICON[ic], label, it.run, { on }) : null; };
    const links = [link('home', 'Home', !here && !route), link('calendar', 'Calendar', route === 'calendar'), link('chat', 'Quick chat', false)].filter(Boolean);
    if (host.compass) links.push(item('compass', 'Blindspot', () => host.compass.show()));
    const settings = link('settings', 'Settings', route === 'settings');
    const newBtn = h('button.nv-new', { type: 'button', title: 'New plan, page, tasks or board', html: `${icon('plus', 16)}<span>New</span>`, on: { click: go(openCmd) } });
    const starSec = h('div.nv-group'), tree = h('div.nv-group', h('div.nv-empty', { html: `${clip('loading-walk', { loop: true })} Loading…` }));
    const TYPES = [['plan', 'Plans', 'calendar'], ['page', 'Pages', 'file'], ['workbench', 'Tasks', 'list'], ['canvas', 'Boards', 'canvas']];
    if (!navOpenKinds) { try { navOpenKinds = new Set(JSON.parse(localStorage.getItem('benchroom.navOpen')) || ['workbench']); } catch { navOpenKinds = new Set(['workbench']); } }
    if (here) navOpenKinds.add(here.k);   // the file you are on is never hidden in a closed group
    const fileRow = (f, child = false) => {
      const kind = drive.kindOf(f.name), fav = drive.isFavourite(f), here2 = !!here && here.id === f.id;
      const star = h('span.nv-star' + (fav ? '.on' : ''), { role: 'button', tabindex: 0, title: fav ? 'Remove star' : 'Star', 'aria-label': fav ? 'Remove star' : 'Star', html: icon('star', 14),
        on: { click: async e => { e.stopPropagation(); e.preventDefault(); popSquares(e.currentTarget, !fav); f.appProperties = { ...(f.appProperties || {}) }; if (fav) delete f.appProperties.fav; else f.appProperties.fav = '1'; paintFiles(); try { await drive.setFavourite(f.id, !fav); } catch { toast('Couldn’t save the star'); } },
          keydown: e => { if (e.key === 'Enter' || e.key === ' ') e.target.click(); } } });
      const row = item(KIND_ICON[kind], drive.titleOf(f.name), () => host.navigate(`#/${kind}/${encodeURIComponent(f.id)}`), { on: here2, cls: child ? '.has-star.child' : '.has-star' });
      row.append(star); return row;
    };
    function paintFiles() {
      if (!navFiles) return;
      const here_ = inSpace(navFiles); // the panel shows the workspace you are in
      const ok = here_.filter(f => drive.kindOf(f.name));
      const favs = ok.filter(drive.isFavourite);
      starSec.hidden = !favs.length;
      starSec.replaceChildren(h('div.nv-sec', 'Starred'), ...favs.map(f => fileRow(f)));
      // two ways to look through the same files: by kind, or by the folders made on Home
      const view = localStorage.getItem('benchroom.navView') === 'folders' ? 'folders' : 'files';
      const tabFor = (v, label) => h('button.nv-view', { type: 'button', 'aria-pressed': String(view === v), on: { click: () => { if (view === v) return; localStorage.setItem('benchroom.navView', v); play('select'); paintFiles(); slideIn(); } } }, label);
      const slideIn = () => { if (!still()) [...tree.children].slice(1).forEach(el => el.animate([{ transform: `translateX(${view === 'files' ? '' : '-'}100%)` }, { transform: 'none' }], { duration: 240, easing: 'steps(3, end)' })); };
      /** A heading that opens to the files under it. */
      const group = (key, label, mine, none, colour) => {
        const open = navOpenKinds.has(key);
        const head = h('button.nv-item.nv-folder', { type: 'button', 'aria-expanded': String(open), on: { click: () => {
          open ? navOpenKinds.delete(key) : navOpenKinds.add(key);
          localStorage.setItem('benchroom.navOpen', JSON.stringify([...navOpenKinds])); paintFiles();
        } } }, h('span.nv-ic', { html: icon(open ? 'chevron-down' : 'chevron-right', 14) }), colour ? h('i.nv-mark', { style: `background:${colour}` }) : null, h('span.grow', label), h('span.nv-meta', String(mine.length)));
        return open ? [head, h('div.nv-kids', ...(mine.length ? mine.map(f => fileRow(f, true)) : [h('div.nv-empty', none)]))] : [head];
      };
      const folders = here_.filter(isFolder).sort((a, b) => a.name.localeCompare(b.name));
      const list = view === 'files'
        ? TYPES.flatMap(([kind, label]) => group(kind, label, ok.filter(f => drive.kindOf(f.name) === kind), `No ${label.toLowerCase()} yet.`))
        : folders.length ? folders.flatMap(f => group(f.id, f.name.replace(/\.folder$/, ''), ok.filter(x => x.appProperties?.folder === f.id), 'This folder is empty.', (FOLDER_COLOURS[f.appProperties?.colour] || FOLDER_COLOURS.yellow).y))
          : [h('div.nv-empty', 'No folders yet. Make one on Home.')];
      tree.replaceChildren(h('div.nv-views', { role: 'group', 'aria-label': 'Show' }, tabFor('files', 'Files'), tabFor('folders', 'Folders')), ...list);
    }
    const dot = h('span.mg'), stateText = h('span.grow.nv-model');
    if (host.state.serverless) { const on = !!host.state.relay; dot.className = 'dot' + (on ? ' ok' : ''); stateText.textContent = on ? 'AI on' : 'AI off'; }
    else { const mi = modelInfo(host.state.status); dot.innerHTML = modelGlyph(mi.state); dot.title = mi.title; stateText.textContent = mi.text; stateText.title = mi.title; }
    nav.replaceChildren(...[
      navDocked || navPeek ? null : h('div.nv-head', h('span.bar-logo', { html: logoSvg({ height: 22, fill: 'var(--ink)' }) }), h('span.grow'), h('button.nv-x', { type: 'button', title: 'Close', 'aria-label': 'Close menu', html: icon('x', 16), on: { click: () => closeNav() } })),
      h('div.nv-body', newBtn, h('div.nv-group', ...links), starSec, tree),
      installBtn(),
      h('div.nv-foot', importBtn(), trashBtn(), settings, h('div.nv-status', isPhone() ? null : dot, isPhone() ? null : stateText, buzzBtn(), soundBtn()))].filter(Boolean));
    starSec.hidden = true;
    nav.querySelector('.nv-body').scrollTop = keep;
    paintFiles();                                      // what we already know, at once; the list is refreshed below
    if (Date.now() - navFetched < 4000 && navFiles) return;
    navFetched = Date.now();
    drive.listFiles().then(fs => { navFiles = fs; if (nav) paintFiles(); })
      .catch(() => { if (nav && !navFiles) { tree.replaceChildren(h('div.nv-empty', { html: `${clip('error')} Couldn’t load your files.` })); } });
  }
  const KNOWN_ICON = { home: 'home', file: 'file', journal: 'journal', chat: 'chat', model: 'sparkles', settings: 'settings', calendar: 'calendar' };
  // A docked panel stays as you move between screens (and refreshes what is open); a panel over the page closes.
  host.on('routed', () => { if (!nav) return; if (navDocked) fillNav(); else closeNav(); });
  addEventListener('benchroom-space', () => { navFetched = 0; fillNav(); });
  narrow.addEventListener('change', () => { if (nav && navDocked && overlayNav()) closeNav(true); });

  // ---------- command menu ----------
  let cmd = null;
  const closeCmd = () => { vanish(cmd); cmd = null; };
  async function make(kind) {
    const take = takeIn?.(); // Home with a folder open: the file goes in there, and is seen going
    let failed = take ? null : opening(document.querySelector('#app'));
    try {
      if (kind === 'canvas' && !take) { await host.newCanvas({ mode: 'free' }); return; }
      const f = take ? await take(kind, createNew(kind)) : await createNew(kind); play('add');
      if (take) failed = opening(document.querySelector('#app'));
      finished();
      host.navigate(`#/${kind}/${encodeURIComponent(f.id)}`);
    } catch (e) { failed?.(); if (!(e instanceof auth.AuthError)) toast(`Couldn’t create it: ${e.message}`); }
  }
  function baseItems() {
    const go = hash => () => host.navigate(hash);
    return [
      { tag: 'Go', label: 'Home', run: go('#/') },
      { tag: 'Go', label: 'Calendar', run: go('#/calendar') },
      { tag: 'New', label: 'New board', run: () => make('canvas') },
      { tag: 'New', label: 'New plan', run: () => make('plan') },
      { tag: 'New', label: 'New page', run: () => make('page') },
      { tag: 'New', label: 'New tasks', run: () => make('workbench') },
      host.openQuick ? { tag: 'Go', label: 'Quick chat', run: () => host.toggleQuick() } : null,
      { tag: 'Go', label: 'Settings', run: go('#/settings') },
    ].filter(Boolean);
  }
  // Files from elsewhere come in here, at the foot of the left panel.
  function importBtn() {
    return h('button.nv-item.nv-import', { type: 'button', on: { click: () => pickImport() } }, h('span.nv-ic', { html: icon('import', 14) }), h('span.grow', 'Import'));
  }
  function trashBtn() {
    return h('button.nv-item.nv-import', { type: 'button', on: { click: () => host.navigate('#/trash') } }, h('span.nv-ic', { html: icon('trash', 14) }), h('span.grow', 'Trash'));
  }
  // Vibrations, beside the sound: on a phone, where there is something to vibrate.
  function buzzBtn() {
    if (!isPhone() && !canBuzz()) return null;
    const b = h('button.nv-snd.nv-buzz', { type: 'button', on: { click: () => { setHaptics(!hapticsOn()); paint(); } } });
    const paint = () => { const on = hapticsOn(); b.innerHTML = icon(on ? 'vibrate' : 'vibrate-off', 14); b.setAttribute('aria-label', on ? 'Vibration on' : 'Vibration off'); b.setAttribute('aria-pressed', String(on)); b.title = on ? 'Turn vibration off' : 'Turn vibration on'; };
    paint();
    return b;
  }
  // The switch for sound effects, at the bottom of the left panel.
  function soundBtn() {
    const b = h('button.nv-snd', { type: 'button', on: { click: () => setSound(!soundOn()) } });
    const paint = () => { b.innerHTML = icon(soundOn() ? 'sound' : 'mute', 14); b.setAttribute('aria-label', soundOn() ? 'Sound on' : 'Sound off'); b.setAttribute('aria-pressed', String(soundOn())); b.title = soundOn() ? 'Turn sound effects off' : 'Turn sound effects on'; };
    paint(); const off = onSoundChange(() => { if (b.isConnected) paint(); else off(); });
    return b;
  }
  function openCmd() {
    if (cmd) return closeCmd();
    let items = baseItems(), recent = [], q = '', sel = 0;
    const input = h('input.cmd-input', { placeholder: 'Type to filter…', 'aria-label': 'Filter', autocomplete: 'off', spellcheck: false });
    const list = h('div.opts', { role: 'listbox' });
    const secret = () => (q === 'paper' ? [{ tag: 'Secret', label: look().paper ? 'Paper theme: turn off' : 'Paper theme: turn on', run: () => setLook({ paper: !look().paper }) }] : []);
    const visible = () => [...secret(), ...items, ...recent].filter(i => !q || i.tag === 'Secret' || i.label.toLowerCase().includes(q));
    const paint = () => {
      const v = visible(); sel = Math.min(sel, Math.max(0, v.length - 1));
      list.replaceChildren(...(v.length ? v.map((it, i) => h('button' + (i === sel ? '.on' : ''), { role: 'option', on: { click: () => pick(it), mousemove: () => { if (sel !== i) { sel = i; paint(); } } } },
        h('span.tag', it.tag), h('span.grow', it.label), it.meta ? h('span.meta', it.meta) : null)) : [h('li', { html: `${clip('empty-shrug')} Nothing matches` })]));
      list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
    };
    const pick = it => { closeCmd(); it.run(); };
    input.addEventListener('input', () => { q = input.value.trim().toLowerCase(); sel = 0; paint(); });
    input.addEventListener('keydown', e => {
      const v = visible();
      if (e.key === 'ArrowDown') { sel = (sel + 1) % Math.max(1, v.length); paint(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = (sel + v.length - 1) % Math.max(1, v.length); paint(); e.preventDefault(); }
      else if (e.key === 'Enter' && v[sel]) { pick(v[sel]); }
      else if (e.key === 'Escape') closeCmd();
    });
    cmd = h('div.cmd', { on: { pointerdown: e => { if (e.target === cmd) closeCmd(); } } },
      h('div.win.cmd-win.in', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Go to' }, h('div.win-title', 'Go to…'), h('div.cmd-find', input), list));
    document.body.append(cmd); paint(); input.focus();
    setTimeout(() => cmd?.querySelector('.cmd-win')?.classList.remove('in'), 700); // the intro plays once, not on every repaint of the list
    drive.listFiles().then(fs => {
      if (!cmd) return;
      recent = fs.filter(f => drive.kindOf(f.name)).sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || '')).slice(0, 8).map(f => {
        const kind = drive.kindOf(f.name);
        return { tag: KINDS[kind]?.tag || kind, label: drive.titleOf(f.name), run: () => host.navigate(`#/${kind}/${encodeURIComponent(f.id)}`) };
      });
      paint();
    }).catch(() => {});
  }
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && cmd) closeCmd();
    else if (e.key === 'Escape' && nav && !navDocked) closeNav();
    else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key === '[' && !document.querySelector('.dlg-scrim')) { e.preventDefault(); toggleNav(); }
  });
  host.on('routed', closeCmd);
  if (localStorage.getItem(NAV_PIN) === '1' && !overlayNav()) openNav(true);
}
