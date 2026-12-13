// The left sidebar, on every screen: workspace name, New thought, the main places, Pinned and Recent files, and the account.
import { h, ms, menu } from './ui.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import * as library from './library.js';
import { KINDS } from './files.js';

const KEY = 'benchroom.nav';
const PLACES = [
  { id: 'home', label: 'Home', icon: 'home', hash: '#/' },
  { id: 'search', label: 'Search', icon: 'search' },
  { id: 'library/canvas', label: 'Canvases', icon: KINDS.canvas.ms, hash: '#/library/canvas' },
  { id: 'library/workbench', label: 'Workbenches', icon: KINDS.workbench.ms, hash: '#/library/workbench' },
  { id: 'library/page', label: 'Pages', icon: KINDS.page.ms, hash: '#/library/page' },
];

export function mountNav(host) {
  const me = auth.getProfile();
  let here = 'home', query = '';

  const setOpen = on => { document.body.classList.toggle('nav-off', !on); localStorage.setItem(KEY, on ? '1' : '0'); };
  const pref = localStorage.getItem(KEY);
  setOpen(pref === '1' || (pref === null && innerWidth >= 900));
  host.toggleNav = () => setOpen(document.body.classList.contains('nav-off'));

  const newThought = h('button.nav-new', { on: { click: () => host.focusHome() } }, ms('edit_square', 18), h('span', 'New thought'));
  const search = h('input', { type: 'search', placeholder: 'Search files', 'aria-label': 'Search files', spellcheck: false });
  const searchRow = h('div.nav-search', { hidden: true }, ms('search', 18), search);
  const places = h('nav.nav-places');
  const lists = h('div.nav-lists');

  const avatar = me?.picture
    ? h('img.avatar', { src: me.picture, alt: '', referrerpolicy: 'no-referrer' })
    : h('span.avatar.blank', (me?.name || '?').slice(0, 1).toUpperCase());
  const account = h('button.nav-me', { title: me?.email || 'Account', on: { click: e => menu(e.currentTarget, [
    me?.email ? { head: me.email } : null,
    { label: 'Settings', run: () => host.navigate('#/settings') },
    '-',
    { label: 'Sign out', run: () => auth.signOut() },
  ].filter(Boolean)) } }, avatar, h('span.nav-me-name', me?.name || 'Account'), ms('unfold_more', 18));

  const el = h('aside.nav', { 'aria-label': 'Sidebar' },
    h('div.nav-head', h('img.nav-logo', { src: '/assets/images/logo-tile.svg', alt: '' }), h('span.nav-brand', 'Open Benchroom'),
      h('button.icon-btn', { title: 'Hide sidebar', 'aria-label': 'Hide sidebar', on: { click: () => setOpen(false) } }, ms('left_panel_close', 20))),
    newThought, searchRow, places, lists, h('div.nav-foot', account));
  document.body.append(el);

  const fileHash = f => `#/${drive.kindOf(f.name)}/${encodeURIComponent(f.id)}`;
  const item = f => {
    const k = KINDS[drive.kindOf(f.name)];
    return h(`a.nav-row${location.hash === fileHash(f) ? '.on' : ''}`, { href: fileHash(f), title: drive.titleOf(f.name) }, ms(k.ms, 18), h('span.nav-t', drive.titleOf(f.name)));
  };
  const section = (title, rows, key) => {
    const open = sessionStorage.getItem(`nav.${key}`) !== '0';
    const head = h('button.nav-sec', { 'aria-expanded': String(open), on: { click: () => { sessionStorage.setItem(`nav.${key}`, open ? '0' : '1'); paintLists(); } } }, h('span', title), ms(open ? 'expand_more' : 'chevron_right', 16));
    return h('section.nav-list', head, open ? h('div', rows) : null);
  };

  function paintPlaces() {
    places.replaceChildren(...PLACES.map(p => {
      const on = p.id === here;
      const row = h(`${p.hash ? 'a' : 'button'}.nav-row${on ? '.on' : ''}`, p.hash ? { href: p.hash } : { on: { click: toggleSearch } }, ms(p.icon, 20), h('span.nav-t', p.label));
      return row;
    }));
  }
  function paintLists() {
    const files = library.all();
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      const hits = (files || []).filter(f => drive.titleOf(f.name).toLowerCase().includes(q)).slice(0, 14);
      lists.replaceChildren(section('Results', hits.length ? hits.map(item) : [h('div.nav-empty', 'No files match')], 'results'));
      return;
    }
    if (!files) { lists.replaceChildren(); return; }
    const byId = new Map(files.map(f => [f.id, f]));
    const pinned = library.pins().map(id => byId.get(id)).filter(Boolean);
    const recent = files.filter(f => !pinned.includes(f)).sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || '')).slice(0, 8);
    lists.replaceChildren(...[pinned.length ? section('Pinned', pinned.map(item), 'pinned') : null, recent.length ? section('Recent', recent.map(item), 'recent') : null].filter(Boolean));
  }

  function toggleSearch(force) {
    const open = typeof force === 'boolean' ? force : searchRow.hidden;
    searchRow.hidden = !open;
    if (open) { document.body.classList.remove('nav-off'); search.focus(); search.select(); } else { search.value = ''; query = ''; paintLists(); }
  }
  search.addEventListener('input', () => { query = search.value; paintLists(); });
  search.addEventListener('keydown', e => { if (e.key === 'Escape') toggleSearch(false); if (e.key === 'Enter') el.querySelector('.nav-list .nav-row')?.click(); });
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); toggleSearch(true); } });

  host.on('routed', parts => {
    here = parts[0] === 'library' ? `library/${parts[1]}` : !parts.length ? 'home' : parts[0];
    paintPlaces(); paintLists();
    library.refresh().catch(() => {}); // new and renamed files show up as you move around
  });
  library.onChange(paintLists);
  paintPlaces();
  library.refresh().catch(() => {});
}
