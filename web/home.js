// Home (the launcher). Two columns under the title bar (which has the logo, tabs and tool buttons):
//   sidebar  search, Canvases | Journal switch, and a tree (canvases grouped by mode; journal days by month)
//   main     model status, then the sections in spec order: quick chat, Continue (canvas tiles), Today,
//            New canvas, Starters, Voices, Recent (a table). Sections whose module is off simply don't appear.
import { api, h, icon, ago } from './ui.js';

// Order slots from the spec; modules register sections with these numbers.
export const HOME_ORDER = { search: 10, quickChat: 20, continue: 30, today: 40, newCanvas: 50, starters: 60, voices: 70, recent: 80 };
const SIDEBAR_KEY = 'benchroom.homeSidebar';
const TAB_KEY = 'benchroom.homeTab';

export async function renderHome(root, host) {
  const canvases = await api('/api/canvases').catch(() => []);
  const real = canvases.filter(c => !c.broken);
  const offs = [];

  // ---------- sidebar ----------
  const screen = h('div.screen.home');
  const setSidebar = on => { screen.classList.toggle('sb-off', !on); localStorage.setItem(SIDEBAR_KEY, on ? '1' : '0'); };
  const search = h('input', { type: 'search', placeholder: 'Search…', 'aria-label': 'Search canvases' });
  const tree = h('div.tree');
  const tabs = host.has('journal') ? ['Canvases', 'Journal'] : ['Canvases'];
  let tab = tabs.includes(localStorage.getItem(TAB_KEY)) ? localStorage.getItem(TAB_KEY) : 'Canvases';
  const seg = h('div.seg', tabs.map(t => h('button', { 'aria-pressed': String(t === tab), on: { click: () => { tab = t; localStorage.setItem(TAB_KEY, t); seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.textContent === t))); paintTree(); } } }, t)));
  if (tabs.length < 2) seg.hidden = true;

  let days = null;
  async function paintTree() {
    const q = search.value.trim().toLowerCase();
    tree.replaceChildren();
    if (tab === 'Journal') {
      days ??= await api('/api/m/journal/days').catch(() => []);
      const list = [...days].sort().reverse().filter(d => !q || d.includes(q) || longDay(d).toLowerCase().includes(q));
      if (!list.length) return tree.append(h('div.tree-empty', q ? 'No days match.' : 'No journal days yet.'));
      const byMonth = groupBy(list, d => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' }));
      for (const [month, ds] of byMonth) tree.append(folder(month, ds.map(d => leaf('file', longDay(d), null, () => host.navigate(`#/journal/${d}`))), true));
      return;
    }
    const list = real.filter(c => !q || c.title.toLowerCase().includes(q) || (c.preview || '').toLowerCase().includes(q));
    if (!list.length) return tree.append(h('div.tree-empty', q ? 'No canvases match.' : 'No canvases yet.'));
    const modeName = id => host.modes.find(m => m.id === id)?.name || id || 'Canvas';
    const groups = groupBy(list.filter(c => !c.private), c => modeName(c.mode));
    const priv = list.filter(c => c.private);
    if (priv.length) groups.set('Private', priv);
    let first = true;
    for (const [name, cs] of groups) {
      tree.append(folder(name, cs.map(c => leaf(c.private ? 'lock' : 'canvas', c.title, c.nodeCount, () => host.navigate(`#/canvas/${c.id}`))), first || !!q));
      first = false;
    }
  }
  function folder(name, kids, open) {
    const row = h('button.tree-row.folder', { 'aria-expanded': String(open) },
      h('span.ti', { html: icon(open ? 'folder-open' : 'folder', 17) }), h('span.tt', name), h('span.badge', String(kids.length)));
    const box = h('div.tree-kids', { hidden: !open }, kids);
    row.addEventListener('click', () => { const o = box.hidden; box.hidden = !o; row.setAttribute('aria-expanded', String(o)); row.firstChild.innerHTML = icon(o ? 'folder-open' : 'folder', 17); });
    return h('div.tree-group', row, box);
  }
  const leaf = (ic, title, count, run) => h('button.tree-row.leaf', { title, on: { click: run } },
    h('span.ti', { html: icon(ic, 16) }), h('span.tt', title), count != null ? h('span.badge', String(count)) : null);
  search.addEventListener('input', paintTree);

  const sidebar = h('aside.sb',
    h('div.sb-head', h('span.sb-title', 'Benchroom'),
      h('button.ghost', { title: 'New canvas', 'aria-label': 'New canvas', html: icon('plus', 18), on: { click: () => host.newCanvas({ mode: 'free' }) } }),
      h('button.ghost', { title: 'Hide sidebar', 'aria-label': 'Hide sidebar', html: icon('sidebar', 18), on: { click: () => setSidebar(false) } })),
    h('label.sb-search', h('span', { html: icon('search', 17) }), search),
    seg, tree,
    h('div.sb-foot', { title: 'Vault folder' }, h('span', { html: icon('folder', 15) }), h('span.vault', host.state.status?.vaultPath || '')));
  paintTree();

  // ---------- main ----------
  const status = renderStatus(host); offs.push(status.off);
  const head = h('header.main-head',
    h('button.ghost.sb-show', { title: 'Show sidebar', 'aria-label': 'Show sidebar', html: icon('sidebar', 18), on: { click: () => setSidebar(true) } }),
    h('span.main-title', 'Home'),
    h('span.main-date', new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })),
    h('span.grow'), status.el,
    host.has('sound') ? h('span#sound-slot') : null);
  const body = h('div.main-body');

  const core = [
    { id: 'continue', order: HOME_ORDER.continue, render: el => renderTiles(el, real.filter(c => !c.private).slice(0, 4), host) },
    { id: 'new', order: HOME_ORDER.newCanvas, render: el => renderNew(el, host) },
    { id: 'recent', order: HOME_ORDER.recent, render: el => renderRecent(el, real.slice(0, 12), host) },
  ];
  const sections = [...core, ...host.homeSections].sort((a, b) => a.order - b.order);
  for (const s of sections) {
    const el = h(`section.section.s-${s.id}`);
    body.append(el);
    try { await s.render(el, host); } catch (e) { el.replaceChildren(h('div.empty', `${s.id}: ${e.message}`)); }
    if (!el.childNodes.length) el.remove();
  }

  screen.append(sidebar, h('main.main', head, body));
  if (localStorage.getItem(SIDEBAR_KEY) === '0') screen.classList.add('sb-off');
  root.append(screen);
  return () => offs.forEach(f => f());
}

