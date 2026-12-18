// Workbench screen (#/workbench/<driveFileId>): groups of tasks with Status / Priority labels and a date.
// Ported from the AirPaste prototype. It draws inside a shadow root with workbench.css so its class names can't
// clash with the rest of the app. Saves to Drive 400 ms after the last change, and flushes when you leave.
import * as drive from './drive.js';
import { confirmDialog } from './dialog.js';
import { art } from './pixelart.js';
import * as auth from './auth.js';
import { esc, toast, icon } from './ui.js';
import { cleanTitle } from './files.js';
import { noteWorkbench } from './notify.js';
import { localDay } from './due.js';
import { isPhone } from './device.js';
import {
  PALETTE, GROUP_COLORS, COLS, uid, iso, normalizeWorkbench, newGroup, newItem, doneId, isLate, fmtDate, dateRange,
} from './workbench-model.js';


// The stylesheet is fetched once and adopted by the shadow root, so the screen never shows unstyled for a moment.
let cssPromise = null;
const sheetCss = () => cssPromise ??= fetch('workbench.css').then(r => r.text()).then(t => { const c = new CSSStyleSheet(); c.replaceSync(t); return c; });

export async function renderWorkbench(root, host, fileId) {
  const screen = document.createElement('div');
  screen.className = 'screen';
  root.append(screen);

  let S, meta;
  try {
    [meta, S] = await Promise.all([drive.getFile(fileId), drive.readFile(fileId).then(normalizeWorkbench), sheetCss()]);
  } catch (e) {
    if (e instanceof auth.AuthError) return;
    const msg = e.status === 404 ? 'This workbench doesn’t exist any more.' : `Couldn’t open this workbench: ${e.message}`;
    screen.innerHTML = `<div class="placeholder"><h2>Workbench not found</h2><p>${esc(msg)}</p><a href="#/">Back to home</a></div>`;
    return;
  }
  document.title = `${S.title || 'Untitled'} — Open Benchroom`;

  const shadow = screen.attachShadow({ mode: 'open' });
  shadow.adoptedStyleSheets = [await sheetCss()];
  shadow.innerHTML = `<div class="wb-root"><div class="app"><main class="sheet" id="sheet"></main></div></div>`;
  const wb = shadow.querySelector('.wb-root');
  wb.classList.add('intro'); setTimeout(() => wb.classList.remove('intro'), 900); // entrance animation plays once, not on every redraw
  const sheet = shadow.getElementById('sheet');

  let sel = new Set();
  let view = 'list';                 // 'list' or 'cal'
  const flt = new Set();             // active label filters, like 'status:st_work' or 'priority:none'
  const now0 = new Date(); let cal = { y: now0.getFullYear(), m: now0.getMonth() };
  let dragId = null;
  let pop = null;          // { col, itemId, edit, anchor }
  let drawerId = null;
  let saveT = 0, dirty = false, writing = Promise.resolve();
  let fileTitle = meta.name.replace(/\.workbench$/, '');
  const $ = s => shadow.querySelector(s);
  const $$ = s => shadow.querySelectorAll(s);
  const setSaved = text => { const el = shadow.getElementById('saved'); if (el) el.textContent = text; };

  // ---------- saving ----------
  function save() {
    dirty = true;
    setSaved('Saving…');
    clearTimeout(saveT);
    saveT = setTimeout(flush, 400);
  }
  function flush() {
    clearTimeout(saveT);
    if (!dirty) return writing;
    dirty = false;
    const snapshot = JSON.stringify(S);
    const title = cleanTitle(S.title);
    writing = writing.then(async () => {
      try {
        await drive.writeFile(fileId, JSON.parse(snapshot));
        noteWorkbench(fileId, S);
        if (title !== fileTitle) { await drive.renameFile(fileId, `${title}.workbench`); fileTitle = title; }
        setSaved(dirty ? 'Saving…' : 'Saved');
      } catch (e) {
        dirty = true;
        setSaved('Not saved');
        if (!(e instanceof auth.AuthError)) toast(`Couldn’t save the workbench: ${e.message}`);
      }
    });
    return writing;
  }

  // ---------- helpers ----------
  function findItem(id) { for (const g of S.groups) { const i = g.items.find(x => x.id === id); if (i) return { g, i }; } return {}; }
  const label = (col, id) => S.labels[col].find(l => l.id === id) || null;
  const touch = i => { i.updatedAt = iso(); };
  const matches = i => {
    for (const col of ['status', 'priority']) {
      const on = [...flt].filter(k => k.startsWith(`${col}:`)).map(k => k.slice(col.length + 1));
      if (on.length && !on.includes(i[col] || 'none')) return false;
    }
    return true;
  };

  // ---------- render ----------
  function lblBtn(col, i) {
    const l = label(col, i[col]);
    const open = pop && pop.itemId === i.id && pop.col === col;
    return `<button class="lbl${l ? '' : ' is-empty'}${open ? ' is-open' : ''}" style="${l ? `--c:${l.color}` : ''}" data-act="pick" data-col="${col}" data-id="${i.id}" aria-label="${COLS[col]}: ${esc(l ? l.name : 'none')}">${esc(l ? l.name : '')}</button>`;
  }

  function rowHtml(g, i) {
    const late = isLate(S, i);
    return `<div class="row row--item${sel.has(i.id) ? ' is-sel' : ''}" data-id="${i.id}">
    <span class="spine"></span>
    <label class="cb"><span class="grip" draggable="true" data-id="${i.id}" title="Drag to another place or group">::</span><input type="checkbox" data-act="sel" data-id="${i.id}" ${sel.has(i.id) ? 'checked' : ''} aria-label="Select ${esc(i.name)}"></label>
    <span><input class="name" data-field="name" data-id="${i.id}" value="${esc(i.name)}" aria-label="Task name"></span>
    <span class="open"><button class="${i.notes ? 'has' : ''}" data-act="open" data-id="${i.id}" aria-label="Open task">${icon('file', 14)}</button></span>
    <span class="lblcell">${lblBtn('priority', i)}</span>
    <span class="lblcell">${lblBtn('status', i)}</span>
    <span class="datecell">
      <button class="date${i.date ? '' : ' is-empty'}${late ? ' is-late' : ''}" data-act="date" data-id="${i.id}" aria-label="Date">${i.date ? fmtDate(i.date) : 'Set date'}</button>
      <input class="date-native" type="date" tabindex="-1" data-field="date" data-id="${i.id}" value="${i.date || ''}">
      ${i.date ? `<button class="date-clear" data-act="cleardate" data-id="${i.id}" aria-label="Clear date">${icon('x', 14)}</button>` : ''}
    </span>
  </div>`;
  }

  function barHtml(g, col) {
    if (!g.items.length) return '<div class="bar"></div>';
    const counts = new Map();
    g.items.forEach(i => counts.set(i[col] || '', (counts.get(i[col] || '') || 0) + 1));
    const order = [...S.labels[col].map(l => l.id), ''];
    return `<div class="bar" title="${COLS[col]} breakdown">${order.filter(id => counts.get(id)).map(id => {
      const l = label(col, id);
      return `<span style="flex-grow:${counts.get(id)};background:${l ? l.color : 'var(--blank)'}" title="${esc(l ? l.name : 'No label')}: ${counts.get(id)}"></span>`;
    }).join('')}</div>`;
  }

  function groupHtml(g) {
    const shown = g.items.filter(matches);
    const allSel = shown.length && shown.every(i => sel.has(i.id));
    const n = g.items.length;
    const countText = flt.size ? `${shown.length}/${n}` : `${n}`;
    const sum = `<div class="row row--sum"><span class="spine"></span><span></span><span class="sumname">${g.collapsed ? `${n} ${n === 1 ? 'task' : 'tasks'}` : ''}</span><span></span><span>${barHtml(g, 'priority')}</span><span>${barHtml(g, 'status')}</span><span class="sumdate">${dateRange(g)}</span></div>`;
    return `<section class="group${g.collapsed ? ' is-collapsed' : ''}" style="--g:${g.color}" data-g="${g.id}">
    <div class="group__head">
      <button class="group__chev" data-act="collapse" data-g="${g.id}" aria-expanded="${!g.collapsed}" aria-label="Collapse group">${g.collapsed ? icon('right', 16) : icon('expand', 16)}</button>
      <button class="group__dot" data-act="gcolor" data-g="${g.id}" aria-label="Change group colour"></button>
      <input class="group__name" data-field="gname" data-g="${g.id}" value="${esc(g.name)}" aria-label="Group name">
      <span class="group__count">${countText} ${n === 1 ? 'task' : 'tasks'}</span>
      <button class="group__del" data-act="gdel" data-g="${g.id}" aria-label="Delete group">
        ${icon('x', 14)}
      </button>
    </div>
    <div class="scroll"><div class="tbl">
      ${g.collapsed ? sum : `
      <div class="row row--head">
        <span class="spine"></span>
        <label class="cb"><input type="checkbox" data-act="selall" data-g="${g.id}" ${allSel ? 'checked' : ''} aria-label="Select all in group"></label>
        <span class="h">Task</span><span class="h"></span><span class="h">Priority</span><span class="h">Status</span><span class="h">Date</span>
      </div>
      ${shown.map(i => rowHtml(g, i)).join('')}
      <div class="row row--add"><span class="spine"></span><span></span><input class="add-input" data-field="add" data-g="${g.id}" placeholder="+ Add task" aria-label="Add task to ${esc(g.name)}"></div>
      ${sum}`}
    </div></div>
  </section>`;
  }

  function render(focus) {
    const scrollTop = screen.scrollTop;
    sheet.innerHTML = `
    <header class="wb-head"><div><div class="wb-crumb">Workbenches / <b>${esc(S.title || 'Untitled')}.workbench</b></div>
    <input class="wb-title" data-field="title" value="${esc(S.title)}" placeholder="Untitled workbench" aria-label="Workbench name"></div><span class="wb-saved" id="saved">${dirty ? 'Saving…' : 'Saved'}</span></header>
    ${toolsHtml()}
    ${view === 'cal' ? calHtml() : S.groups.length ? S.groups.map(groupHtml).join('') : `<div class="empty">${art('bench', 6)}<b>No groups yet</b>Add a group to start listing work.</div>`}
    <button class="add-group" data-act="addgroup">${icon('plus', 14)}Add new group</button>
  `;
    screen.scrollTop = scrollTop;
    renderBulk();
    if (focus) { const el = sheet.querySelector(focus); if (el) el.focus(); }
  }

  function renderBulk() {
    const had = $('.bulk');
    if (!sel.size) { had?.remove(); return; }
    if (had) { const c = had.querySelector('b'); if (c) c.textContent = `${sel.size} selected`; return; } // already showing: no second entrance
    const b = document.createElement('div');
    b.className = 'bulk';
    b.innerHTML = `<b>${sel.size} selected</b><button data-act="bulkdone">Mark done</button><button class="danger" data-act="bulkdel">Delete</button><button data-act="bulkclear" aria-label="Clear selection">${icon('x', 14)}</button>`;
    wb.appendChild(b);
  }

  // ---------- label picker ----------
  function closePop() { $('.pop')?.remove(); const was = pop; pop = null; if (was) $$('.lbl.is-open').forEach(e => e.classList.remove('is-open')); }

  function openPop(col, itemId, anchor, edit = false) {
    const again = !!$('.pop');
    $('.pop')?.remove();
    pop = { col, itemId, edit, anchor };
    $$('.lbl.is-open').forEach(e => e.classList.remove('is-open'));
    anchor.classList.add('is-open');
    const { i } = findItem(itemId);
    const el = document.createElement('div');
    el.className = again ? 'pop instant' : 'pop';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', `${COLS[col]} labels`);
    const ls = S.labels[col];
    el.innerHTML = edit ? `
    <div class="pop__list">
      ${ls.map(l => `<div class="edit-row"><button class="sw" style="--c:${l.color}" data-act="lcolor" data-lid="${l.id}" aria-label="Change colour"></button><input value="${esc(l.name)}" data-field="lname" data-lid="${l.id}" aria-label="Label name"><button class="x" data-act="ldel" data-lid="${l.id}" aria-label="Delete label">${icon('x', 14)}</button></div>`).join('')}
      <button class="pop__new" data-act="lnew">+ New label</button>
    </div>
    <div class="pop__foot"><button class="pop__btn" data-act="ldone">Apply</button></div>` : `
    <div class="pop__list">
      ${ls.map(l => `<button class="chip${i && i[col] === l.id ? ' is-on' : ''}" style="--c:${l.color}" data-act="set" data-lid="${l.id}">${esc(l.name)}</button>`).join('')}
      <button class="chip chip--blank${i && !i[col] ? ' is-on' : ''}" style="--c:var(--blank)" data-act="set" data-lid="" aria-label="No label"></button>
    </div>
    <div class="pop__foot"><button class="pop__btn" data-act="ledit">${icon('edit', 14)}Edit labels</button></div>`;
    wb.appendChild(el);
    place(el, anchor);
    (el.querySelector(edit ? 'input' : '.chip.is-on') || el.querySelector('button'))?.focus({ preventScroll: true });
  }

  function place(el, anchor) {
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight;
    let x = r.left + r.width / 2 - w / 2;
    x = Math.max(10, Math.min(innerWidth - w - 10, x));
    let y = r.bottom + 10, up = false;
    if (y + h > innerHeight - 10 && r.top - h - 10 > 10) { y = r.top - h - 10; up = true; }
    el.style.left = `${x}px`; el.style.top = `${y}px`;
    el.style.setProperty('--ax', `${r.left + r.width / 2 - x}px`);
    el.classList.toggle('is-up', up);
  }

  // ---------- drawer ----------
  function openDrawer(id, instant = false) {
    closeDrawer();
    const { i } = findItem(id);
    if (!i) return;
    drawerId = id;
    const wrap = document.createElement('div');
    wrap.className = instant ? 'drawer-wrap instant' : 'drawer-wrap';
    wrap.innerHTML = `<div class="scrim" data-act="dclose"></div>
    <aside class="drawer" role="dialog" aria-label="Task">
      <div class="drawer__head"><input class="drawer__name" data-field="name" data-id="${i.id}" value="${esc(i.name)}" aria-label="Task name"><button class="x" data-act="dclose" aria-label="Close">${icon('x', 14)}</button></div>
      <div class="drawer__meta">${lblBtn('status', i)}${lblBtn('priority', i)}</div>
      ${i.source && !isPhone() ? `<div class="drawer__src"><a href="#/canvas/${encodeURIComponent(i.source.canvasId)}">Open the canvas: ${esc(i.source.title || 'source')}</a></div>` : ''}
      <div class="drawer__body"><textarea data-field="notes" data-id="${i.id}" placeholder="Notes, links, next steps">${esc(i.notes)}</textarea></div>
      <div class="drawer__foot">Created ${new Date(i.createdAt).toLocaleString()}<br>Last edited ${new Date(i.updatedAt).toLocaleString()}</div>
    </aside>`;
    wb.appendChild(wrap);
    if (!instant) wrap.querySelector('textarea').focus();
  }
  function closeDrawer() { $('.drawer-wrap')?.remove(); drawerId = null; }
  function refreshDrawer() { if (drawerId) openDrawer(drawerId, true); }

  // ---------- actions ----------
  function addGroup() {
    const g = newGroup(S.groups.length);
    S.groups.push(g); save(); render(`[data-g="${g.id}"].group__name`);
    sheet.querySelector(`.group__name[data-g="${g.id}"]`)?.select();
  }

  // ---------- toolbar, filter, calendar ----------
  function toolsHtml() {
    const chips = col => [...S.labels[col], { id: 'none', name: 'No label', color: 'var(--blank)' }].map(l => {
      const k = `${col}:${l.id}`;
      return `<button class="fchip${flt.has(k) ? ' is-on' : ''}" style="--c:${l.color}" data-act="flt" data-k="${k}" aria-pressed="${flt.has(k)}" title="${COLS[col]}: ${esc(l.name)}">${esc(l.name)}</button>`;
    }).join('');
    const open = S.groups.some(g => !g.collapsed);
    return `<div class="wb-tools">
      <div class="seg" role="group" aria-label="View"><button data-act="view" data-v="list" class="${view === 'list' ? 'on' : ''}">List</button><button data-act="view" data-v="cal" class="${view === 'cal' ? 'on' : ''}">Calendar</button></div>
      ${view === 'list' && S.groups.length ? `<button class="tbtn" data-act="collapseall">${open ? 'Collapse all' : 'Expand all'}</button>` : ''}
      <div class="flt"><span class="flt-h">Filter</span><span class="flt-g">${chips('status')}</span><span class="flt-g">${chips('priority')}</span>${flt.size ? '<button class="tbtn" data-act="fltclear">Clear</button>' : ''}</div>
    </div>`;
  }

  function calHtml() {
    const { y, m } = cal, first = new Date(y, m, 1), off = (first.getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
    const rows = Math.ceil((off + days) / 7), today = localDay();
    const items = S.groups.flatMap(g => g.items).filter(matches);
    const by = new Map();
    for (const i of items) if (i.date) (by.get(i.date) || by.set(i.date, []).get(i.date)).push(i);
    const chip = i => { const st = label('status', i.status); return `<button class="cal-chip${isLate(S, i) ? ' is-late' : ''}" draggable="true" data-drag="${i.id}" data-act="open" data-id="${i.id}" style="--c:${st ? st.color : 'var(--ink-2)'}" title="${esc(i.name)}">${esc(i.name || 'Untitled')}</button>`; };
    let cells = '';
    for (let n = 0; n < rows * 7; n++) {
      const d = n - off + 1;
      if (d < 1 || d > days) { cells += '<div class="cal-day is-off"></div>'; continue; }
      const date = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, list = by.get(date) || [];
      cells += `<div class="cal-day${date === today ? ' is-today' : ''}" data-date="${date}"><span class="cal-n">${d}</span>${list.slice(0, 3).map(chip).join('')}${list.length > 3 ? `<span class="cal-more">+${list.length - 3} more</span>` : ''}</div>`;
    }
    const undated = items.filter(i => !i.date);
    return `<section class="cal">
      <div class="cal-head"><button class="tbtn" data-act="calprev" aria-label="Previous month">&lt;</button><b>${first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b><button class="tbtn" data-act="calnext" aria-label="Next month">&gt;</button><button class="tbtn" data-act="caltoday">Today</button></div>
      <div class="cal-wd">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<span>${d}</span>`).join('')}</div>
      <div class="cal-grid" style="--rows:${rows}">${cells}</div>
      <div class="cal-undated"><span class="flt-h">No date · drag onto a day</span><div>${undated.map(chip).join('') || '<span class="cal-more">Everything has a date.</span>'}</div></div>
    </section>`;
  }

  // ---------- drag: reorder within a group, move between groups, or drop on a day ----------
  function clearDrag() { dragId = null; $$('.is-dragging,.drop-before,.drop-after,.drop-into,.is-over').forEach(e => e.classList.remove('is-dragging', 'drop-before', 'drop-after', 'drop-into', 'is-over')); }
  function onDragStart(e) {
    const el = e.composedPath()[0]?.closest?.('[data-drag], .grip');
    if (!el) return;
    dragId = el.dataset.drag || el.dataset.id;
    e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId);
    (el.closest('.row--item') || el).classList.add('is-dragging');
  }
  function dropTarget(e) {
    const p = e.composedPath();
    const day = p.find(n => n.classList?.contains('cal-day') && n.dataset.date); if (day) return { kind: 'day', el: day, date: day.dataset.date };
    const row = p.find(n => n.classList?.contains('row--item')); const grp = p.find(n => n.classList?.contains('group'));
    if (row && row.dataset.id !== dragId) { const r = row.getBoundingClientRect(); return { kind: 'row', el: row, id: row.dataset.id, after: e.clientY > r.top + r.height / 2 }; }
    if (grp && !row) return { kind: 'group', el: grp, gid: grp.dataset.g };
    return null;
  }
  function onDragOver(e) {
    if (!dragId) return;
    const t = dropTarget(e); if (!t) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    $$('.drop-before,.drop-after,.drop-into,.is-over').forEach(x => x.classList.remove('drop-before', 'drop-after', 'drop-into', 'is-over'));
    t.el.classList.add(t.kind === 'row' ? (t.after ? 'drop-after' : 'drop-before') : t.kind === 'group' ? 'drop-into' : 'is-over');
  }
  function onDrop(e) {
    if (!dragId) return;
    const t = dropTarget(e); const id = dragId; clearDrag();
    if (!t) return;
    e.preventDefault();
    const { g: from, i } = findItem(id); if (!i) return;
    if (t.kind === 'day') { i.date = t.date; touch(i); save(); render(); return; }
    from.items = from.items.filter(x => x !== i);
    let to, idx;
    if (t.kind === 'row') { to = findItem(t.id).g; idx = to.items.findIndex(x => x.id === t.id) + (t.after ? 1 : 0); }
    else { to = S.groups.find(x => x.id === t.gid); idx = to.items.length; }
    to.items.splice(idx, 0, i); touch(i); save(); render();
  }

  function onClick(e) {
    const t = e.target.closest?.('[data-act]');
    if (pop && !e.target.closest?.('.pop') && !(t && t.dataset.act === 'pick')) closePop();
    if (!t) return;
    const a = t.dataset.act, id = t.dataset.id, gid = t.dataset.g;
    const g = gid && S.groups.find(x => x.id === gid);
    switch (a) {
      case 'pick': {
        if (pop && pop.itemId === id && pop.col === t.dataset.col) { closePop(); break; }
        openPop(t.dataset.col, id, t); break;
      }
      case 'set': {
        const { i } = findItem(pop.itemId);
        if (i) { i[pop.col] = t.dataset.lid || null; touch(i); save(); }
        closePop(); render(); refreshDrawer(); break;
      }
      case 'ledit': openPop(pop.col, pop.itemId, pop.anchor, true); break;
      case 'ldone': closePop(); render(); refreshDrawer(); break;
      case 'lnew': {
        const ls = S.labels[pop.col];
        ls.push({ id: `l_${uid()}`, name: 'New label', color: PALETTE[(ls.length * 5) % PALETTE.length] });
        save(); openPop(pop.col, pop.itemId, pop.anchor, true);
        const ins = $$('.pop input'); ins[ins.length - 1]?.select(); break;
      }
      case 'lcolor': {
        const l = S.labels[pop.col].find(x => x.id === t.dataset.lid);
        l.color = PALETTE[(PALETTE.indexOf(l.color) + 1) % PALETTE.length];
        t.style.setProperty('--c', l.color); save(); break;
      }
      case 'ldel': {
        const col = pop.col, lid = t.dataset.lid;
        S.labels[col] = S.labels[col].filter(x => x.id !== lid);
        S.groups.forEach(gg => gg.items.forEach(i => { if (i[col] === lid) { i[col] = null; touch(i); } }));
        save(); openPop(col, pop.itemId, pop.anchor, true); break;
      }
      case 'sel': { t.checked ? sel.add(id) : sel.delete(id); render(); break; }
      case 'selall': { const on = t.checked; g.items.forEach(i => (on ? sel.add(i.id) : sel.delete(i.id))); render(); break; }
      case 'bulkclear': sel.clear(); render(); break;
      case 'bulkdel': {
        const n = sel.size;
        S.groups.forEach(gg => { gg.items = gg.items.filter(i => !sel.has(i.id)); });
        sel.clear(); save(); render(); toast(`Deleted ${n} ${n === 1 ? 'task' : 'tasks'}`); break;
      }
      case 'bulkdone': {
        const d = doneId(S); if (!d) break;
        S.groups.forEach(gg => gg.items.forEach(i => { if (sel.has(i.id)) { i.status = d; touch(i); } }));
        sel.clear(); save(); render(); break;
      }
      case 'collapse': g.collapsed = !g.collapsed; save(); render(); break;
      case 'collapseall': { const open = S.groups.some(x => !x.collapsed); S.groups.forEach(x => { x.collapsed = open; }); save(); render(); break; }
      case 'view': view = t.dataset.v; render(); break;
      case 'flt': { const k = t.dataset.k; flt.has(k) ? flt.delete(k) : flt.add(k); render(); break; }
      case 'fltclear': flt.clear(); render(); break;
      case 'calprev': cal = cal.m ? { y: cal.y, m: cal.m - 1 } : { y: cal.y - 1, m: 11 }; render(); break;
      case 'calnext': cal = cal.m < 11 ? { y: cal.y, m: cal.m + 1 } : { y: cal.y + 1, m: 0 }; render(); break;
      case 'caltoday': cal = { y: now0.getFullYear(), m: now0.getMonth() }; render(); break;
      case 'gcolor': g.color = GROUP_COLORS[(GROUP_COLORS.indexOf(g.color) + 1) % GROUP_COLORS.length]; save(); render(); break;
      case 'gdel': {
        const run = () => { g.items.forEach(i => sel.delete(i.id)); S.groups = S.groups.filter(x => x !== g); save(); render(); };
        if (g.items.length) confirmDialog({ title: `Delete “${g.name}”?`, message: `Its ${g.items.length} ${g.items.length === 1 ? 'task goes' : 'tasks go'} with it.`, confirm: 'Delete', danger: true }).then(ok => { if (ok) run(); });
        else run();
        break;
      }
      case 'addgroup': addGroup(); break;
      case 'open': openDrawer(id); break;
      case 'dclose': closeDrawer(); render(); break;
      case 'date': {
        const n = t.parentElement.querySelector('.date-native');
        try { n.showPicker(); } catch { n.style.pointerEvents = 'auto'; n.focus(); n.click(); }
        break;
      }
      case 'cleardate': { const { i } = findItem(id); i.date = null; touch(i); save(); render(); break; }
    }
  }

  function onInput(e) {
    const t = e.target, f = t.dataset?.field;
    if (!f) return;
    if (f === 'title') {
      S.title = t.value; save();
      const c = sheet.querySelector('.wb-crumb b'); if (c) c.textContent = `${t.value || 'Untitled'}.workbench`;
      document.title = `${t.value || 'Untitled'} — Open Benchroom`;
    } else if (f === 'gname') { S.groups.find(g => g.id === t.dataset.g).name = t.value; save(); }
    else if (f === 'name' || f === 'notes') {
      const { i } = findItem(t.dataset.id); if (!i) return;
      i[f] = t.value; touch(i); save();
      if (f === 'name') $$(`.name[data-id="${i.id}"]`).forEach(x => { if (x !== t) x.value = t.value; });
      if (f === 'notes') sheet.querySelector(`[data-act="open"][data-id="${i.id}"]`)?.classList.toggle('has', !!t.value);
    } else if (f === 'lname') { const l = S.labels[pop.col].find(x => x.id === t.dataset.lid); l.name = t.value; save(); }
  }

  function onChange(e) {
    const t = e.target;
    if (t.dataset?.field === 'date') { const { i } = findItem(t.dataset.id); i.date = t.value || null; touch(i); save(); render(); }
  }

  function onKey(e) {
    const t = e.composedPath()[0];
    if (e.key === 'Escape') {
      if (pop) { const a = pop.anchor; closePop(); a?.focus(); } else if (drawerId) { closeDrawer(); render(); }
      return;
    }
    if (e.key !== 'Enter' || e.isComposing || !t?.dataset) return;
    if (t.dataset.field === 'add') {
      const name = t.value.trim(); if (!name) return;
      const g = S.groups.find(x => x.id === t.dataset.g);
      g.items.push(newItem(name));
      save(); render(`.add-input[data-g="${g.id}"]`);
    } else if (t.dataset.field === 'lname') { closePop(); render(); refreshDrawer(); }
    else if (['name', 'gname', 'title'].includes(t.dataset.field)) t.blur();
  }

  const reposition = () => { if (pop?.anchor.isConnected) place($('.pop'), pop.anchor); };
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };

  // Clicks outside the shadow root (the title bar) also close the picker.
  const onDocClick = e => { if (pop && !e.composedPath().includes(screen)) closePop(); };

  shadow.addEventListener('dragstart', onDragStart);
  shadow.addEventListener('dragover', onDragOver);
  shadow.addEventListener('drop', onDrop);
  shadow.addEventListener('dragend', clearDrag);
  shadow.addEventListener('click', onClick);
  shadow.addEventListener('input', onInput);
  shadow.addEventListener('change', onChange);
  shadow.addEventListener('keydown', onKey);
  document.addEventListener('click', onDocClick);
  document.addEventListener('visibilitychange', onHide);
  addEventListener('resize', reposition);
  screen.addEventListener('scroll', reposition);

  render();

  const cleanup = () => {
    document.removeEventListener('click', onDocClick);
    document.removeEventListener('visibilitychange', onHide);
    removeEventListener('resize', reposition);
    flush(); // best effort: the write continues after this screen is gone
  };
  cleanup.onHide = () => { closePop(); flush(); };
  return cleanup;
}
