// The shell: one thin bar (wordmark = home, current screen's title, a status stamp, MENU) and the command menu
// The logo opens the blue left panel: Home, new files, open files, recent files, Settings. Window buttons only appear in the desktop app, which has no native title bar.
import { h, toast } from './ui.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import { KINDS, createNew } from './files.js';
import { mountMascot } from './mascot.js';
import { dueCount, dueNow, recentNotices, onNotify, scanAll } from './notify.js';
import { icon } from './ui.js';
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
  // The logo is the menu button: it opens the blue left panel (Home, new files, open and recent files, Settings).
  const wordmark = h('button.bar-mark', { type: 'button', title: 'Menu', 'aria-label': 'Menu', 'aria-expanded': 'false', on: { click: () => openNav() } },
    h('span.bar-logo', { html: logoSvg({ height: 24 }) }));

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

  // Blu and Yolk (the banter module) live where the settings button was; Settings is still in the logo menu and the command palette.
  // Without the module the button falls back to Settings.
  const BN_ICON = '<svg viewBox="0 0 24 20" width="24" height="20" aria-hidden="true"><path d="M7 2c2-1.4 4-.2 4.6 2 .7 3 1.4 6.4 1 9-.1 1-.3 1.7-.4 2H2c-.2-1.5.2-4 .5-6.2C3 6.2 4.6 3.4 7 2Z" fill="currentColor"/><path d="M13.5 10.2c.7-2.6 3.5-3.8 5.5-2.5 1.9 1.3 2.5 4.2 3 6.6l.2 2.2h-9c-.4-1.8-.1-4.2.3-6.3Z" fill="currentColor" opacity=".55"/></svg>';
  const gear = h('button.bell.gear.bn-btn', { type: 'button', title: 'Blu and Yolk', 'aria-label': 'Blu and Yolk', 'aria-pressed': 'false', html: BN_ICON,
    on: { click: () => (host.has('banter') ? host.emit('banter.toggle') : host.navigate('#/settings')) } });
  host.on('banter.state', open => { gear.setAttribute('aria-pressed', String(!!open)); gear.classList.toggle('on', !!open); });
  const tabsEl = h('nav.bar-tabs', { 'aria-label': 'Open files' });
  const newTabBtn = h('button.tab-new', { type: 'button', title: 'New or open a file', 'aria-label': 'New or open a file', html: icon('plus', 16), on: { click: () => openCmd() } });
  const bar = h('header.chrome', wordmark, tabsEl, newTabBtn, h('div.ch-drag'), gear, bell, stamp, winBox);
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

  // ---------- left panel: opened by the logo ----------
  let nav = null, navScrim = null;
  function closeNav() {
    if (!nav) return;
    const n = nav, sc = navScrim; nav = navScrim = null;
    wordmark.setAttribute('aria-expanded', 'false'); document.body.classList.remove('nv-open');
    n.classList.remove('open'); sc.classList.remove('open');
    setTimeout(() => { n.remove(); sc.remove(); }, 220);
  }
  function openNav() {
    if (nav) return closeNav();
    closeCmd();
    const here = hereOf(), route = location.hash.replace(/^#\/?/, '').split('/')[0];
    const go = (fn) => () => { closeNav(); fn(); };
    const item = (iconName, label, run, { on = false, meta = '', cls = '' } = {}) => h('button.nv-item' + (on ? '.on' : '') + cls, { type: 'button', on: { click: go(run) } },
      h('span.nv-ic', { html: iconName ? icon(iconName, 16) : '' }), h('span.grow', label), meta ? h('span.nv-meta', meta) : null);
    const base = baseItems(), pick = l => base.find(i => i.label === l);
    const nav1 = [['home', 'Home', '', !here && !route], ['journal', 'Daily notes'], ['chat', 'Quick chat'], ['model', 'Model'], ['settings', 'Settings']]
      .map(([ic, label, , isOn]) => { const it = pick(label); return it ? item(KNOWN_ICON[ic] || null, label, it.run, { on: !!isOn || (label === 'Settings' && route === 'settings') || (label === 'Model' && route === 'model') }) : null; }).filter(Boolean);
    const news = base.filter(i => i.tag === 'New').map(i => item('plus', i.label, i.run, { cls: '.new' }));
    const favBox = h('div.nv-list', h('div.nv-empty', 'Loading…'));
    const fileBox = h('div.nv-list', h('div.nv-empty', 'Loading…'));
    const TYPES = [['workbench', 'Tasks', 'list'], ['canvas', 'Boards', 'canvas'], ['page', 'Pages', 'file']].filter(t => !(isPhone() && t[0] === 'canvas'));
    let typeIx = Math.max(0, TYPES.findIndex(t => t[0] === localStorage.getItem('benchroom.navType'))), allFiles = [];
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
      const ok = allFiles.filter(f => drive.kindOf(f.name) && !(isPhone() && drive.kindOf(f.name) === 'canvas'));
      const [kind, label, ic] = TYPES[typeIx], mine = ok.filter(f => drive.kindOf(f.name) === kind), favs = ok.filter(drive.isFavourite);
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
    nav = h('aside.nv', { 'aria-label': 'Menu' },
      h('div.nv-head', h('span.bar-logo', { html: logoSvg({ height: 22 }) }), h('span.grow'), h('button.nv-x', { type: 'button', title: 'Close', 'aria-label': 'Close menu', html: icon('x', 16), on: { click: closeNav } })),
      h('div.nv-body', h('div.nv-sec', 'Go to'), ...nav1, h('div.nv-sec', 'New'), ...news, h('div.nv-sec', 'Favourites'), favBox, h('div.nv-sec', 'Files'), typeBar, fileBox),
      h('div.nv-foot', isPhone() ? null : dot, isPhone() ? null : stateText, soundBtn()));
    navScrim = h('div.nv-scrim', { on: { pointerdown: closeNav } });
    document.body.append(navScrim, nav); document.body.classList.add('nv-open'); wordmark.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => { nav?.classList.add('open'); navScrim?.classList.add('open'); });
    nav.querySelector('.nv-item')?.focus();
    drive.listFiles().then(fs => { if (!nav) return; allFiles = fs; paintFiles(); })
      .catch(() => { if (nav) { favBox.replaceChildren(); fileBox.replaceChildren(h('div.nv-empty', 'Couldn’t load your files.')); } });
  }
  const KNOWN_ICON = { home: 'home', file: 'file', journal: 'journal', chat: 'chat', model: 'sparkles', settings: 'settings' };
  host.on('routed', closeNav);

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
    else if (e.key === 'Escape' && nav) closeNav();
  });
  host.on('routed', closeCmd);
}
