// The shell: one thin bar (wordmark = home, current screen's title, a status stamp, MENU) and the command menu
// (Ctrl+K) that is the app's navigation: Home, new files, Settings and recent files, in the OPTIONS-list style.
// No tabs and no side rail. Window buttons only appear in the desktop app, which has no native title bar.
import { h, toast } from './ui.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import { KINDS, createNew } from './files.js';
import { mountMascot } from './mascot.js';
import { dueCount, dueNow, recentNotices, onNotify, scanAll } from './notify.js';
import { icon } from './ui.js';
import { look, setLook } from './look.js';
import { todaysNote } from './daily.js';
import { isPhone } from './device.js';

const SUFFIX = /\s*—\s*Open Benchroom$/;

export function mountChrome(host) {
  const titleEl = h('span.bar-title', 'Home');
  const dot = h('span.dot'), stampText = h('span', '…');
  const stamp = h('button.stamp.dim', { title: 'AI status', on: { click: () => host.navigate(host.state.serverless ? '#/settings' : '#/model') } }, dot, stampText);
  // The logo is the menu button: it opens the command menu (Home, new files, Settings, recent files).
  const wordmark = h('button.bar-mark', { title: 'Home', 'aria-label': 'Home', on: { click: () => host.navigate('#/') } },
    h('img', { src: '/logo.svg', alt: '', height: 24 }));

  const win = window.benchroomWindow;
  const G = d => `<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="square"/></svg>`;
  const winBtn = (cls, title, glyph, run) => h(`button.ch-win.${cls}`, { title, 'aria-label': title, html: glyph, on: { click: run } });
  const maxBtn = win ? winBtn('max', 'Maximise', G('M1.5 1.5H8.5V8.5H1.5Z'), () => win.maximize()) : null;
  const winBox = win ? h('div.ch-winbox', winBtn('min', 'Minimise', G('M1.5 5H8.5'), () => win.minimize()), maxBtn,
    winBtn('close', 'Close', G('M1.5 1.5L8.5 8.5M8.5 1.5L1.5 8.5'), () => win.close())) : null;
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

  const gear = h('button.bell.gear', { type: 'button', title: 'Settings (Ctrl+,)', 'aria-label': 'Settings', html: icon('settings', 20), on: { click: () => host.navigate('#/settings') } });
  const tabsEl = h('nav.bar-tabs', { 'aria-label': 'Open files' });
  const newTabBtn = h('button.tab-new', { type: 'button', title: 'New or open a file (Ctrl+K)', 'aria-label': 'New or open a file', html: icon('plus', 16), on: { click: () => openCmd() } });
  const bar = h('header.chrome', wordmark, tabsEl, newTabBtn, h('div.ch-drag'), gear, bell, stamp, winBox);
  document.body.classList.add('has-chrome');
  if (win) document.body.classList.add('frameless');
  document.body.prepend(bar);

  // ---------- tabs: every file you open stays in a row under the bar, so you can jump between them ----------
  const TABS_KEY = 'benchroom.tabs', MAX_TABS = 12, TAG = { page: 'Doc', workbench: 'Bench', canvas: 'Canvas' }, KIND_ICON = { page: 'file', workbench: 'list', canvas: 'canvas' };
  let tabs = [];
  try { tabs = (JSON.parse(localStorage.getItem(TABS_KEY)) || []).filter(t => t && TAG[t.k] && t.id); } catch { tabs = []; }

  const hereOf = () => { const m = location.hash.match(/^#\/(page|workbench|canvas)\/([^/?#]+)/); return m ? { k: m[1], id: decodeURIComponent(m[2]) } : null; };
  const saveTabs = () => localStorage.setItem(TABS_KEY, JSON.stringify(tabs));
  const goTab = t => host.navigate(`#/${t.k}/${encodeURIComponent(t.id)}`);
  function closeTab(t) {
    const i = tabs.indexOf(t), here = hereOf(), wasHere = here && here.k === t.k && here.id === t.id;
    if (i < 0) return;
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
  // Ctrl+1..8 or Alt+1..8: that file tab, Ctrl+9 / Alt+9: the last one. Ctrl+W: close this tab. Ctrl+T: new or open.
  // (A web browser keeps Ctrl+Tab, Ctrl+W and Ctrl+T for itself; Alt+1..9 and Ctrl+Alt+arrows work there. The desktop app takes them all.)
  function stops() { return [{ home: true }, ...tabs.filter(t => !(isPhone() && t.k === 'canvas'))]; }
  function stopIndex() { const here = hereOf(); if (!here) return 0; const i = stops().findIndex(s => s.k === here.k && s.id === here.id); return i < 0 ? 0 : i; }
  function goStop(i) { const list = stops(), s = list[(i + list.length) % list.length]; s.home ? host.navigate('#/') : goTab(s); }
  function closeCurrent() {
    const here = hereOf(), t = here && tabs.find(x => x.k === here.k && x.id === here.id);
    if (t) closeTab(t); else window.benchroomWindow?.close?.(); // nothing to close: Ctrl+W on Home closes the window, as it does everywhere else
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
    else if (mod && !e.altKey && !e.shiftKey && k.toLowerCase() === 't') { e.preventDefault(); openCmd(); }
  });
  addEventListener('benchroom-close-tab', closeCurrent); // sent by the desktop app, which would otherwise close the window on Ctrl+W
  host.on('routed', syncTabs);
  host.on('file.deleted', p => { const t = tabs.find(x => x.id === p?.id); if (t) closeTab(t); });
  paintTabs();

  // ---------- status stamp ----------
  const paintStamp = st => {
    let text, cls;
    if (host.state.serverless) { const on = !!host.state.relay; text = on ? 'AI on' : 'AI off'; cls = on ? 'solid' : 'dim'; }
    else {
      const s = st?.model?.state || 'unknown';
      text = { loaded: 'Model ready', loading: 'Loading', unloaded: 'No model', offline: 'Offline' }[s] || '…';
      cls = { loaded: 'solid', offline: 'hot' }[s] || 'dim';
    }
    stamp.className = `stamp ${cls}`; stampText.textContent = text;
  };
  paintStamp(host.state.status); host.on('status', paintStamp); host.on('relay', () => paintStamp(host.state.status));

  // ---------- title follows the screen ----------
  const titleNow = () => document.title.replace(SUFFIX, '').trim();
  const paintTitle = () => { const t = titleNow(); titleEl.textContent = !t || t === 'Open Benchroom' ? 'Home' : t; syncTabTitle(); };
  host.on('routed', parts => { paintTitle(); if (!parts.length) titleEl.textContent = 'Home'; });
  new MutationObserver(paintTitle).observe(document.querySelector('title'), { childList: true, characterData: true, subtree: true });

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
      isPhone() ? null : { tag: 'New', label: 'New canvas', run: () => make('canvas') },
      { tag: 'New', label: 'New document', run: () => make('page') },
      { tag: 'New', label: 'New workbench', run: () => make('workbench') },
      { tag: 'Go', label: 'Today’s note', run: async () => { try { const f = await todaysNote(); host.navigate(`#/page/${encodeURIComponent(f.id)}`); } catch (e) { toast(`Couldn’t open it: ${e.message}`); } } },
      host.has('journal') ? { tag: 'Go', label: 'Journal', run: go('#/journal') } : null,
      host.openQuick ? { tag: 'Go', label: 'Quick chat', run: () => host.toggleQuick() } : null,
      host.state.serverless ? null : { tag: 'Go', label: 'Model', run: go('#/model') },
      { tag: 'Go', label: 'Settings', run: go('#/settings') },
      { tag: 'Go', label: 'Styleguide', run: go('#/styleguide') },
    ].filter(Boolean);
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
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCmd(); }
    else if (e.key === 'Escape' && cmd) closeCmd();
  });
  host.on('routed', closeCmd);
}
