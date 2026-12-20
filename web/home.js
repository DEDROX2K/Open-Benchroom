// Home: a poster and one OPTIONS window. The window lists "new" entries and every file in the Drive app folder,
// newest first. Type to filter, ↑/↓ to move the red bar, Enter opens, F2 renames, Delete removes (after a confirm).
import { h, ago, toast, markdown, icon } from './ui.js';
import { confirmDialog } from './dialog.js';
import { makeBriefing, cachedBriefing, briefingAuto, unfence } from './briefing.js';
import { art } from './pixelart.js';
import { isPhone } from './device.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import { KINDS, createNew, fileName, cleanTitle } from './files.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
// A small picture of a board: one rectangle per card, one line per link. Cards of the model are tinted, mine are white.
function boardSvg(doc) {
  const ns = (doc?.nodes || []).filter(n => Number.isFinite(n.x) && Number.isFinite(n.y));
  const root = svg('svg', { class: 'hm-map', preserveAspectRatio: 'xMidYMid meet', 'aria-hidden': 'true' });
  if (!ns.length) { root.setAttribute('viewBox', '0 0 10 6'); return root; }
  const box = n => ({ x: n.x, y: n.y, w: n.w || 320, h: n.h || 120 });
  const x0 = Math.min(...ns.map(n => n.x)), y0 = Math.min(...ns.map(n => n.y));
  const x1 = Math.max(...ns.map(n => n.x + box(n).w)), y1 = Math.max(...ns.map(n => n.y + box(n).h));
  const pad = 60; root.setAttribute('viewBox', `${x0 - pad} ${y0 - pad} ${x1 - x0 + pad * 2} ${y1 - y0 + pad * 2}`);
  const by = new Map(ns.map(n => [n.id, n]));
  for (const e of doc.edges || []) {
    const p = by.get(e.from), q = by.get(e.to); if (!p || !q) continue;
    const P = box(p), Q = box(q);
    root.append(svg('path', { class: 'hm-edge', d: `M${P.x + P.w / 2} ${P.y + P.h} C${P.x + P.w / 2} ${P.y + P.h + 60} ${Q.x + Q.w / 2} ${Q.y - 60} ${Q.x + Q.w / 2} ${Q.y}` }));
  }
  for (const n of ns) {
    const B = box(n);
    root.append(svg('rect', { class: 'hm-card ' + (n.type === 'reply' ? 'is-model' : n.type === 'text' ? 'is-text' : ''), x: B.x, y: B.y, width: B.w, height: B.h, rx: 14 }));
    root.append(svg('rect', { class: 'hm-line', x: B.x + 24, y: B.y + 28, width: B.w * .55, height: 14, rx: 7 }));
    if (B.h > 60) root.append(svg('rect', { class: 'hm-line', x: B.x + 24, y: B.y + 58, width: B.w * .75, height: 14, rx: 7 }));
  }
  return root;
}

