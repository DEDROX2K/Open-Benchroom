// Home: a poster and one OPTIONS window. The window lists "new" entries and every file in the Drive app folder,
// newest first. Type to filter, ↑/↓ to move the red bar, Enter opens, F2 renames, Delete removes (after a confirm).
import { h, ago, toast } from './ui.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import { KINDS, createNew, fileName, cleanTitle } from './files.js';

const when = () => new Date().toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: '2-digit' }).replace(/\//g, '.');

export async function renderHome(root, host) {
  const me = auth.getProfile();
  const first = (me?.name || '').split(' ')[0];
  let files = null, q = '', sel = 0;

  const count = h('span');
  const poster = h('div.poster',
    h('div', 'Benchroom’', String(new Date().getFullYear()).slice(2)),
    h('div', h('span.strike', 'A non identity notebook')),
    h('div', `“${first ? `${first}, ` : ''}you are signed in”`),
    h('div', 'Synced: ', when()), h('div', count),
    h('div.poster-stamps', h('span.stamp', 'Drive'), h('span.stamp.dim', host.state.serverless ? (host.state.relay ? 'AI on' : 'AI off') : 'Local AI')));

  const find = h('input.cmd-input', { placeholder: 'Type to find a file…', 'aria-label': 'Find a file', autocomplete: 'off', spellcheck: false });
  const list = h('div.opts', { role: 'listbox' });
  const win = h('div.win.home-win', h('span.win-tab', 'Files'), h('div.win-title', 'Options...'), h('div.cmd-find', find), list);
  const out = h('div.home-foot', h('button.btn.ghost.sm', { on: { click: () => auth.signOut() } }, `Sign out${me?.email ? ' · ' + me.email : ''}`));
  const screen = h('div.screen.home', h('div.home-wrap', poster, win, out));
  root.append(screen);

  const make = kind => async () => {
    try { const f = await createNew(kind); toast(`New ${KINDS[kind].label.toLowerCase()} created`); open(f, kind); }
    catch (e) { if (!(e instanceof auth.AuthError)) toast(`Couldn’t create it: ${e.message}`); }
  };
  const open = (f, kind) => host.navigate(`#/${kind}/${encodeURIComponent(f.id)}`);

  // The rows currently shown: new entries first, then files (filtered by what was typed).
  const rows = () => {
    const news = Object.entries(KINDS).map(([kind, k]) => ({ news: true, tag: 'New', label: `New ${k.label.toLowerCase()}`, run: make(kind) }));
    const fs = (files || []).filter(f => drive.kindOf(f.name))
      .sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || ''))
      .filter(f => !q || drive.titleOf(f.name).toLowerCase().includes(q))
      .map(f => ({ file: f, kind: drive.kindOf(f.name), tag: KINDS[drive.kindOf(f.name)].tag, label: drive.titleOf(f.name), meta: ago(f.modifiedTime), run: () => open(f, drive.kindOf(f.name)) }));
    return q ? fs : [...news, ...fs];
  };

  function paint() {
    count.textContent = files ? `${files.filter(f => drive.kindOf(f.name)).length} files` : 'Loading…';
    const rs = rows(); sel = Math.min(sel, Math.max(0, rs.length - 1));
    const els = rs.map((r, i) => {
      const nameEl = h('span.grow', r.label);
      const el = h('button' + (i === sel ? '.on' : '') + (r.news ? '.is-new' : ''), { role: 'option', on: {
        click: e => { if (e.target.closest('.row-del, input')) return; sel = i; r.run(); },
        mousemove: () => { if (sel !== i) { list.querySelector('.on')?.classList.remove('on'); sel = i; el.classList.add('on'); } },
        dblclick: e => { if (r.file && e.target === nameEl) { e.preventDefault(); rename(r, nameEl); } },
      } }, h('span.tag', r.tag), nameEl, r.meta ? h('span.meta', r.meta) : null,
        r.file ? h('span.row-del', { role: 'button', title: 'Delete', 'aria-label': `Delete ${r.label}`, on: { click: e => { e.stopPropagation(); remove(r.file); } } }, '×') : null);
      return el;
    });
    if (!els.length) els.push(h('li', files ? 'Nothing matches' : 'Loading your files…'));
    list.replaceChildren(...els);
    list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }

  async function load() {
    paint();
    try { files = await drive.listFiles(); paint(); }
    catch (e) {
      if (e instanceof auth.AuthError) return;
      list.replaceChildren(h('li', `Couldn’t load your files: ${e.message}`), h('button', { on: { click: load } }, h('span.tag', 'Retry'), h('span.grow', 'Try again')));
    }
  }

  function rename(r, nameEl) {
    const f = r.file, kind = r.kind, old = drive.titleOf(f.name);
    const input = h('input.rename', { value: old, 'aria-label': 'Name' });
    let done = false;
    const finish = async save => {
      if (done) return; done = true;
      const next = cleanTitle(input.value);
      input.replaceWith(nameEl);
      find.focus();
      if (!save || next === old) return;
      nameEl.textContent = next;
      try { const res = await drive.renameFile(f.id, fileName(next, kind)); f.name = res.name; f.modifiedTime = res.modifiedTime; paint(); }
      catch (e) { nameEl.textContent = old; if (!(e instanceof auth.AuthError)) toast(`Couldn’t rename it: ${e.message}`); }
    };
    input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', e => e.stopPropagation());
    nameEl.replaceWith(input); input.focus(); input.select();
  }

  async function remove(f) {
    if (!confirm(`Delete “${drive.titleOf(f.name)}”? This can’t be undone.`)) return;
    try { await drive.deleteFile(f.id); files = files.filter(x => x.id !== f.id); host.emit('file.deleted', { kind: drive.kindOf(f.name), id: f.id }); paint(); }
    catch (e) { if (!(e instanceof auth.AuthError)) toast(`Couldn’t delete it: ${e.message}`); }
  }

  find.addEventListener('input', () => { q = find.value.trim().toLowerCase(); sel = 0; paint(); });
  const onKey = e => {
    if (e.target.closest?.('input.rename') || document.querySelector('.cmd') || e.ctrlKey || e.metaKey || e.altKey) return;
    const rs = rows(), cur = rs[sel];
    if (e.key === 'ArrowDown') { sel = (sel + 1) % Math.max(1, rs.length); paint(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = (sel + rs.length - 1) % Math.max(1, rs.length); paint(); e.preventDefault(); }
    else if (e.key === 'Enter' && cur && e.target.tagName !== 'BUTTON') { cur.run(); e.preventDefault(); }
    else if (e.key === 'F2' && cur?.file) { const n = list.querySelector('.on .grow'); if (n) rename(cur, n); e.preventDefault(); }
    else if (e.key === 'Delete' && cur?.file && e.target !== find) { remove(cur.file); }
    else if (e.key.length === 1 && e.target !== find && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) find.focus();
  };
  addEventListener('keydown', onKey);
  find.focus();
  await load();
  return () => removeEventListener('keydown', onKey);
}
