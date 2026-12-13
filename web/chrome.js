// The title bar on every screen: the logo block (home), a tab for each open canvas (and the journal or
// settings when open), a + for a new canvas, a few tool buttons, and the window buttons. The window has no
// native title bar in the desktop app; in a plain browser the window buttons simply aren't shown.
// Open tabs are kept in localStorage, so they come back next time.
import { h, icon, ms } from './ui.js';

const KEY = 'benchroom.tabs';
const TAB_ICON = { canvas: 'dashboard', workbench: 'table_rows', page: 'article', settings: 'settings', journal: 'menu_book', model: 'memory' };
const isDoc = key => /^(canvas|workbench|page)\//.test(key || '');
const load = () => { try { const t = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(t) ? t.filter(x => x && x.key && x.hash) : []; } catch { return []; } };

export function mountChrome(host) {
  let tabs = load();
  const save = () => localStorage.setItem(KEY, JSON.stringify(tabs.map(({ key, hash, title }) => ({ key, hash, title }))));

  const navBtn = h('button.ch-tool', { title: 'Sidebar', 'aria-label': 'Toggle sidebar', on: { click: () => host.toggleNav?.() } }, ms('left_panel_open', 20));
  const nav = h('div.ch-pills', navBtn,
    h('button.ch-tool', { title: 'Back', 'aria-label': 'Back', on: { click: () => history.back() } }, ms('chevron_left', 20)),
    h('button.ch-tool', { title: 'Forward', 'aria-label': 'Forward', on: { click: () => history.forward() } }, ms('chevron_right', 20)));
  const strip = h('div.ch-tabs', { role: 'tablist' });
  const plus = h('button.ch-new', { title: 'New thought', 'aria-label': 'New thought', html: icon('plus', 16), on: { click: () => host.focusHome() } });
  const tool = (name, title, run) => h('button.ch-tool', { title, 'aria-label': title, html: icon(name, 18), on: { click: run } });
  // Model state at a glance; opens the Model screen, which shows what LM Studio is doing while it loads.
  const mDot = h('span.dot'), mText = h('span');
  const modelBtn = h('button.ch-tool.ch-model', { on: { click: () => host.navigate('#/model') } }, mDot, mText);
  const paintModel = st => {
    const m = st?.model || {}, s = m.state || 'unknown';
    mDot.className = 'dot ' + ({ loaded: 'ok', offline: 'bad', loading: 'warn', unloaded: 'warn' }[s] || '');
    mText.textContent = { loaded: 'model ready', loading: 'loading…', unloaded: 'no model', offline: 'offline' }[s] || '…';
    modelBtn.title = `Model: ${s}${m.model ? ` (${m.model})` : ''}. Click to see what LM Studio is doing.`;
  };
  paintModel(host.state.status); host.on('status', paintModel);
  const quitGlyph = '<svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><path d="M10 3v7M6.2 5.6a6 6 0 1 0 7.6 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"/></svg>';
  const tools = h('div.ch-tools',
    host.state.serverless ? null : modelBtn,
    host.has('journal') ? tool('journal', 'Today’s journal', () => host.navigate('#/journal')) : null,
    host.openQuick ? tool('chat', 'Quick chat', () => host.toggleQuick()) : null,
    tool('settings', 'Settings (Ctrl+,)', () => host.navigate('#/settings')),
    host.state.serverless ? null : h('button.ch-tool', { title: 'Quit Open Benchroom (Ctrl+Q)', 'aria-label': 'Quit Open Benchroom', html: quitGlyph, on: { click: () => host.quit() } }));

  const win = window.benchroomWindow;
  const winBtn = (cls, title, glyph, run) => h(`button.ch-win.${cls}`, { title, 'aria-label': title, html: glyph, on: { click: run } });
  const G = d => `<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="square"/></svg>`;
  const maxBtn = win ? winBtn('max', 'Maximise', G('M1.5 1.5H8.5V8.5H1.5Z'), () => win.maximize()) : null;
  const winBox = win ? h('div.ch-winbox',
    winBtn('min', 'Minimise', G('M1.5 5H8.5'), () => win.minimize()), maxBtn,
    winBtn('close', 'Close', G('M1.5 1.5L8.5 8.5M8.5 1.5L1.5 8.5'), () => win.close())) : null;
  win?.onMaximized(on => { document.body.classList.toggle('win-max', on); maxBtn.title = on ? 'Restore' : 'Maximise'; });

  const bar = h('header.chrome', nav, strip, plus, h('div.ch-drag'), tools, winBox);
  document.body.classList.add('has-chrome');
  if (win) document.body.classList.add('frameless');
  document.body.prepend(bar);

  // ---------- tabs ----------
  const keyOf = parts => {
    if (['canvas', 'workbench', 'page'].includes(parts[0]) && parts[1]) return `${parts[0]}/${parts[1]}`;
    if (parts[0] === 'settings') return 'settings';
    if (parts[0] === 'journal') return 'journal';
    if (parts[0] === 'model') return 'model';
    return null; // home and others: no tab
  };
  const fallbackTitle = key => ({ settings: 'Settings', journal: 'Journal', model: 'Model' }[key] || 'Untitled');
  let active = null;

  function paint() {
    strip.replaceChildren(...tabs.map(t => {
      const close = h('span.ch-x', { title: 'Close tab', role: 'button', html: icon('x', 11) });
      const el = h(`div.ch-tab${t.key === active ? '.on' : ''}`, { role: 'tab', 'aria-selected': String(t.key === active), title: t.title, tabindex: 0 },
        ms(TAB_ICON[t.key.split('/')[0]] || 'draft', 16), h('span.ch-t', t.title || fallbackTitle(t.key)), close);
      el.addEventListener('click', e => { if (e.target.closest('.ch-x')) closeTab(t.key); else if (t.key !== active) host.navigate(t.hash); });
      el.addEventListener('auxclick', e => { if (e.button === 1) { e.preventDefault(); closeTab(t.key); } });
      el.addEventListener('keydown', e => { if (e.key === 'Enter') host.navigate(t.hash); });
      return el;
    }));
    strip.querySelector('.ch-tab.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function closeTab(key) {
    const i = tabs.findIndex(t => t.key === key);
    if (i < 0) return;
    tabs.splice(i, 1); save();
    if (key === active) { const next = tabs[i] || tabs[i - 1]; host.navigate(next ? next.hash : '#/'); }
    else paint();
  }

  const titleNow = () => document.title.replace(/\s*—\s*Open Benchroom$/, '').trim();
  function routed(parts) {
    active = keyOf(parts);
    if (active) {
      let t = tabs.find(x => x.key === active);
      if (!t) { t = { key: active, hash: location.hash, title: fallbackTitle(active) }; tabs.push(t); }
      t.hash = location.hash;
      if (isDoc(active) && titleNow() && titleNow() !== 'Open Benchroom') t.title = titleNow();
      else if (!isDoc(active)) t.title = fallbackTitle(active);
      save();
    }
    paint();
  }

  // The canvas screen sets document.title (and changes it on rename): follow it.
  new MutationObserver(() => {
    const t = tabs.find(x => x.key === active);
    if (t && isDoc(active) && titleNow() !== 'Open Benchroom' && t.title !== titleNow()) { t.title = titleNow(); save(); paint(); }
  }).observe(document.querySelector('title'), { childList: true, characterData: true, subtree: true });

  host.on('canvas.deleted', p => { const id = p?.canvasId || p?.id; if (id) { tabs = tabs.filter(t => t.key !== `canvas/${id}`); save(); paint(); } });
  host.on('file.deleted', p => { if (p?.kind && p?.id) { const k = `${p.kind}/${encodeURIComponent(p.id)}`; tabs = tabs.filter(t => t.key !== k); save(); paint(); } });
  host.on('routed', routed);
  addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w' && active) { e.preventDefault(); closeTab(active); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Tab' && tabs.length) {
      e.preventDefault();
      const i = tabs.findIndex(t => t.key === active), n = tabs.length;
      const next = tabs[((i < 0 ? -1 : i) + (e.shiftKey ? -1 : 1) + n) % n];
      host.navigate(next.hash);
    }
  });
  paint();
}
