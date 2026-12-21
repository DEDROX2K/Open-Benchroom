// The shell: one thin bar (wordmark = home, current screen's title, a status stamp, MENU) and the command menu
// The logo opens the blue left panel: Home, new files, open files, recent files, Settings. Window buttons only appear in the desktop app, which has no native title bar.
import { h, toast } from './ui.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import { KINDS, createNew } from './files.js';
import { mountMascot } from './mascot.js';
import { dueCount, dueNow, recentNotices, onNotify, scanAll } from './notify.js';
import { icon } from './ui.js';
import { installMode, onInstallChange, promptInstall } from './install.js';
import { look, setLook } from './look.js';
import { isPhone } from './device.js';
import { logoSvg } from './logo-anim.js';
import { soundOn, setSound, onSoundChange } from './sound.js';

const SUFFIX = /\s*—\s*Open Benchroom$/;

// The model's name and a small still icon for its state: a check = loaded and running, a hollow circle = not loaded,
// a half circle = loading, a cross = LM Studio is off. (No motion in the icon.)
const GLYPH = {
  loaded: '<circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M4.6 8.2l2.3 2.3 4.5-4.9" fill="none" stroke="var(--bg, #fff)" stroke-width="1.8" stroke-linecap="square"/>',
  loading: '<circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 1.8a6.2 6.2 0 0 1 0 12.4z" fill="currentColor"/>',
  unloaded: '<circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  offline: '<circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M5.2 5.2l5.6 5.6M10.8 5.2l-5.6 5.6" stroke="currentColor" stroke-width="1.6"/>',
};
export const modelGlyph = state => `<svg class="mglyph" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">${GLYPH[state] || GLYPH.unloaded}</svg>`;
/** { name, state, text, title } for the model the app is talking to (LM Studio). */
export function modelInfo(status) {
  const m = status?.model || {}, state = m.state || 'unknown';
  const name = m.model ? String(m.model).split('/').pop() : '';
  const text = state === 'offline' ? 'LM Studio offline' : state === 'loaded' ? (name || 'Model ready') : name ? `${name} · ${state === 'loading' ? 'loading' : 'not loaded'}` : state === 'loading' ? 'Loading model' : state === 'unknown' ? 'Checking…' : 'No model loaded';
  const title = { loaded: 'The model is loaded and running', loading: 'The model is loading', unloaded: 'The model is not loaded', offline: 'LM Studio is not running' }[state] || 'Checking the model';
  return { name, state, text, title: (m.model ? m.model + ': ' : '') + title };
}

