// Home: everything in the user's Drive app folder, grouped as Canvases / Workbenches / Pages, newest first.
// Sidebar: who is signed in and sign-out. Main: a New button and one table per type. Double-click a name to
// rename it; the trash icon (on hover) deletes after a confirm. No folders, no search.
import { h, icon, ago, menu, toast, ms } from './ui.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import { KINDS, createNew, fileName, cleanTitle } from './files.js';

const SIDEBAR_KEY = 'benchroom.homeSidebar';

export async function renderHome(root, host) {
  const me = auth.getProfile();
  const screen = h('div.screen.home');
  const setSidebar = on => { screen.classList.toggle('sb-off', !on); localStorage.setItem(SIDEBAR_KEY, on ? '1' : '0'); };

  const avatar = me?.picture
    ? h('img.avatar', { src: me.picture, alt: '', referrerpolicy: 'no-referrer' })
    : h('span.avatar.blank', (me?.name || '?').slice(0, 1).toUpperCase());
  const sidebar = h('aside.sb',
    h('div.sb-head', h('span.sb-title', 'Benchroom'),
      h('button.ghost', { title: 'Hide sidebar', 'aria-label': 'Hide sidebar', html: icon('sidebar', 18), on: { click: () => setSidebar(false) } })),
    h('div.sb-grow'),
    h('div.me', avatar, h('div.me-text', h('div.me-name', me?.name || 'Signed in'), me?.email ? h('div.me-mail', me.email) : null)),
    h('button.me-out', { on: { click: () => auth.signOut() } }, ms('logout', 18), 'Sign out'));

  const newBtn = h('button.btn.primary.sm.new-btn', { html: `${icon('plus', 15)}<span>New</span>`, on: { click: () => menu(newBtn, Object.entries(KINDS).map(([kind, k]) => ({ label: k.label, icon: k.icon, run: () => create(kind) }))) } });
  const head = h('header.main-head',
    h('button.ghost.sb-show', { title: 'Show sidebar', 'aria-label': 'Show sidebar', html: icon('sidebar', 18), on: { click: () => setSidebar(true) } }),
    h('span.main-title', 'Home'), h('span.grow'), newBtn);
  const body = h('div.main-body');
  screen.append(sidebar, h('main.main', head, body));
  const pref = localStorage.getItem(SIDEBAR_KEY);
  if (pref === '0' || (pref === null && innerWidth < 900)) screen.classList.add('sb-off'); // narrow windows start with the sidebar hidden
  root.append(screen);

  let files = null;

  async function load() {
    body.replaceChildren(h('div.files-note', 'Loading your files…'));
    try {
      files = (await drive.listFiles()).filter(f => drive.kindOf(f.name));
      paint();
    } catch (e) {
      if (e instanceof auth.AuthError) return; // the app is already going back to the sign-in page
      body.replaceChildren(h('div.files-note', h('p', `Couldn’t load your files: ${e.message}`), h('button.btn', { on: { click: load } }, 'Try again')));
    }
  }

  function paint() {
    if (!files.length) {
      body.replaceChildren(h('div.files-note', h('p', 'Nothing here yet.'), h('p.faint', 'Use New to start a canvas, a workbench or a page.')));
      return;
    }
    const sections = Object.entries(KINDS).map(([kind, k]) => {
      const list = files.filter(f => drive.kindOf(f.name) === kind).sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || ''));
      if (!list.length) return null;
      return h('section.section.files', h('h2', k.plural, h('span.count', String(list.length))),
        h('div.table', list.map(f => row(f, kind, k))));
    });
    body.replaceChildren(...sections.filter(Boolean));
  }

  function row(f, kind, k) {
    const name = h('span.t', drive.titleOf(f.name));
    const del = h('button.row-del', { title: 'Delete', 'aria-label': `Delete ${drive.titleOf(f.name)}`, html: icon('trash', 16), on: { click: e => { e.stopPropagation(); remove(f); } } });
    // A single click opens after a beat, so a double-click on the name can rename instead.
    let opening;
    const el = h('div.tr.file', { role: 'link', tabindex: 0, on: {
      click: e => { if (e.target.closest('.row-del, input')) return; clearTimeout(opening); opening = setTimeout(() => open(f, kind), 230); },
      keydown: e => { if (e.target === el && e.key === 'Enter') open(f, kind); if (e.target === el && e.key === 'F2') rename(f, name); },
    } },
      h('span.c-name', h('span.ftype', ms(k.ms, 20)), name),
      h('span.c-when', { title: f.modifiedTime ? new Date(f.modifiedTime).toLocaleString() : '' }, ago(f.modifiedTime)), del);
    name.addEventListener('dblclick', e => { e.stopPropagation(); clearTimeout(opening); rename(f, name); });
    return el;
  }

  const open = (f, kind) => host.navigate(`#/${kind}/${encodeURIComponent(f.id)}`);

  async function create(kind) {
    try {
      const f = await createNew(kind);
      toast(`New ${KINDS[kind].label.toLowerCase()} created`);
      open(f, kind);
    } catch (e) { if (!(e instanceof auth.AuthError)) toast(`Couldn’t create it: ${e.message}`); }
  }

  function rename(f, nameEl) {
    const kind = drive.kindOf(f.name), old = drive.titleOf(f.name);
    const input = h('input.rename', { value: old, 'aria-label': 'Name' });
    let done = false;
    const finish = async save => {
      if (done) return; done = true;
      const next = cleanTitle(input.value);
      input.replaceWith(nameEl);
      if (!save || next === old) return;
      nameEl.textContent = next;
      try { const r = await drive.renameFile(f.id, fileName(next, kind)); f.name = r.name; f.modifiedTime = r.modifiedTime; paint(); }
      catch (e) { nameEl.textContent = old; if (!(e instanceof auth.AuthError)) toast(`Couldn’t rename it: ${e.message}`); }
    };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', e => e.stopPropagation());
    nameEl.replaceWith(input);
    input.focus(); input.select();
  }

  async function remove(f) {
    if (!confirm(`Delete “${drive.titleOf(f.name)}”? This can’t be undone.`)) return;
    try { await drive.deleteFile(f.id); files = files.filter(x => x.id !== f.id); host.emit('file.deleted', { kind: drive.kindOf(f.name), id: f.id }); paint(); }
    catch (e) { if (!(e instanceof auth.AuthError)) toast(`Couldn’t delete it: ${e.message}`); }
  }

  await load();
}