const groupBy = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; };
const longDay = d => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

// Continue: the latest canvases as big tiles, each with its first thought peeking out like a page.
function renderTiles(el, list, host) {
  if (!list.length) return;
  el.append(h('h2', 'Continue'), h('div.tiles', list.map(c => h('button.tile', { on: { click: () => host.navigate(`#/canvas/${c.id}`) } },
    h('div.tile-art',
      h('div.sheet.back'),
      h('div.sheet', c.preview ? c.preview.slice(0, 140) : 'Empty canvas'),
      h('div.tile-front', h('span.tile-chip', { html: icon('canvas', 14) }))),
    h('div.tile-name', c.title),
    h('div.tile-meta', `${c.nodeCount} node${c.nodeCount === 1 ? '' : 's'} · ${ago(c.updatedAt)}`)))));
}

function renderNew(el, host) {
  el.append(h('h2', 'New canvas'));
  el.append(h('div.starts', host.modes.map(m => h('button.start', { on: { click: () => (m.start ? m.start(host) : host.newCanvas({ mode: m.id })) } },
    h('span.start-ic', { html: icon(m.id === 'free' ? 'plus' : 'canvas', 18) }),
    h('span.start-text', h('span.start-name', m.name), h('span.start-desc', m.text))))));
}

function renderRecent(el, list, host) {
  el.append(h('h2', 'Recent'));
  if (!list.length) { el.append(h('div.table', h('div.empty', 'No canvases yet. Start one above.'))); return; }
  el.append(h('div.table',
    h('div.tr.th', h('span.c-name', 'Name'), h('span.c-n', 'Nodes'), h('span.c-when', 'Edited')),
    list.map(c => h('button.tr', { on: { click: () => host.navigate(`#/canvas/${c.id}`) } },
      h('span.c-name', h('span', { html: icon(c.private ? 'lock' : 'file', 16) }), h('span.t', c.title),
        c.readOnly ? h('span.chip.readonly-badge', 'read-only') : null),
      h('span.c-n', String(c.nodeCount)),
      h('span.c-when', ago(c.updatedAt))))));
}

// Model status for the home header: state dot and model name (click to check again), and a
// Start LM Studio button when it isn't running.
export function renderStatus(host) {
  const dot = h('span.dot'), name = h('span');
  const model = h('button.model', { title: 'Model status. Click to check again.', on: { click: async () => { name.textContent = 'Checking…'; await api('/api/model/refresh', { method: 'POST' }).catch(() => {}); host.refreshStatus(); } } }, dot, name);
  const start = h('button.btn.sm', { hidden: true, on: { click: async () => {
    start.disabled = true; start.textContent = 'Starting LM Studio…';
    const s = await api('/api/model/start', { method: 'POST' }).catch(e => ({ error: e.message }));
    start.disabled = false; start.textContent = 'Start LM Studio';
    if (s?.error) host.toast(s.error);
    host.refreshStatus();
  } } }, 'Start LM Studio');
  const el = h('div.status', model, start);
  const paint = st => {
    const m = st?.model || {};
    const state = m.state || 'unknown';
    dot.className = 'dot ' + ({ loaded: 'ok', offline: 'bad', loading: 'warn', unloaded: 'warn' }[state] || '');
    name.textContent = state === 'offline' ? 'LM Studio offline' : state === 'loaded' ? m.model : state === 'loading' ? `loading ${m.model || ''}` : state === 'unloaded' ? (m.missing ? 'model not found' : 'no model loaded') : 'checking…';
    model.title = state === 'offline' ? 'LM Studio isn’t running. Start its server, or click Start LM Studio.' : m.missing ? 'Pick a model in Settings → Model.' : 'Model status. Click to check again.';
    start.hidden = !(state === 'offline' || state === 'unloaded') || st?.platform !== 'win32';
    const v = document.querySelector('.sb-foot .vault'); if (v) v.textContent = st?.vaultPath || '';
  };
  paint(host.state.status);
  return { el, off: host.on('status', paint) };
}