export function mountChrome(host) {
  const titleEl = h('span.bar-title', 'Home');
  const dot = h('span.dot'), stampText = h('span.stamp-name', '…');
  const stamp = h('button.stamp.dim', { title: 'AI status', on: { click: () => host.navigate(host.state.serverless ? '#/settings' : '#/model') } }, dot, stampText);
  // Top left, like Confluence and Jira: a button for the left panel, then the logo, which goes straight home.
  const navBtn = h('button.nav-toggle', { type: 'button', 'aria-label': 'Expand sidebar', 'aria-expanded': 'false', 'aria-controls': 'nv', on: { click: () => toggleNav() } },
    h('span.nav-ic', { html: icon('panel-open', 20) }));
  const wordmark = h('button.bar-mark', { type: 'button', title: 'Home', 'aria-label': 'Home', on: { click: () => host.navigate('#/') } },
    h('span.bar-logo', { html: logoSvg({ height: 24 }) }));

  const win = window.benchroomWindow;
  const G = name => icon(name, 14);                       // the window buttons use the same icon pack as everything else
  const winBtn = (cls, title, glyph, run) => h(`button.ch-win.${cls}`, { title, 'aria-label': title, html: glyph, on: { click: run } });
  const maxBtn = win ? winBtn('max', 'Maximise', G('fit'), () => win.maximize()) : null;
  const winBox = win ? h('div.ch-winbox', winBtn('min', 'Minimise', G('minus'), () => win.minimize()), maxBtn,
    winBtn('close', 'Close', G('x'), () => win.close())) : null;
  win?.onMaximized(on => { document.body.classList.toggle('win-max', on); maxBtn.title = on ? 'Restore' : 'Maximise'; });

  // ---------- notifications: the bell shows how many tasks are overdue or due today; its panel lists them ----------
  const badge = h('span.bell-n');
  const bell = h('button.bell', { title: 'Notifications', 'aria-label': 'Notifications', 'aria-haspopup': 'dialog', html: icon('bell', 20) });
  bell.append(badge);
  const paintBell = () => { const n = dueCount(); badge.textContent = n > 9 ? '9+' : String(n); badge.hidden = !n; bell.classList.toggle('has', !!n); };
  paintBell(); onNotify(paintBell);
  let panel = null;
  const closePanel = () => { panel?.remove(); panel = null; };
  function openPanel() {
    if (panel) return closePanel();
    const paint = () => {
      const d = dueNow(), row = (i, cls) => h('button.nrow' + cls, { on: { click: () => { closePanel(); host.navigate(`#/workbench/${encodeURIComponent(i.wb)}`); } } }, h('span.tag', i.date.slice(5)), h('span.grow', i.name || 'Untitled'), h('span.meta', i.wbTitle));
      const sect = (title, list) => list.length ? [h('div.nhead', title), ...list] : [];
      const recent = recentNotices().map(r => h('button.nrow', { on: { click: () => { closePanel(); if (r.href) host.navigate(r.href); } } }, h('span.tag', new Date(r.at).toTimeString().slice(0, 5)), h('span.grow', r.text)));
      const body = [...sect('Overdue', d.overdue.map(i => row(i, '.late'))), ...sect('Due today', d.today.map(i => row(i, ''))), ...sect('This session', recent)];
      panel.querySelector('.nbody').replaceChildren(...(body.length ? body : [h('div.nempty', 'Nothing needs you right now.')]));
    };
    panel = h('div.notif.win', h('span.win-tab', 'Notifications'), h('div.nbody'),
      h('div.nfoot', h('button.btn.sm', { on: { click: async e => { e.currentTarget.disabled = true; try { await scanAll(true); } catch { /* offline */ } paint(); e.currentTarget.disabled = false; } } }, 'Check again'),
        h('button.btn.sm', { on: { click: () => { closePanel(); host.navigate('#/settings'); } } }, 'Reminder settings')));
    document.body.append(panel); paint();
    setTimeout(() => addEventListener('pointerdown', function away(e) { if (!panel || panel.contains(e.target) || bell.contains(e.target)) { if (panel) addEventListener('pointerdown', away, { once: true }); return; } closePanel(); }, { once: true }), 0);
  }
  bell.addEventListener('click', openPanel);
  host.on('routed', closePanel); // the panel doesn't follow you to the next screen

  const tabsEl = h('nav.bar-tabs', { 'aria-label': 'Open files' });
  const newTabBtn = h('button.tab-new', { type: 'button', title: 'New or open a file', 'aria-label': 'New or open a file', html: icon('plus', 16), on: { click: () => openCmd() } });
  const bar = h('header.chrome', h('div.bar-brand', navBtn, wordmark), tabsEl, newTabBtn, h('div.ch-drag'), bell, stamp, winBox);
  document.body.classList.add('has-chrome');
  if (win) document.body.classList.add('frameless');
  document.body.prepend(bar);

  // ---------- tabs: every file you open stays in a row under the bar, so you can jump between them ----------
  const TABS_KEY = 'benchroom.tabs', MAX_TABS = 12, TAG = { page: 'Page', workbench: 'Tasks', canvas: 'Board' }, KIND_ICON = { page: 'file', workbench: 'list', canvas: 'canvas' };
  let tabs = [];
  try { tabs = (JSON.parse(localStorage.getItem(TABS_KEY)) || []).filter(t => t && TAG[t.k] && t.id); } catch { tabs = []; }

  const hereOf = () => { const m = location.hash.match(/^#\/(page|workbench|canvas)\/([^/?#]+)/); return m ? { k: m[1], id: decodeURIComponent(m[2]) } : null; };
  const saveTabs = () => localStorage.setItem(TABS_KEY, JSON.stringify(tabs));
  const goTab = t => host.navigate(`#/${t.k}/${encodeURIComponent(t.id)}`);
  const closed = [];                       // tabs you closed, newest last: Ctrl+Shift+T brings the last one back
  function closeTab(t) {
    const i = tabs.indexOf(t), here = hereOf(), wasHere = here && here.k === t.k && here.id === t.id;
    if (i < 0) return;
    closed.push({ k: t.k, id: t.id, t: t.t }); if (closed.length > 12) closed.shift();
    tabs.splice(i, 1); saveTabs(); paintTabs();
    host.dropView?.(t.k, t.id); // the file's screen, kept alive in the background, goes with its tab
    if (wasHere) { const next = tabs[i] || tabs[i - 1]; next ? goTab(next) : host.navigate('#/'); }
  }
  function paintTabs() {
    const here = hereOf(), phone = isPhone(), route = location.hash.replace(/^#\/?/, '').split('/')[0];
    // a screen that isn't a file (Settings, Model...) shows as a tab that goes away when you leave it
    const temp = !here && route ? [h('div.tab.on.temp', { 'aria-current': 'page' }, h('span.tt', route[0].toUpperCase() + route.slice(1)))] : [];
    tabsEl.replaceChildren(
      ...tabs.filter(t => !(phone && t.k === 'canvas')).map(t => {
        const on = !!here && here.k === t.k && here.id === t.id;
        return h('div.tab' + (on ? '.on' : ''), { title: t.t || 'Untitled', 'aria-current': on ? 'page' : null,
          on: { click: e => { if (!e.target.closest('.tx')) goTab(t); }, auxclick: e => { if (e.button === 1) { e.preventDefault(); closeTab(t); } } } },
          h('span.tk', { title: TAG[t.k], html: icon(KIND_ICON[t.k], 14) }), h('span.tt', t.t || 'Untitled'),
          h('button.tx', { type: 'button', title: 'Close tab', 'aria-label': `Close ${t.t || 'tab'}`, html: icon('x', 12), on: { click: () => closeTab(t) } }));
      }), ...temp);
    tabsEl.querySelector('.tab.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function syncTabs() {
    const here = hereOf();
    if (here && !(isPhone() && here.k === 'canvas') && !tabs.some(x => x.k === here.k && x.id === here.id)) {
      const t = { ...here, t: '' }; tabs.push(t);
      while (tabs.length > MAX_TABS) tabs.splice(tabs.findIndex(x => x !== t), 1); // the oldest goes first
      saveTabs();
    }
    paintTabs();
  }
  function syncTabTitle() {
    const here = hereOf(), t = here && tabs.find(x => x.k === here.k && x.id === here.id), name = document.title.replace(SUFFIX, '').trim();
    if (t && name && name !== 'Open Benchroom' && t.t !== name) { t.t = name; saveTabs(); paintTabs(); }
  }
  // ---------- keyboard: move between tabs like a browser ----------
  // Ctrl+Tab / Ctrl+Shift+Tab or Ctrl+PageDown / PageUp: next / previous (Home counts as the first stop).
  // Ctrl+1..8 or Alt+1..8: that file tab, Ctrl+9 / Alt+9: the last one. Ctrl+W: close this tab. Ctrl+Shift+T: bring back the last closed tab.
  // (A web browser keeps Ctrl+Tab, Ctrl+W and Ctrl+Shift+T for itself; Alt+1..9 and Ctrl+Alt+arrows work there. The desktop app takes them all.)
  function stops() { return [{ home: true }, ...tabs.filter(t => !(isPhone() && t.k === 'canvas'))]; }
  function stopIndex() { const here = hereOf(); if (!here) return 0; const i = stops().findIndex(s => s.k === here.k && s.id === here.id); return i < 0 ? 0 : i; }
  function goStop(i) { const list = stops(), s = list[(i + list.length) % list.length]; s.home ? host.navigate('#/') : goTab(s); }
  function reopenTab() {
    const t = closed.pop(); if (!t) return;
    if (!tabs.some(x => x.k === t.k && x.id === t.id)) { tabs.push({ ...t }); saveTabs(); }
    goTab(t);
  }
  function closeCurrent() {
    const here = hereOf(), t = here && tabs.find(x => x.k === here.k && x.id === here.id);
    if (t) closeTab(t); // on Home or Settings there is no tab to close, and Ctrl+W never closes the app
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
  host.on('file.deleted', p => { const t = tabs.find(x => x.id === p?.id); if (t) closeTab(t); });
  paintTabs();

  // ---------- status stamp ----------
  const paintStamp = st => {
    let text, cls;
    if (host.state.serverless) { const on = !!host.state.relay; text = on ? 'AI on' : 'AI off'; cls = on ? 'solid' : 'dim'; dot.className = 'dot'; dot.innerHTML = ''; stamp.title = on ? 'The AI relay is connected' : 'The AI relay is not connected'; }
    else {
      const mi = modelInfo(st);
      text = mi.text; cls = { loaded: 'solid', offline: 'hot' }[mi.state] || 'dim';
      dot.className = 'mg'; dot.innerHTML = modelGlyph(mi.state); stamp.title = mi.title;
    }
    stamp.className = `stamp ${cls}`; stampText.textContent = text;
  };
  paintStamp(host.state.status); host.on('status', paintStamp); host.on('relay', () => paintStamp(host.state.status));

  // ---------- title follows the screen ----------
  const titleNow = () => document.title.replace(SUFFIX, '').trim();
  const paintTitle = () => { const t = titleNow(); titleEl.textContent = !t || t === 'Open Benchroom' ? 'Home' : t; syncTabTitle(); };
  host.on('routed', parts => { paintTitle(); if (!parts.length) titleEl.textContent = 'Home'; });
  new MutationObserver(paintTitle).observe(document.querySelector('title'), { childList: true, characterData: true, subtree: true });

  // ---------- left panel: opened by the button at the top left ----------
  // On a wide screen the button docks the panel and the page moves over to make room; it stays that way next time.
  // On a phone the panel slides over the page instead, with a scrim, and closes when you pick something.
  const NAV_PIN = 'benchroom.navPinned';
  let nav = null, navScrim = null, navDocked = false, navPeek = false, navFiles = null, navFetched = 0, typeIx = -1;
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
    const item = (iconName, label, run, { on = false, meta = '', cls = '' } = {}) => h('button.nv-item' + (on ? '.on' : '') + cls, { type: 'button', on: { click: go(run) } },
      h('span.nv-ic', { html: iconName ? icon(iconName, 16) : '' }), h('span.grow', label), meta ? h('span.nv-meta', meta) : null);
    const base = baseItems(), pick = l => base.find(i => i.label === l);
    const nav1 = [['home', 'Home', '', !here && !route], ['journal', 'Daily notes'], ['chat', 'Quick chat'], ['model', 'Model'], ['settings', 'Settings']]
      .map(([ic, label, , isOn]) => { const it = pick(label); return it ? item(KNOWN_ICON[ic] || null, label, it.run, { on: !!isOn || (label === 'Settings' && route === 'settings') || (label === 'Model' && route === 'model') }) : null; }).filter(Boolean);
    const news = base.filter(i => i.tag === 'New').map(i => item('plus', i.label, i.run, { cls: '.new' }));
    const favBox = h('div.nv-list', h('div.nv-empty', 'Loading…'));
    const fileBox = h('div.nv-list', h('div.nv-empty', 'Loading…'));
    const TYPES = [['workbench', 'Tasks', 'list'], ['canvas', 'Boards', 'canvas'], ['page', 'Pages', 'file']].filter(t => !(isPhone() && t[0] === 'canvas'));
    if (typeIx < 0) typeIx = Math.max(0, TYPES.findIndex(t => t[0] === localStorage.getItem('benchroom.navType')));
    typeIx = Math.min(typeIx, TYPES.length - 1);
    const typeBar = h('div.nv-types', { role: 'group', 'aria-label': 'Kind of file' });
    const fileRow = f => {
      const kind = drive.kindOf(f.name), fav = drive.isFavourite(f), here2 = !!here && here.id === f.id;
      const star = h('span.nv-star' + (fav ? '.on' : ''), { role: 'button', tabindex: 0, title: fav ? 'Remove from favourites' : 'Add to favourites', 'aria-label': fav ? 'Remove from favourites' : 'Add to favourites', html: icon('star', 16),
        on: { click: async e => { e.stopPropagation(); e.preventDefault(); f.appProperties = { ...(f.appProperties || {}) }; if (fav) delete f.appProperties.fav; else f.appProperties.fav = '1'; paintFiles(); try { await drive.setFavourite(f.id, !fav); } catch { toast('Couldn’t save the favourite'); } },
          keydown: e => { if (e.key === 'Enter' || e.key === ' ') e.target.click(); } } });
      const row = item(KIND_ICON[kind], drive.titleOf(f.name), () => host.navigate(`#/${kind}/${encodeURIComponent(f.id)}`), { on: here2 });
      row.classList.add('has-star'); row.append(star); return row;
    };
    function paintFiles() {
      if (!navFiles) return;
      const ok = navFiles.filter(f => drive.kindOf(f.name) && !(isPhone() && drive.kindOf(f.name) === 'canvas'));
      const [kind, label] = TYPES[typeIx], mine = ok.filter(f => drive.kindOf(f.name) === kind), favs = ok.filter(drive.isFavourite);
      typeBar.replaceChildren(...TYPES.map(([k, lab, ic], i) => {
        const n = ok.filter(f => drive.kindOf(f.name) === k).length, on = i === typeIx;
        return h('button.nv-type' + (on ? '.on' : ''), { type: 'button', title: lab, 'aria-label': lab, 'aria-pressed': String(on), on: { click: () => { typeIx = i; localStorage.setItem('benchroom.navType', k); paintFiles(); } } },
          h('span.nv-ic', { html: icon(ic, 16) }), on ? h('span.grow', `${n} ${n === 1 ? lab.slice(0, -1) : lab}`) : null);
      }));
      fileBox.replaceChildren(...(mine.length ? mine.map(fileRow) : [h('div.nv-empty', `No ${label.toLowerCase()} yet.`)]));
      favBox.replaceChildren(...(favs.length ? favs.map(fileRow) : [h('div.nv-empty', 'Hover a file and press the star to keep it here.')]));
    }
    const dot = h('span.mg'), stateText = h('span.grow.nv-model');
    if (host.state.serverless) { const on = !!host.state.relay; dot.className = 'dot' + (on ? ' ok' : ''); stateText.textContent = on ? 'AI on' : 'AI off'; }
    else { const mi = modelInfo(host.state.status); dot.innerHTML = modelGlyph(mi.state); dot.title = mi.title; stateText.textContent = mi.text; stateText.title = mi.title; }
    nav.replaceChildren(...[
      navDocked || navPeek ? null : h('div.nv-head', h('span.bar-logo', { html: logoSvg({ height: 22 }) }), h('span.grow'), h('button.nv-x', { type: 'button', title: 'Close', 'aria-label': 'Close menu', html: icon('x', 16), on: { click: () => closeNav() } })),
      h('div.nv-body', h('div.nv-sec', 'Go to'), ...nav1, h('div.nv-sec', 'New'), ...news, h('div.nv-sec', 'Favourites'), favBox, h('div.nv-sec', 'Files'), typeBar, fileBox),
      installBtn(),
      h('div.nv-foot', isPhone() ? null : dot, isPhone() ? null : stateText, soundBtn())].filter(Boolean));
    nav.querySelector('.nv-body').scrollTop = keep;
    paintFiles();                                      // what we already know, at once; the list is refreshed below
    if (Date.now() - navFetched < 4000 && navFiles) return;
    navFetched = Date.now();
    drive.listFiles().then(fs => { navFiles = fs; if (nav) paintFiles(); })
      .catch(() => { if (nav && !navFiles) { favBox.replaceChildren(); fileBox.replaceChildren(h('div.nv-empty', 'Couldn’t load your files.')); } });
  }
  const KNOWN_ICON = { home: 'home', file: 'file', journal: 'journal', chat: 'chat', model: 'sparkles', settings: 'settings' };
  // A docked panel stays as you move between screens (and refreshes what is open); a panel over the page closes.
  host.on('routed', () => { if (!nav) return; if (navDocked) fillNav(); else closeNav(); });
  narrow.addEventListener('change', () => { if (nav && navDocked && overlayNav()) closeNav(true); });

  // ---------- command menu ----------
  let cmd = null;
  const closeCmd = () => { cmd?.remove(); cmd = null; };
  async function make(kind) {
    try {
      if (kind === 'canvas') { await host.newCanvas({ mode: 'free' }); return; }
      const f = await createNew(kind);
      host.navigate(`#/${kind}/${encodeURIComponent(f.id)}`);
    } catch (e) { if (!(e instanceof auth.AuthError)) toast(`Couldn’t create it: ${e.message}`); }
  }
  function baseItems() {
    const go = hash => () => host.navigate(hash);
    return [
      { tag: 'Go', label: 'Home', run: go('#/') },
      isPhone() ? null : { tag: 'New', label: 'New board', run: () => make('canvas') },
      { tag: 'New', label: 'New page', run: () => make('page') },
      { tag: 'New', label: 'New tasks', run: () => make('workbench') },
      host.has('journal') ? { tag: 'Go', label: 'Daily notes', run: go('#/journal') } : null,
      host.openQuick ? { tag: 'Go', label: 'Quick chat', run: () => host.toggleQuick() } : null,
      host.state.serverless ? null : { tag: 'Go', label: 'Model', run: go('#/model') },
      { tag: 'Go', label: 'Settings', run: go('#/settings') },
      { tag: 'Go', label: 'Styleguide', run: go('#/styleguide') },
    ].filter(Boolean);
  }
  // The switch for sound effects, at the bottom of the left panel.
  function soundBtn() {
    const b = h('button.nv-snd', { type: 'button', on: { click: () => setSound(!soundOn()) } });
    const paint = () => { b.textContent = soundOn() ? 'Sound on' : 'Sound off'; b.setAttribute('aria-pressed', String(soundOn())); b.title = soundOn() ? 'Turn sound effects off' : 'Turn sound effects on'; };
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
        h('span.tag', it.tag), h('span.grow', it.label), it.meta ? h('span.meta', it.meta) : null)) : [h('li', 'Nothing matches')]));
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
      h('div.win.cmd-win.in', h('span.win-tab', 'Options'), h('div.win-title', 'Go to…'), h('div.cmd-find', input), list));
    document.body.append(cmd); paint(); input.focus();
    setTimeout(() => cmd?.querySelector('.cmd-win')?.classList.remove('in'), 700); // the intro plays once, not on every repaint of the list
    drive.listFiles().then(fs => {
      if (!cmd) return;
      recent = fs.filter(f => drive.kindOf(f.name) && !(isPhone() && drive.kindOf(f.name) === 'canvas')).sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || '')).slice(0, 8).map(f => {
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