const when = () => new Date().toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: '2-digit' }).replace(/\//g, '.');

export async function renderHome(root, host) {
  const me = auth.getProfile();
  const first = (me?.name || '').split(' ')[0];
  let files = null, q = '', sel = 0;

  const count = h('span.hm-count', 'Loading…');
  const poster = h('div.poster.hm-id',
    h('div.hm-title', 'Benchroom’', String(new Date().getFullYear()).slice(2)),
    h('div.hm-strike', h('span.strike', 'A non identity notebook')),
    h('div.hm-status', h('span', first || 'you'), h('i', '·'), h('span', 'synced ', when()), h('i', '·'), count),
    h('div.poster-stamps', h('span.stamp', 'Drive'), isPhone() ? null : h('span.stamp.dim', host.state.serverless ? (host.state.relay ? 'AI on' : 'AI off') : 'Local AI')));

  const find = h('input.cmd-input', { placeholder: 'Type to find a file…', 'aria-label': 'Find a file', autocomplete: 'off', spellcheck: false });
  const list = h('div.opts', { role: 'listbox' });
  const win = h('div.win.home-win', h('span.win-tab', 'Files'), h('div.win-title', 'Files'), h('div.cmd-find', find), list);
  // ---------- AI briefing: tasks, what's coming, and where you left off ----------
  const briefBody = h('div.brief-body');
  const brief = h('div.win.brief', h('span.win-tab', 'Briefing'), briefBody);
  let briefCtl = null;
  const showBrief = b => {
    briefBody.replaceChildren(h('div.brief-text', { html: markdown(unfence(b.text)) }),
      h('div.brief-foot', h('span.meta', `Updated ${new Date(b.at).toTimeString().slice(0, 5)}`), h('span.grow'),
        h('button.btn.sm', { type: 'button', on: { click: () => navigator.clipboard.writeText(b.text).then(() => toast('Copied')) } }, 'Copy'),
        h('button.btn.sm', { type: 'button', on: { click: () => runBrief() } }, 'Refresh')));
  };
  const showBriefStart = msg => briefBody.replaceChildren(h('div.brief-start', h('span', msg || 'A short AI summary of your tasks and the chats and pages you worked on lately.'),
    h('button.btn.primary.sm', { type: 'button', on: { click: () => runBrief() } }, 'Summarise my day')));
  async function runBrief() {
    if (briefCtl) return;
    briefCtl = new AbortController();
    briefBody.replaceChildren(h('div.brief-wait', 'Reading your tasks and recent work…'));
    try {
      const b = await makeBriefing(host, files || [], { signal: briefCtl.signal, onUpdate: t => { briefBody.replaceChildren(h('div.brief-text', { html: markdown(t) })); } });
      showBrief(b);
    } catch (e) { if (!briefCtl?.signal.aborted) showBriefStart(`Couldn’t make it: ${e.message}`); }
    finally { briefCtl = null; }
  }
  const out = h('div.home-foot', h('button.btn.ghost.sm', { on: { click: () => auth.signOut() } }, `Sign out${me?.email ? ' · ' + me.email : ''}`));
  // ---------- latest board, drawn small ----------
  const tile = h('button.hm-tile', { type: 'button', 'aria-label': 'Open the latest board' });
  let tileFile = null;
  const tileEmpty = msg => tile.replaceChildren(h('span.hm-cap', h('b', 'Board'), h('span.mono', '—')), h('span.hm-tile-empty', msg));
  tileEmpty('Loading…');
  async function paintTile() {
    const f = (files || []).filter(x => drive.kindOf(x.name) === 'canvas').sort((p, q2) => (q2.modifiedTime || '').localeCompare(p.modifiedTime || ''))[0];
    if (!f) return tileEmpty('No boards yet. Start one from the list.');
    tileFile = f;
    let doc = null;
    try { doc = await drive.readFile(f.id); } catch (e) { if (e instanceof auth.AuthError) return; }
    if (tileFile !== f) return;
    const cap = h('span.hm-cap', h('b', drive.titleOf(f.name)), h('span.mono', `${ago(f.modifiedTime)} · ${doc?.nodes?.length ?? 0} cards`));
    tile.replaceChildren(boardSvg(doc), cap);
  }
  tile.addEventListener('click', () => { if (tileFile) open(tileFile, 'canvas'); else make('canvas')(); });

  const side = h('div.hm-side', poster, isPhone() ? null : tile, isPhone() ? null : brief, out);
  const screen = h('div.screen.home', h('div.home-wrap.hm', side, win));
  root.append(screen);

  const make = kind => async () => {
    try { const f = await createNew(kind); toast(`New ${KINDS[kind].label.toLowerCase()} created`); open(f, kind); }
    catch (e) { if (!(e instanceof auth.AuthError)) toast(`Couldn’t create it: ${e.message}`); }
  };
  const open = (f, kind) => host.navigate(`#/${kind}/${encodeURIComponent(f.id)}`);

  // The rows currently shown: new entries first, then files (filtered by what was typed).
  const rows = () => {
    const phone = isPhone(); // no canvases on a phone
    const news = Object.entries(KINDS).filter(([kind]) => !(phone && kind === 'canvas')).map(([kind, k]) => ({ news: true, tag: 'New', label: `New ${k.label.toLowerCase()}`, run: make(kind) }));
    const fs = (files || []).filter(f => drive.kindOf(f.name) && !(phone && drive.kindOf(f.name) === 'canvas'))
      .sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || ''))
      .filter(f => !q || drive.titleOf(f.name).toLowerCase().includes(q) || drive.tagsOf(f).some(t => t.includes(q)))
      .map(f => ({ file: f, kind: drive.kindOf(f.name), tag: KINDS[drive.kindOf(f.name)].tag, label: drive.titleOf(f.name), meta: [...drive.tagsOf(f).map(t => `#${t}`), ago(f.modifiedTime)].join('  '), run: () => open(f, drive.kindOf(f.name)) }));
    return q ? fs : [...news, ...fs];
  };

  function paint() {
    count.textContent = files ? `${files.filter(f => drive.kindOf(f.name)).length} files` : 'loading…';
    const rs = rows(); sel = Math.min(sel, Math.max(0, rs.length - 1));
    const els = rs.map((r, i) => {
      // (a line goes between the three "New" entries and the files: see below)
      const nameEl = h('span.grow', r.label);
      const el = h('button' + (i === sel ? '.on' : '') + (r.news ? '.is-new' : ''), { role: 'option', on: {
        click: e => { if (e.target.closest('.row-del, input')) return; sel = i; r.run(); },
        mousemove: () => { if (sel !== i) { list.querySelector('.on')?.classList.remove('on'); sel = i; el.classList.add('on'); } },
        dblclick: e => { if (r.file && e.target === nameEl) { e.preventDefault(); rename(r, nameEl); } },
      } }, h('span.tag', r.tag), nameEl, r.meta ? h('span.meta', r.meta) : null,
        r.file ? h('span.row-del', { role: 'button', title: 'Delete', 'aria-label': `Delete ${r.label}`, on: { click: e => { e.stopPropagation(); remove(r.file); } }, html: icon('x', 14) }) : null);
      return el;
    });
    const pix = (n, t) => h('li.pix', { html: `${art(n, 5)}<span>${t}</span>` });
    const firstFile = rs.findIndex(r => r.file);
    if (firstFile > 0) els.splice(firstFile, 0, h('div.opts-sep', { role: 'separator' })); // the line between what you can make and what you already have
    if (!els.length) els.push(files ? pix('search', 'Nothing matches') : h('li', 'Loading your files…'));
    else if (files && !q && !rs.some(r => r.file)) els.push(pix('folder', 'Nothing here yet. Pick one above and begin.'));
    list.replaceChildren(...els);
    list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }

  async function load() {
    paint();
    try { files = await drive.listFiles(); paint(); if (!isPhone()) paintTile(); }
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
    if (!(await confirmDialog({ title: `Delete “${drive.titleOf(f.name)}”?`, message: 'It is removed from your Drive for good. This can’t be undone.', confirm: 'Delete', danger: true }))) return;
    try { await drive.deleteFile(f.id); files = files.filter(x => x.id !== f.id); host.emit('file.deleted', { kind: drive.kindOf(f.name), id: f.id }); paint(); if (!isPhone()) paintTile(); }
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
  const cached = cachedBriefing();
  cached ? showBrief(cached) : showBriefStart();
  await load();
  if (!cached && briefingAuto() && files && !isPhone()) runBrief();
  return () => { removeEventListener('keydown', onKey); briefCtl?.abort(); };
}
