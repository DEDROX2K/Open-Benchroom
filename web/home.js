// Home (the launcher). Top to bottom: search, quick chat, Continue, Today, New canvas, Starters,
// Voices, Recent, footer. Sections whose module is off (or not built yet) simply don't appear.
import { api, h, icon, ago, MARK_SVG } from './ui.js';

// Order slots from the spec; modules register sections with these numbers.
export const HOME_ORDER = { search: 10, quickChat: 20, continue: 30, today: 40, newCanvas: 50, starters: 60, voices: 70, recent: 80 };

export async function renderHome(root, host) {
  const canvases = await api('/api/canvases').catch(() => []);
  const real = canvases.filter(c => !c.broken);
  const body = h('div.home-body');
  const screen = h('div.screen.home',
    h('header.home-hero', { html: MARK_SVG },
    ),
    body,
  );
  screen.firstChild.append(
    h('span.wordmark', h('span', 'Open'), h('span', 'Benchroom')),
    h('span.tagline', '/ Open source', h('br'), 'Free/ Forever'),
  );

  const core = [
    { id: 'continue', order: HOME_ORDER.continue, render: el => renderContinue(el, real.find(c => !c.private) || real[0], host) },
    { id: 'new', order: HOME_ORDER.newCanvas, render: el => renderNew(el, host) },
    { id: 'recent', order: HOME_ORDER.recent, render: el => renderRecent(el, real.slice(0, 10), host) },
  ];
  const sections = [...core, ...host.homeSections].sort((a, b) => a.order - b.order);
  for (const s of sections) {
    const el = h('section.section');
    body.append(el);
    try { await s.render(el, host); } catch (e) { el.replaceChildren(h('div.empty', `${s.id}: ${e.message}`)); }
    if (!el.childNodes.length) el.remove();
  }

  const footer = renderFooter(host);
  root.append(screen, footer.el);
  return () => footer.off();
}

function renderContinue(el, c, host) {
  if (!c) return;
  el.append(h('h2', 'Continue'),
    h('div.card.continue',
      h('div.grow',
        h('div.title', c.title),
        h('div.meta', `${c.nodeCount} node${c.nodeCount === 1 ? '' : 's'} · ${ago(c.updatedAt)}${c.private ? ' · private' : ''}`),
        c.preview ? h('div.preview', c.preview) : null),
      h('button.btn.primary', { on: { click: () => host.navigate(`#/canvas/${c.id}`) } }, 'Open')));
}

function renderNew(el, host) {
  el.append(h('h2', 'New canvas'));
  const grid = h('div.cards');
  for (const m of host.modes) {
    grid.append(h('div.card',
      h('div.title', m.name),
      h('div.preview', m.text),
      h('div.row', { style: { marginTop: '6px' } }, h('button.btn.primary.sm', { on: { click: () => (m.start ? m.start(host) : host.newCanvas({ mode: m.id })) } }, 'Start'))));
  }
  el.append(grid);
}

function renderRecent(el, list, host) {
  el.append(h('h2', 'Recent'));
  if (!list.length) { el.append(h('div.list', h('div.empty', 'No canvases yet. Start one above.'))); return; }
  el.append(h('div.list', list.map(c => h('button.list-row', { on: { click: () => host.navigate(`#/canvas/${c.id}`) } },
    c.private ? h('span', { html: icon('lock', 14), title: 'Private' }) : null,
    h('span.t', c.title),
    c.readOnly ? h('span.chip.readonly-badge', 'read-only') : null,
    h('span.d', `${c.nodeCount} · ${ago(c.updatedAt)}`)))));
}

// Footer: vault path, model state dot and name, sound toggle (sound module), settings.
export function renderFooter(host) {
  const dot = h('span.dot'), name = h('span'), hint = h('span.offline-hint');
  const model = h('button.model', { title: 'Model status. Click to check again.', on: { click: async () => { name.textContent = 'Checking…'; await api('/api/model/refresh', { method: 'POST' }).catch(() => {}); host.refreshStatus(); } } }, dot, name);
  const start = h('button.btn.sm', { hidden: true, on: { click: async () => {
    start.disabled = true; start.textContent = 'Starting LM Studio…';
    const s = await api('/api/model/start', { method: 'POST' }).catch(e => ({ error: e.message }));
    start.disabled = false; start.textContent = 'Start LM Studio';
    if (s?.error) host.toast(s.error);
    host.refreshStatus();
  } } }, 'Start LM Studio');
  const vault = h('span.vault');
  const el = h('footer.footer', model, start, hint, h('span.grow'), vault,
    host.has('sound') ? h('span#sound-slot') : null,
    h('button.icon-btn', { title: 'Settings (Ctrl+,)', html: icon('settings', 16), on: { click: () => host.navigate('#/settings') } }));
  const paint = st => {
    const m = st?.model || {};
    const state = m.state || 'unknown';
    dot.className = 'dot ' + ({ loaded: 'ok', offline: 'bad', loading: 'warn', unloaded: 'warn' }[state] || '');
    name.textContent = state === 'offline' ? 'offline' : state === 'loaded' ? m.model : state === 'loading' ? `loading ${m.model || ''}` : state === 'unloaded' ? (m.missing ? 'model not found' : 'no model loaded') : 'checking…';
    hint.textContent = state === 'offline' ? 'LM Studio isn’t running. Start its server, or click Start LM Studio.' : m.missing ? 'Pick a model in Settings → Model.' : '';
    start.hidden = !(state === 'offline' || state === 'unloaded') || st?.platform !== 'win32';
    vault.textContent = st?.vaultPath || '';
    vault.title = 'Vault folder';
  };
  paint(host.state.status);
  const off = host.on('status', paint);
  return { el, off };
}
