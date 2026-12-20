// Workbench screen (#/workbench/<driveFileId>): groups of tasks with Status / Priority labels and a date.
// Ported from the AirPaste prototype. It draws inside a shadow root with workbench.css so its class names can't
// clash with the rest of the app. Saves to Drive 400 ms after the last change, and flushes when you leave.
import * as drive from './drive.js';
import { confirmDialog } from './dialog.js';
import { art } from './pixelart.js';
import * as auth from './auth.js';
import { look } from './look.js';
import { esc, toast, icon, markdown, edgeResize } from './ui.js';
import { cleanTitle } from './files.js';
import { noteWorkbench } from './notify.js';
import { localDay } from './due.js';
import { isPhone } from './device.js';
import { ChatPanel } from './doc-chat.js';
import { mountEditor, editorSheets } from './editor.js';
import {
  PALETTE, GROUP_COLORS, COLS, uid, iso, normalizeWorkbench, newGroup, newItem, doneId, isLate, fmtDate, dateRange, COL_NAMES, ALL_COLS, EXTRA_COLS, parseNum, fmtNum, daysBetween, fmtSpan,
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
    const msg = e.status === 404 ? 'These tasks don’t exist any more.' : `Couldn’t open these tasks: ${e.message}`;
    screen.innerHTML = `<div class="placeholder"><h2>Tasks not found</h2><p>${esc(msg)}</p><a href="#/">Back to home</a></div>`;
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
  let fltOpen = false;               // the Filter dropdown
  const flt = new Set();             // active label filters, like 'status:st_work' or 'priority:none'
  const now0 = new Date(); let cal = { y: now0.getFullYear(), m: now0.getMonth() };
  let dragId = null, dragCol = null;
  let ai = null, aiDock = null, aiGid = null;   // the AI planner panel and the section it adds to
  let pop = null;          // { col, itemId, edit, anchor }
  let drawerId = null, notesEd = null, editorStyled = false;
  let saveT = 0, dirty = false, writing = Promise.resolve();
  let fileTitle = meta.name.replace(/\.workbench$/, '');
  const $ = s => shadow.querySelector(s);
  const $$ = s => shadow.querySelectorAll(s);
  const setSaved = text => { const el = shadow.getElementById('saved'); if (el) { el.textContent = text; el.dataset.s = text; } };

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
        if (!(e instanceof auth.AuthError)) toast(`Couldn’t save the tasks: ${e.message}`);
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
  const lum = hex => { const m = /^#([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return 1; const n = parseInt(m[1], 16); const [r, g, b] = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => v / 255); return .2126 * r + .7152 * g + .0722 * b; };
  const hex6 = c => { const m = /^#([0-9a-f]{3})$/i.exec(c || ''); return m ? '#' + [...m[1]].map(x => x + x).join('') : (/^#[0-9a-f]{6}/i.test(c || '') ? c.slice(0, 7) : '#579bfc'); };
  const PRIORITY_ICON = ['chevrons-up', 'chevron-up', 'minus', 'chevron-down']; // by place in the priority list: the first is the most urgent
  function lblBtn(col, i) {
    const l = label(col, i[col]);
    const open = pop && pop.itemId === i.id && pop.col === col;
    const rank = col === 'priority' && l ? S.labels.priority.indexOf(l) : -1;
    const text = !l ? '' : col === 'priority' ? icon(PRIORITY_ICON[rank] || 'minus', 22) : `<span class="lbl__t">${esc(l.name)}</span>`;
    const style = l ? `--c:${l.color};--fg:${lum(l.color) > .5 ? '#111' : '#fff'}` : '';
    return `<button class="lbl lbl--${col}${l ? '' : ' is-empty'}${l && lum(l.color) < .25 ? ' is-solid' : ''}${open ? ' is-open' : ''}" style="${style}" title="${esc(l ? l.name : '')}" data-act="pick" data-col="${col}" data-id="${i.id}" aria-label="${COLS[col]}: ${esc(l ? l.name : 'none')}">${text}</button>`;
  }

  function rowHtml(g, i) {
    const late = isLate(S, i);
    return `<div class="row row--item${sel.has(i.id) ? ' is-sel' : ''}" data-id="${i.id}">
    <span class="gripcell"><span class="grip" draggable="true" data-id="${i.id}" title="Drag to another place or group">${icon('grip', 16)}</span></span>
    <label class="cb"><input type="checkbox" data-act="sel" data-id="${i.id}" ${sel.has(i.id) ? 'checked' : ''} aria-label="Select ${esc(i.name)}"></label>
    <span class="namecell"><input class="name" data-field="name" data-id="${i.id}" value="${esc(i.name)}" aria-label="Task name"></span>
    <span class="open"><button class="${i.notes ? 'has' : ''}" data-act="open" data-id="${i.id}" aria-label="Open task">${icon('file', 14)}</button></span>
    <span class="lblcell col-priority">${lblBtn('priority', i)}</span>
    <span class="lblcell col-status">${lblBtn('status', i)}</span>
    <span class="datecell col-date">
      <button class="date${i.date ? '' : ' is-empty'}${late ? ' is-late' : ''}" data-act="date" data-id="${i.id}" aria-label="Deadline">${i.date ? fmtDate(i.date) : 'Set date'}</button>
      ${i.date ? `<button class="date-clear" data-act="cleardate" data-id="${i.id}" aria-label="Clear date">${icon('x', 14)}</button>` : ''}
    </span>
    ${S.colOrder.includes('cost') ? numCell('cost', i) : ''}${S.colOrder.includes('number') ? numCell('number', i) : ''}
  </div>`;
  }
  const numCell = (c, i) => `<span class="numcell col-${c}"><label class="numwrap${i[c] == null ? ' is-empty' : ''}">${c === 'cost' ? '<i class="cur">$</i>' : ''}<input class="numin" data-field="${c}" data-id="${i.id}" inputmode="decimal" autocomplete="off" value="${esc(fmtNum(i[c]))}" placeholder="–" aria-label="${COL_NAMES[c]}" size="1"></label></span>`;
  // Summary row: the totals for figures, and for Status and Priority a bar that shows how the tasks are spread over the labels.
  const sumTotal = (g, c) => { const t = total(g, c); return t === '–' ? '–' : (c === 'cost' ? '<i class="cur">$</i>' : '') + t; };
  const barPrev = new Map(), totPrev = new Map();   // what each bar and total showed last time, so a change can ease from it
  const spread = (g, col) => {
    const counts = new Map(); let n = 0;
    for (const i of g.items) if (i[col]) { counts.set(i[col], (counts.get(i[col]) || 0) + 1); n++; }
    const key = `${g.id}:${col}`, before = barPrev.get(key);
    barPrev.set(key, counts);
    if (!n) return '';
    return S.labels[col].filter(l => counts.has(l.id)).map(l => `<span class="seg-b" style="flex:${before ? (before.get(l.id) || 0) : counts.get(l.id)};background:${l.color}" data-to="${counts.get(l.id)}" title="${esc(l.name)}: ${counts.get(l.id)}"></span>`).join('');
  };
  const sumCell = (g, c) => EXTRA_COLS.includes(c) ? `<span class="sumpill sumpill--tot col-${c}${total(g, c) === '–' ? ' is-empty' : ''}" data-key="${g.id}:${c}" data-v="${rawTotal(g, c)}">${sumTotal(g, c)}</span>`
    : c === 'date' ? `<span class="sumpill sumpill--none col-date"></span>` : `<span class="sumpill sumpill--bar col-${c}">${spread(g, c)}</span>`;
  const rawTotal = (g, c) => { const v = g.items.map(i => i[c]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : ''; };
  const total = (g, c) => { const v = g.items.map(i => i[c]).filter(x => x != null); return v.length ? fmtNum(v.reduce((a, b) => a + b, 0)) : '–'; };

  const tblStyle = g => { const o = S.colOrder; return `--wcols:${o.map(c => `var(--w-${c})`).join(' ')};${o.map((c, n) => `--c-${c}:${5 + n}`).join(';')};${dimStyle(g)}`; };

  // ---------- table width follows the text ----------
  // Each section's name and Status columns are as wide as their longest text; Cost and Number follow their figures. The widths are
  // CSS variables on the section, so a longer entry makes the columns ease wider (transition on grid-template-columns), not jump.
  const wide = matchMedia('(min-width: 701px)');
  const dims = new Map();                       // section id -> last widths, so a redraw can ease from them
  const probe = document.createElement('span'); probe.className = 'probe'; probe.setAttribute('aria-hidden', 'true'); wb.append(probe);
  const px = n => `${Math.round(n)}px`;
  const dimStyle = g => { const d = wide.matches && dims.get(g.id); return d ? Object.entries(d).map(([k, v]) => `${k}:${px(v)}`).join(';') + ';' : ''; };
  function textWidth(text, ref, upper) {
    if (ref) { const cs = getComputedStyle(ref); probe.style.font = cs.font; probe.style.letterSpacing = cs.letterSpacing; } else { probe.style.font = '400 16px var(--mono)'; probe.style.letterSpacing = '0'; }
    probe.style.textTransform = upper ? 'uppercase' : 'none';
    probe.textContent = text || '';
    return probe.getBoundingClientRect().width;
  }
  function calcDims(gEl, g) {
    const titleRef = gEl.querySelector('.group__name'), nameRef = gEl.querySelector('.name'), lblRef = gEl.querySelector('.lbl--status'), numRef = gEl.querySelector('.numin');
    const d = {};
    const forNames = Math.min(Math.max(240, Math.min(900, Number(look().nameMax) || 460)), Math.max(120, Math.ceil(Math.max(0, ...g.items.map(i => textWidth(i.name, nameRef)))) + 66));
    const forTitle = Math.ceil(textWidth(g.name || 'Section name', titleRef)) + 36 - 61;   // the bar spans the name column and a bit more; the count sits at its right end
    d['--dw-name'] = Math.min(620, Math.max(forNames, forTitle));
    const used = g.items.map(i => label('status', i.status)?.name).filter(Boolean);
    d['--w-status'] = Math.min(240, Math.max(112, Math.ceil(Math.max(0, ...used.map(n => textWidth(n, lblRef, true)))) + 28));
    for (const c of EXTRA_COLS) if (S.colOrder.includes(c)) d[`--w-${c}`] = Math.min(220, Math.max(c === 'cost' ? 96 : 88, Math.ceil(Math.max(textWidth('Total', numRef), ...g.items.map(i => textWidth(fmtNum(i[c]) || '', numRef)), textWidth(total(g, c), numRef))) + (c === 'cost' ? 52 : 36)));
    return d;
  }
  function applyDims(gEl, g) {
    if (!wide.matches || !g) return;
    const d = calcDims(gEl, g); dims.set(g.id, d);
    for (const k in d) gEl.style.setProperty(k, px(d[k]));
  }
  const fitGroupOf = el => { const gEl = el.closest?.('.group'); const g = gEl && S.groups.find(x => x.id === gEl.dataset.g); if (g) applyDims(gEl, g); return gEl; };
  function updateSums(gEl) {
    const g = S.groups.find(x => x.id === gEl.dataset.g); if (!g) return;
    for (const c of EXTRA_COLS) { const el = gEl.querySelector(`.sumpill.col-${c}`); if (el) { el.innerHTML = sumTotal(g, c); el.classList.toggle('is-empty', total(g, c) === '–'); } }
  }
  // Long text that is cut off slides sideways while the pointer is over it, and slides back when it leaves.
  const slide = (el, to, done) => {
    cancelAnimationFrame(el._slide);
    const t0 = performance.now(), from = el.dataset.slide ? Number(el.dataset.slide) : 0, dist = Math.abs(to - from);
    const dur = Math.max(350, Math.min(4200, dist * 16));
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const v = from + (to - from) * e; el.dataset.slide = v;
      if (el.matches('input')) el.scrollLeft = v; else el.style.transform = `translateX(${-v}px)`;
      if (k < 1) el._slide = requestAnimationFrame(step); else done?.();
    };
    el._slide = requestAnimationFrame(step);
  };
  const SLIDE = 'input.name, input.group__name, input.add-input, input.numin, input.wb-title, .lbl__t';
  const slideFor = e => {
    const el = e.target.closest?.(SLIDE); if (!el) return null;
    const host = el.matches('.lbl__t') ? el.parentElement : el;
    return { el, host, over: Math.max(0, Math.ceil(el.matches('input') ? el.scrollWidth - el.clientWidth : el.scrollWidth - host.clientWidth)) };
  };
  shadow.addEventListener('mouseover', e => {
    const s = slideFor(e); if (!s || s.host.contains(e.relatedTarget) || (s.el.matches('input') && shadow.activeElement === s.el)) return;
    clearTimeout(s.el._wait);
    s.el._wait = setTimeout(() => {                       // a short pause, so sweeping the pointer across rows doesn't set everything moving
      const now = slideFor({ target: s.el }); if (!now || now.over <= 2) return;
      s.el.classList.add('is-sliding');
      slide(s.el, now.over);
    }, 220);
  });
  shadow.addEventListener('mouseout', e => {
    const s = slideFor(e); if (!s || s.host.contains(e.relatedTarget)) return;
    clearTimeout(s.el._wait);
    if (s.el.dataset.slide && Number(s.el.dataset.slide) !== 0) slide(s.el, 0, () => s.el.classList.remove('is-sliding'));
    else s.el.classList.remove('is-sliding');
  });
  // The add box folds back into the circle when it is left empty.
  shadow.addEventListener('focusout', e => {
    const t = e.target;
    if (!t.matches?.('.row--sum .add-input')) return;
    if (t.value.trim()) return;
    t.closest('.row--sum')?.classList.remove('is-adding'); t.tabIndex = -1;
  });
  shadow.addEventListener('focusin', e => {
    const t = e.target;
    if (t.matches?.('input.numin')) { const { i } = findItem(t.dataset.id); t.value = i?.[t.dataset.field] == null ? '' : String(i[t.dataset.field]); }
    if (t.matches?.(SLIDE)) { clearTimeout(t._wait); cancelAnimationFrame(t._slide); t.dataset.slide = ''; t.classList.remove('is-sliding'); if (!t.matches('input')) t.style.transform = ''; }
  });

  function groupHtml(g) {
    const shown = g.items.filter(matches);
    const allSel = shown.length && shown.every(i => sel.has(i.id));
    const n = g.items.length;
    const countText = flt.size ? `${shown.length}/${n}` : `${n}`;
    const sum = `<div class="row row--sum"><span class="addcell"><button class="addbtn" data-act="addopen" data-g="${g.id}" aria-label="Add a task to ${esc(g.name)}" title="Add a task">${icon('plus', 16)}</button><input class="add-input" data-field="add" data-g="${g.id}" placeholder="Add here" aria-label="Add task to ${esc(g.name)}" tabindex="-1"></span>${S.colOrder.map(c => sumCell(g, c)).join('')}</div>`;
    return `<section class="group${g.collapsed ? ' is-collapsed' : ''}" style="--g:${g.color};${tblStyle(g)}" data-g="${g.id}">
    <div class="scroll"><div class="tbl">
      <div class="row row--ghead">
        <button class="group__chev" data-act="collapse" data-g="${g.id}" aria-expanded="${!g.collapsed}" aria-label="Collapse group">${g.collapsed ? icon('chevron-right', 18) : icon('chevron-down', 18)}</button>
        <div class="group__bar">
          <input class="group__name" data-field="gname" data-g="${g.id}" value="${esc(g.name)}" placeholder="Section name" aria-label="Section name">
          <span class="group__count">${countText} ${n === 1 ? 'task' : 'tasks'}</span>
          <button class="group__del" data-act="gdel" data-g="${g.id}" aria-label="Delete section" title="Delete section">${icon('x', 14)}</button>
        </div>
        <div class="group__mid"></div>
        ${isPhone() ? '' : `<div class="group__tools"><button class="group__plus" data-act="colmenu" data-g="${g.id}" aria-haspopup="true" aria-label="Add a column" title="Add a column">${icon('plus', 22)}</button><button class="group__ai" data-act="ai" data-g="${g.id}" aria-label="Plan this section with AI" title="Plan with AI">${icon('ai-chat', 22)}</button></div>`}
      </div>
      ${g.collapsed ? '' : `
      <div class="row row--head">
        <span class="spine"></span>
        <label class="cb"><input type="checkbox" data-act="selall" data-g="${g.id}" ${allSel ? 'checked' : ''} aria-label="Select all in group"></label>
      </div>
      <div class="row row--colhead">${S.colOrder.map(c => `<span class="ch col-${c}" draggable="true" data-col="${c}" title="Drag to move the ${COL_NAMES[c]} column" aria-label="Move the ${COL_NAMES[c]} column">${icon('grip', 16)}</span>`).join('')}</div>
      ${shown.map(i => rowHtml(g, i)).join('')}
      <div class="row row--add"><span class="addplus">${icon('plus', 16)}</span><input class="add-input" data-field="add" data-g="${g.id}" placeholder="Add here" aria-label="Add task to ${esc(g.name)}"></div>
      ${sum}`}
    </div></div>
  </section>`;
  }

  // New sections get their widths at once; sections that were already there ease from their old widths to the new ones.
  function fitSections() {
    if (!wide.matches || view !== 'list') return;
    const els = [...sheet.querySelectorAll('.group')], fresh = els.filter(el => !dims.has(el.dataset.g));
    sheet.classList.add('nofit');
    for (const el of fresh) applyDims(el, S.groups.find(x => x.id === el.dataset.g));
    void sheet.offsetWidth; sheet.classList.remove('nofit'); void sheet.offsetWidth;
    for (const el of els) if (!fresh.includes(el)) applyDims(el, S.groups.find(x => x.id === el.dataset.g));
  }

  const addBox = gid => sheet.querySelector(`${wide.matches ? '.row--sum ' : '.row--add '}.add-input[data-g="${gid}"]`);
  // After a redraw: bars grow or shrink to their new shares, and totals count to their new figure.
  function easeSummaries() {
    void sheet.offsetWidth;
    sheet.querySelectorAll('.seg-b[data-to]').forEach(el => { el.style.flex = el.dataset.to; });
    sheet.querySelectorAll('.sumpill--tot[data-key]').forEach(el => {
      const key = el.dataset.key, to = el.dataset.v === '' ? null : Number(el.dataset.v), from = totPrev.get(key);
      totPrev.set(key, to);
      if (from == null || to == null || from === to) return;
      const cur = key.endsWith(':cost') ? '<i class="cur">$</i>' : '', t0 = performance.now();
      const step = now => { const k = Math.min(1, (now - t0) / 450), e = 1 - Math.pow(1 - k, 3); el.innerHTML = cur + fmtNum(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }

  function render(focus) {
    const scrollTop = screen.scrollTop;
    sheet.innerHTML = `
    <header class="wb-head"><input class="wb-title" data-field="title" value="${esc(S.title)}" placeholder="Untitled tasks" aria-label="Tasks name"><span class="wb-saved" id="saved" data-s="${dirty ? 'Saving…' : 'Saved'}">${dirty ? 'Saving…' : 'Saved'}</span>${toolsHtml()}</header>
    ${view === 'cal' ? calHtml() : S.groups.length ? S.groups.map(groupHtml).join('') : `<div class="empty">${art('bench', 6)}<b>No sections yet</b>Create a section to start listing work.</div>`}
    <button class="add-group" data-act="addgroup"><span class="add-group__plus">${icon('plus', 20)}</span><span class="add-group__txt">Create Section</span></button>
  `;
    screen.scrollTop = scrollTop;
    fitSections();
    easeSummaries();
    renderBulk();
    if (focus) { const el = typeof focus === 'function' ? focus() : sheet.querySelector(focus); if (el) { el.closest('.row--sum')?.classList.add('is-adding'); el.tabIndex = 0; el.focus(); } }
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
    el.classList.toggle('pop--labels', !!edit); el.classList.toggle('pop--pick', !edit);
    if (!edit) el.style.setProperty('--pcols', String(Math.max(1, Math.min(3, Math.ceil((ls.length + 1) / 6)))));
    if (edit) el.style.setProperty('--lcols', String(Math.max(1, Math.min(3, Math.ceil((ls.length + 1) / 6)))));
    el.innerHTML = edit ? `
    <div class="pop__list">
      ${ls.map(l => `<div class="edit-row"><span class="swbox" style="--c:${l.color}"><input type="color" class="sw" value="${hex6(l.color)}" data-field="lcolor" data-lid="${l.id}" aria-label="Colour of ${esc(l.name)}" title="Pick any colour"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2a2 2 0 0 0 2.8 0Z"/><path d="m5 2 5 5"/><path d="M2 13h15"/><path d="M22 20a2 2 0 1 1-4 0c0-1.6 2-3.4 2-3.4s2 1.8 2 3.4Z"/></svg></span><input value="${esc(l.name)}" data-field="lname" data-lid="${l.id}" aria-label="Label name"><button class="more" data-act="lmore" aria-label="Label options" title="Options">${icon('more', 16)}</button><div class="lmenu"><button data-act="ldel" data-lid="${l.id}">${icon('trash', 14)}Delete label</button></div></div>`).join('')}
      <button class="pop__new" data-act="lnew">+ New label</button>
    </div>
    <div class="pop__foot"><button class="pop__btn" data-act="ldone">Apply</button></div>` : `
    <div class="pop__list">
      ${ls.map(l => `<button class="chip${i && i[col] === l.id ? ' is-on' : ''}" style="--c:${l.color};--fgc:${lum(l.color) > .5 ? '#111' : '#fff'}" data-act="set" data-lid="${l.id}">${esc(l.name)}</button>`).join('')}
      <button class="chip chip--blank${i && !i[col] ? ' is-on' : ''}" style="--c:var(--blank)" data-act="set" data-lid="" aria-label="No label"></button>
    </div>
    <div class="pop__foot"><button class="pop__btn" data-act="ledit">${icon('edit', 14)}Edit labels</button></div>`;
    wb.appendChild(el);
    place(el, anchor);
    (el.querySelector(edit ? 'input' : '.chip.is-on') || el.querySelector('button'))?.focus({ preventScroll: true });
  }

  // ---------- the + button: add or take away the optional Cost and Number columns ----------
  function openColMenu(anchor, gid, keep = false) {
    closePop();
    pop = { kind: 'cols', anchor, gid };
    const el = document.createElement('div');
    el.className = 'pop pop--cols' + (keep ? ' instant' : '');
    el.setAttribute('role', 'menu'); el.setAttribute('aria-label', 'Columns');
    el.innerHTML = `<div class="pop__list">${EXTRA_COLS.map(c => { const on = S.colOrder.includes(c); return `<button class="colopt${on ? ' is-on' : ''}" role="menuitemcheckbox" aria-checked="${on}" data-act="coltoggle" data-col="${c}"><span class="colopt__box">${on ? '✓' : ''}</span>${COL_NAMES[c]}</button>`; }).join('')}</div>`;
    wb.appendChild(el);
    place(el, anchor);
    el.querySelector('button')?.focus({ preventScroll: true });
  }

  // ---------- date picker: pick a start and an end, with a trail that follows the pointer ----------
  const plural = n => `${n} ${n === 1 ? 'day' : 'days'}`;
  function dateSpan() {
    const { i } = findItem(pop.itemId);
    if (pop.a) { const e = pop.hover || pop.a; return pop.a <= e ? [pop.a, e] : [e, pop.a]; }
    return i?.date ? [i.date, i.date] : null;
  }
  function paintDate() {
    const el = $('.pop--date'); if (!el) return;
    const sp = dateSpan();
    el.querySelectorAll('.dp-day').forEach(btn => {
      const d = btn.dataset.d, inside = !!sp && d >= sp[0] && d <= sp[1];
      btn.classList.toggle('in-range', inside && sp[0] !== sp[1]);
      btn.classList.toggle('is-start', inside && d === sp[0]);
      btn.classList.toggle('is-end', inside && d === sp[1]);
    });
    const note = el.querySelector('.dp-note');
    if (sp) note.innerHTML = `<span>Deadline ${fmtDate(sp[1])}</span>`;
    else note.innerHTML = '<span>Pick a deadline</span>';
  }
  function openDatePop(itemId, anchor, ym, keep = false, a = null) {
    $('.pop')?.remove();
    const { i } = findItem(itemId); if (!i) return;
    const base = ym || (i.date ? { y: +i.date.slice(0, 4), m: +i.date.slice(5, 7) - 1 } : { y: now0.getFullYear(), m: now0.getMonth() });
    pop = { kind: 'date', itemId, anchor, a, hover: null, ...base };
    const { y, m } = base, off = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate(), today = localDay();
    const title = new Date(y, m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const wd = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => `<span>${d}</span>`).join('');
    let cells = '';
    for (let n = 0; n < off; n++) cells += '<span></span>';
    for (let d = 1; d <= days; d++) {
      const date = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells += `<button class="dp-day${date === today ? ' is-today' : ''}" data-act="dpick" data-d="${date}">${d}</button>`;
    }
    const el = document.createElement('div');
    el.className = 'pop pop--date' + (keep ? ' instant' : '');
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Pick a date');
    el.innerHTML = `<div class="dp-head"><button class="dp-nav" data-act="dprev" aria-label="Previous month">${icon('chevron-down', 16)}</button><b>${title}</b><button class="dp-nav dp-next" data-act="dnext" aria-label="Next month">${icon('chevron-down', 16)}</button></div>
      <div class="dp-grid dp-wd">${wd}</div><div class="dp-grid dp-days">${cells}</div>
      <div class="dp-note" aria-live="polite"></div>
      <div class="dp-foot"><button class="pop__btn" data-act="dtoday">Today</button>${i.date ? '<button class="pop__btn" data-act="dclear">Clear</button>' : ''}</div>`;
    wb.appendChild(el);
    paintDate();
    place(el, anchor);
    (el.querySelector('.is-end') || el.querySelector('.is-today') || el.querySelector('.dp-day'))?.focus({ preventScroll: true });
  }

  // ---------- AI planner: ask for a list, press Insert, the lines become tasks ----------
  // The model answers in up to two parts, both optional: a short reply to the question, then a "TASKS:" block with
  // one line per task, "- Title :: description". The title becomes the task name, the description its notes.
  const AI_STYLE = 'You help plan work on a task board. Reply in up to two parts, and use only the parts that are needed. Part 1: if I asked a question, answer it in one or two plain sentences. Part 2: if a list of tasks would help, or I asked for one, write a line that says only TASKS: and then one bullet per task in the form "- Title :: description". The title is a short one-liner of 2 to 7 words (even shorter if I ask for a few words, longer only if I ask for it). The description is one plain sentence of context for that task: what it covers and why. No numbering, no headings, no bold, nothing after the list. If I only ask for a list, send only part 2.';
  const parseTasks = text => {
    const t = String(text || ''), m = t.match(/^\s*\**tasks:?\**\s*$/im);
    const lines = (m ? t.slice(m.index + m[0].length) : t).split('\n').map(l => l.trim());
    return lines.filter(l => /^([-*•]|\d+[.)])\s+/.test(l)).map(l => l.replace(/^([-*•]|\d+[.)])\s+/, '').replace(/^\[[ xX]\]\s*/, '').replace(/\*\*|__|`/g, '').trim())
      .map(l => { const k = l.indexOf('::'); return k > 0 ? { name: l.slice(0, k).trim(), notes: l.slice(k + 2).trim() } : { name: l, notes: '' }; })
      .filter(x => x.name).slice(0, 40).map(x => ({ name: x.name.length > 90 ? x.name.slice(0, 87) + '…' : x.name, notes: x.notes }));
  };
  const answerOf = text => { const t = String(text || ''), m = t.match(/^\s*\**tasks:?\**\s*$/im); return (m ? t.slice(0, m.index) : (parseTasks(t).length ? '' : t)).trim(); };
  const formatReply = text => {
    const ans = answerOf(text), tasks = parseTasks(text);
    return (ans ? markdown(ans) : '') + (tasks.length ? `<div class="cp-tasks"><div class="cp-tasks__h">Tasks to insert</div><ul>${tasks.map(x => `<li><b>${esc(x.name)}</b>${x.notes ? `<span>${esc(x.notes)}</span>` : ''}</li>`).join('')}</ul></div>` : '');
  };
  const boardText = () => `The task board "${S.title || 'Untitled'}". ${S.groups.length ? S.groups.map(g => `Section "${g.name}"${g.items.length ? ': ' + g.items.map(i => i.name || 'Untitled').join('; ') : ' (empty)'}`).join('. ') : 'It has no sections yet.'}`;
  function insertTasks(text) {
    const tasks = parseTasks(text); if (!tasks.length) return;
    let g = S.groups.find(x => x.id === aiGid) || S.groups[0];
    if (!g) { g = newGroup(0); S.groups.push(g); }
    g.collapsed = false; aiGid = g.id;
    tasks.forEach(x => { const it = newItem(x.name); it.notes = x.notes; g.items.push(it); });
    save(); render(); if (ai) ai.titleEl.textContent = `Adding to “${g.name}”`;
    toast(`Added ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'} to “${g.name}”`);
  }
  function closeAi() { ai?.destroy(); aiDock?.remove(); ai = aiDock = null; screen.classList.remove('ai-open'); }
  function openAi(gid) {
    const g = S.groups.find(x => x.id === gid) || S.groups[0]; aiGid = g?.id || null;
    if (!ai) {
      aiDock = document.createElement('div'); aiDock.className = 'wb-ai'; root.append(aiDock);
      ai = new ChatPanel({
        host, side: 'right', tab: 'Plan', title: 'Plan with AI', voiceList: [{ id: 'planner', name: 'Planner', style: AI_STYLE }],
        hint: 'Ask a question or for a list, like ten tasks to launch a podcast. Press Insert to add the tasks, with their descriptions as notes.', placeholder: 'Ask for a list of tasks…  (Enter sends)',
        getDoc: boardText, insertLabel: t => { const n = parseTasks(t).length; return n ? `Insert ${n} ${n === 1 ? 'task' : 'tasks'}` : null; },
        onInsert: insertTasks, onClose: closeAi,
      });
      ai.formatReply = formatReply;
      ai.el.querySelector('[aria-label="Move to the other side"]')?.remove();
      aiDock.append(ai.el);
      edgeResize(aiDock, { edge: 'left', key: 'benchroom.aiW', min: 300, max: 720 });
    }
    ai.titleEl.textContent = g ? `Adding to “${g.name}”` : 'Plan with AI';
    screen.classList.add('ai-open'); ai.focus();
  }

  function place(el, anchor) {
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight;
    let x = r.left + r.width / 2 - w / 2;
    x = Math.max(10, Math.min(innerWidth - w - 10, x));
    let y = r.bottom + 10, up = false;
    if (y + h > innerHeight - 10 && r.top - h - 10 > 10) { y = r.top - h - 10; up = true; }
    if (y + h > innerHeight - 10) y = Math.max(10, innerHeight - h - 10);   // never run off the bottom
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
    <aside class="drawer" role="dialog" aria-label="Task"><div class="drawer__grip" title="Drag to resize" aria-hidden="true"></div>
      <div class="drawer__head"><input class="drawer__name" data-field="name" data-id="${i.id}" value="${esc(i.name)}" aria-label="Task name"><button class="x" data-act="dclose" aria-label="Close">${icon('x', 14)}</button></div>
      <div class="drawer__meta">${lblBtn('status', i)}${lblBtn('priority', i)}</div>
      ${i.source && !isPhone() ? `<div class="drawer__src"><a href="#/canvas/${encodeURIComponent(i.source.canvasId)}">Open the canvas: ${esc(i.source.title || 'source')}</a></div>` : ''}
      <div class="drawer__body"><div class="embed-editor" data-notes></div></div>
      <div class="drawer__foot">Created ${new Date(i.createdAt).toLocaleString()}<br>Last edited ${new Date(i.updatedAt).toLocaleString()}</div>
    </aside>`;
    wb.appendChild(wrap);
    const dr = wrap.querySelector('.drawer'), saved = Number(localStorage.getItem(DRAWER_KEY));
    if (saved) dr.style.width = `min(${saved}px, 100%)`;
    wrap.querySelector('.drawer__grip').addEventListener('pointerdown', e => {
      e.preventDefault(); const grip = e.currentTarget; grip.setPointerCapture(e.pointerId); dr.classList.add('is-resizing');
      const move = ev => { const wdt = Math.max(360, Math.min(Math.round(innerWidth * .9), 1000, innerWidth - ev.clientX)); dr.style.width = `${wdt}px`; dr.dataset.w = wdt; };
      const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); dr.classList.remove('is-resizing'); if (dr.dataset.w) localStorage.setItem(DRAWER_KEY, dr.dataset.w); };
      grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up);
    });
    mountNotes(wrap.querySelector('[data-notes]'), i, instant);
  }
  async function mountNotes(el, i, instant) {
    try {
      if (!editorStyled) { shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, ...(await editorSheets())]; editorStyled = true; }
      if (drawerId !== i.id || !el.isConnected) return;
      const ed = await mountEditor(el, { value: i.notes, placeholder: 'Notes, links, next steps. Type / for headings, lists and checkboxes.', previews: true, onChange: md => {
        i.notes = md; touch(i); save();
        sheet.querySelector(`[data-act="open"][data-id="${i.id}"]`)?.classList.toggle('has', !!md.trim());
      } });
      if (drawerId !== i.id || !el.isConnected) { ed.destroy(); return; }
      notesEd = ed; if (!instant) ed.focus();
    } catch (e) { el.textContent = 'The editor didn’t load: ' + e.message; }
  }
  const DRAWER_KEY = 'benchroom.drawerWidth';
  function closeDrawer() { notesEd?.destroy(); notesEd = null; $('.drawer-wrap')?.remove(); drawerId = null; }
  function refreshDrawer() { if (drawerId) openDrawer(drawerId, true); }

  // ---------- actions ----------
  function addGroup() {
    const g = newGroup(S.groups.length);
    S.groups.push(g); save(); render(`[data-g="${g.id}"].group__name`);
    sheet.querySelector(`.group__name[data-g="${g.id}"]`)?.select();
  }

  // ---------- toolbar, filter, calendar ----------
  function toolsHtml() {
    const chips = col => `<div class="flt-sec"><span class="flt-h">${COLS[col]}</span><span class="flt-g">${chipList(col)}</span></div>`;
    const chipList = col => [...S.labels[col], { id: 'none', name: 'No label', color: 'var(--blank)' }].map(l => {
      const k = `${col}:${l.id}`;
      return `<button class="fchip${flt.has(k) ? ' is-on' : ''}" style="--c:${l.id === 'none' ? '#E7E7EA' : l.color};--fg:${l.id === 'none' || lum(l.color) > .5 ? '#111' : '#fff'}" data-act="flt" data-k="${k}" aria-pressed="${flt.has(k)}" title="${COLS[col]}: ${esc(l.name)}">${esc(l.name)}</button>`;
    }).join('');
    const open = S.groups.some(g => !g.collapsed);
    return `<div class="wb-tools">
      <div class="flt">
        <button class="tbtn flt-btn${flt.size ? ' has-on' : ''}" data-act="fltmenu" aria-haspopup="true" aria-expanded="${fltOpen}">${icon('filter', 14)}<span>Filter${flt.size ? ' · ' + flt.size : ''}</span>${icon('chevron-down', 14)}</button>
        ${fltOpen ? `<div class="flt-pop" role="dialog" aria-label="Filter tasks">${chips('status')}${chips('priority')}${flt.size ? '<button class="flt-clear" data-act="fltclear">Clear filters</button>' : ''}</div>` : ''}
      </div>
      ${view === 'list' && S.groups.length ? `<button class="tbtn" data-act="collapseall">${open ? 'Collapse all' : 'Expand all'}</button>` : ''}
      <div class="seg" role="group" aria-label="View"><button data-act="view" data-v="list" class="${view === 'list' ? 'on' : ''}">List</button><button data-act="view" data-v="cal" class="${view === 'cal' ? 'on' : ''}">Calendar</button></div>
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
      cells += `<div class="cal-day${date === today ? ' is-today' : ''}" data-date="${date}"><span class="cal-n">${d}</span>${list.map(chip).join('')}${list.length > 3 ? `<span class="cal-more">+${list.length - 3} more</span>` : ''}</div>`;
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
  function clearDrag() { dragId = null; dragCol = null; $$('.is-dragging,.drop-before,.drop-after,.drop-into,.is-over').forEach(e => e.classList.remove('is-dragging', 'drop-before', 'drop-after', 'drop-into', 'is-over')); }
  const colOf = e => { const n = e.composedPath().find(x => x.classList && ALL_COLS.some(c => x.classList.contains('col-' + c))); return n ? { el: n, col: ALL_COLS.find(c => n.classList.contains('col-' + c)) } : null; };
  function onDragStart(e) {
    const ch = e.composedPath()[0]?.closest?.('.ch[data-col]');
    if (ch) { dragCol = ch.dataset.col; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'col:' + dragCol); $$(`.ch[data-col="${dragCol}"]`).forEach(x => x.classList.add('is-dragging')); return; }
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
    if (dragCol) {
      const c = colOf(e); if (!c || c.col === dragCol) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      const r = c.el.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2;
      $$('.ch.drop-before,.ch.drop-after').forEach(x => x.classList.remove('drop-before', 'drop-after'));
      $$(`.ch[data-col="${c.col}"]`).forEach(x => x.classList.add(after ? 'drop-after' : 'drop-before'));
      return;
    }
    if (!dragId) return;
    const t = dropTarget(e); if (!t) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    $$('.drop-before,.drop-after,.drop-into,.is-over').forEach(x => x.classList.remove('drop-before', 'drop-after', 'drop-into', 'is-over'));
    t.el.classList.add(t.kind === 'row' ? (t.after ? 'drop-after' : 'drop-before') : t.kind === 'group' ? 'drop-into' : 'is-over');
  }
  function onDrop(e) {
    if (dragCol) {
      const c = colOf(e), moving = dragCol, r = c?.el.getBoundingClientRect(), after = !!(c && r && e.clientX > r.left + r.width / 2);
      clearDrag();
      if (!c || c.col === moving) return;
      e.preventDefault();
      const o = S.colOrder.filter(x => x !== moving), at = o.indexOf(c.col) + (after ? 1 : 0);
      o.splice(at, 0, moving); S.colOrder = o; save(); render(); return;
    }
    if (!dragId) return;
    const t = dropTarget(e); const id = dragId; clearDrag();
    if (!t) return;
    e.preventDefault();
    const { g: from, i } = findItem(id); if (!i) return;
    if (t.kind === 'day') { i.date = t.date; if (i.start && i.start >= i.date) i.start = null; touch(i); save(); render(); return; }
    from.items = from.items.filter(x => x !== i);
    let to, idx;
    if (t.kind === 'row') { to = findItem(t.id).g; idx = to.items.findIndex(x => x.id === t.id) + (t.after ? 1 : 0); }
    else { to = S.groups.find(x => x.id === t.gid); idx = to.items.length; }
    to.items.splice(idx, 0, i); touch(i); save(); render();
  }

  function onClick(e) {
    const t = e.target.closest?.('[data-act]');
    if (pop && !e.target.closest?.('.pop') && !(t && (t.dataset.act === 'pick' || t.dataset.act === 'colmenu'))) closePop();
    if (fltOpen && !e.target.closest?.('.flt')) { fltOpen = false; render(); }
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
      case 'lmore': { const row = t.closest('.edit-row'), was = row.classList.contains('is-menu'); row.parentElement.querySelectorAll('.edit-row.is-menu').forEach(r => r.classList.remove('is-menu')); if (!was) row.classList.add('is-menu'); break; }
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
      case 'addtask': { if (g.collapsed) { g.collapsed = false; save(); } render(() => addBox(g.id)); break; }
      case 'collapseall': { const open = S.groups.some(x => !x.collapsed); S.groups.forEach(x => { x.collapsed = open; }); save(); render(); break; }
      case 'view': view = t.dataset.v; render(); break;
      case 'flt': { const k = t.dataset.k; flt.has(k) ? flt.delete(k) : flt.add(k); render(); break; }
      case 'fltclear': flt.clear(); render(); break;
      case 'fltmenu': fltOpen = !fltOpen; render(); break;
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
        openDatePop(id, t); break;
      }
      case 'dprev': case 'dnext': {
        const d = new Date(pop.y, pop.m + (a === 'dnext' ? 1 : -1), 1);
        openDatePop(pop.itemId, pop.anchor, { y: d.getFullYear(), m: d.getMonth() }, true, pop.a); break;
      }
      case 'dpick': {
        const { i } = findItem(pop.itemId); if (!i) break;
        const d = t.dataset.d;
        i.date = d; i.start = null;
        touch(i); save(); closePop(); render(); break;
      }
      case 'dtoday': case 'dclear': {
        const { i } = findItem(pop.itemId); if (!i) break;
        i.date = a === 'dclear' ? null : localDay(); i.start = null;
        touch(i); save(); closePop(); render(); break;
      }
      case 'addopen': { const row = t.closest('.row--sum'), inp = row?.querySelector('.add-input'); if (!inp) break; row.classList.add('is-adding'); inp.tabIndex = 0; inp.focus(); break; }
      case 'colmenu': { if (pop?.kind === 'cols') closePop(); else openColMenu(t, gid); break; }
      case 'coltoggle': {
        const c = t.dataset.col, at = pop.gid;
        S.colOrder = S.colOrder.includes(c) ? S.colOrder.filter(x => x !== c) : [...S.colOrder, c];
        save(); closePop(); render();
        const btn = sheet.querySelector(`.group[data-g="${at}"] [data-act="colmenu"]`); if (btn) openColMenu(btn, at, true);
        break;
      }
      case 'ai': openAi(gid); break;
      case 'cleardate': { const { i } = findItem(id); i.date = null; i.start = null; touch(i); save(); render(); break; }
    }
  }

  function onInput(e) {
    const t = e.target, f = t.dataset?.field;
    if (!f) return;
    if (f === 'title') {
      S.title = t.value; save();
      const c = sheet.querySelector('.wb-crumb b'); if (c) c.textContent = `${t.value || 'Untitled'}.workbench`;
      document.title = `${t.value || 'Untitled'} — Open Benchroom`;
    } else if (f === 'gname') { S.groups.find(g => g.id === t.dataset.g).name = t.value; save(); fitGroupOf(t); }
    else if (f === 'add') { const gEl = t.closest('.group'); if (gEl) gEl.style.setProperty('--add-w', px(Math.min(360, Math.max(160, textWidth(t.value || t.placeholder, t) + 44)))); }
    else if (f === 'name' || f === 'notes') {
      const { i } = findItem(t.dataset.id); if (!i) return;
      i[f] = t.value; touch(i); save();
      if (f === 'name') { $$(`.name[data-id="${i.id}"]`).forEach(x => { if (x !== t) x.value = t.value; }); fitGroupOf(t); }
      if (f === 'notes') sheet.querySelector(`[data-act="open"][data-id="${i.id}"]`)?.classList.toggle('has', !!t.value);
    } else if (f === 'cost' || f === 'number') {
      const { i } = findItem(t.dataset.id); if (!i) return;
      i[f] = parseNum(t.value); touch(i); save();
      t.closest('.numwrap')?.classList.toggle('is-empty', i[f] == null);
      const gEl = fitGroupOf(t); if (gEl) updateSums(gEl);
    } else if (f === 'lcolor') {
      const l = S.labels[pop.col].find(x => x.id === t.dataset.lid); if (!l) return;
      l.color = t.value; save();
    } else if (f === 'lname') { const l = S.labels[pop.col].find(x => x.id === t.dataset.lid); l.name = t.value; save(); }
  }

  function onChange(e) {
    const t = e.target;
    if (t.dataset?.field === 'cost' || t.dataset?.field === 'number') { const { i } = findItem(t.dataset.id); t.value = fmtNum(i?.[t.dataset.field]); fitGroupOf(t); return; }
    if (t.dataset?.field === 'date') { const { i } = findItem(t.dataset.id); i.date = t.value || null; touch(i); save(); render(); }
  }

  function onKey(e) {
    const t = e.composedPath()[0];
    if (e.key === 'Escape') {
      if (t?.matches?.('.add-input')) { t.value = ''; t.blur(); return; }
      if (fltOpen) { fltOpen = false; render(); } else if (pop) { const a = pop.anchor; closePop(); a?.focus(); } else if (drawerId) { closeDrawer(); render(); }
      return;
    }
    if (e.key !== 'Enter' || e.isComposing || !t?.dataset) return;
    if (t.dataset.field === 'add') {
      const name = t.value.trim(); if (!name) return;
      const g = S.groups.find(x => x.id === t.dataset.g);
      g.items.push(newItem(name));
      save(); render(() => addBox(g.id));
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
  shadow.addEventListener('mouseover', e => {
    if (pop?.kind !== 'date') return;
    const day = e.target.closest?.('.dp-day'), d = day ? day.dataset.d : null;
    if (d !== pop.hover) { pop.hover = d; paintDate(); }
  });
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
    closeAi();
    flush(); // best effort: the write continues after this screen is gone
  };
  cleanup.onHide = () => { closePop(); flush(); };
  return cleanup;
}
