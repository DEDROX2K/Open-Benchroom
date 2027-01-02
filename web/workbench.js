// Workbench screen (#/workbench/<driveFileId>): groups of tasks with Status / Priority labels and a date.
// Ported from the AirPaste prototype. It draws inside a shadow root with workbench.css so its class names can't
// clash with the rest of the app. Saves to Drive 400 ms after the last change, and flushes when you leave.
import { play, tune } from './sound.js';
import { sign } from './currency.js';
import { clip } from './icon-life.js';
import * as drive from './drive.js';
import { keep, sent, recover } from './unsent.js';
import { confirmDialog } from './dialog.js';
import { art } from './pixelart.js';
import * as auth from './auth.js';
import { look } from './look.js';
import { esc, toast, menu, icon, markdown, edgeResize, vanish, screenTitle } from './ui.js';
import { priorityBadge } from './priority-badges.js';
import { colorPicker } from './colorpicker.js';
import { ICONS } from './icons.js';
import { cleanTitle, fileName } from './files.js';
import { openFileMenu, fileItems } from './file-menu.js';
import { download } from './page-tools.js';
import { noteWorkbench, dueCount } from './notify.js';
import { localDay } from './due.js';
import { isPhone, noAi } from './device.js';
import { ChatPanel } from './doc-chat.js';
import { mountWriter } from './writer.js';
import { carry } from './carry.js';
import { createCalendar, createMonth } from './calendar-view.js';
import { pointAt, stopPointing } from './spot.js';
import { themeSheet } from './theme.js';
import { createTimePicker, timeLabel } from './time-picker.js';
import { BLEEPS } from './bleeps.js';
import { SHUT, BEAT, still as calm } from './game.js';
import { leftEmpty } from './rows.js';
import { pageSheets } from './sheets.js';
import {
  PALETTE, GROUP_COLORS, COLS, uid, iso, normalizeWorkbench, newGroup, newItem, builtinLevel, doneId, isLate, fmtDate, dateRange, COL_NAMES, ALL_COLS, EXTRA_COLS, progressOf, groupProgress, parseNum, fmtNum, daysBetween, fmtSpan, toCsv, stampDone, doneSet, pastedTasks, subsOf } from './workbench-model.js';

// a task's description, the user's own drawing (2026-12-29): slim lines while there is none, heavier once written
const lines = (cls, y, h) => `<g class="${cls}">${y.map((v, n) => `<rect y="${v}" width="${n < 2 ? 16 : 10.5}" height="${h}"/>`).join('')}</g>`;
const DESC_ICON = `<svg class="desc-ic" viewBox="0 0 16 9" width="16" height="9" fill="currentColor" aria-hidden="true">${lines('desc-none', [.5, 3.9, 7.3], 1.2)}${lines('desc-some', [0, 3.5, 7], 2)}</svg>`;


// The stylesheet is fetched once and adopted by the shadow root, so the screen never shows unstyled for a moment.
let cssPromise = null;
const sheetCss = () => cssPromise ??= Promise.all(['icons.css', 'ds.css', 'colorpicker.css', 'workbench.css', 'tasks-custom.css', 'calendar-view.css', 'time-picker.css'].map(f => fetch(f).then(r => r.text()))).then(t => { const c = new CSSStyleSheet(); c.replaceSync(t.join('\n')); return themeSheet(c); });

// `embed` puts the same table inside another file (a plan): { state, save(state), drag: { move(x, y, task), drop(x, y, task), leave() }, changed(),
// filter(task) for what is on show, added(task) for a task made here }. It is always drawn Small there.
// The tasks then live in that file: nothing is read or written here, and they stay out of reminders.
export async function renderWorkbench(root, host, fileId, embed = null) {
  const screen = document.createElement('div');
  screen.className = embed ? 'screen wb-embed' : 'screen';
  root.append(screen);
  screen.chatCtx = { kind: 'tasks', fileId, getDoc: () => `The task list "${S.title}", as CSV:\n${toCsv(S)}`,
    // ticked tasks are what the chat talks about
    selection: () => (S?.groups || []).flatMap(g => g.items.filter(i => sel.has(i.id)).map(i => `Task "${i.name || 'Untitled'}" in section "${g.name}"${i.notes ? `: ${i.notes}` : ''}`)).join('\n'),
    tasks: { insert: tasks => addTasks(tasks), over: (x, y) => dropAt(x, y, true), drop: (tasks, x, y) => { const to = dropAt(x, y); if (to) addTasks(tasks, to.gid, to.before); return !!to; } } };

  let S, meta;
  try {
    [meta, S] = embed ? [{ name: '' }, embed.state] : await Promise.all([drive.getFile(fileId), drive.readFile(fileId).then(normalizeWorkbench), sheetCss()]);
  } catch (e) {
    if (e instanceof auth.AuthError) return;
    const msg = e.status === 404 ? 'These tasks don’t exist any more.' : `Couldn’t open these tasks: ${e.message}`;
    screen.innerHTML = `<div class="placeholder"><h2>Tasks not found</h2><p>${esc(msg)}</p><a href="#/">Back to home</a></div>`;
    return;
  }
  // writing that never reached Drive comes back
  let unsaved = false;
  if (!embed) {
    const got = await recover(drive, fileId, meta, S).catch(() => null);
    if (got?.mine) { S = normalizeWorkbench(got.json); unsaved = true; toast('Your unsaved changes are back.'); }
    else if (got?.copied) toast(`This list changed somewhere else. Your unsaved version is kept as “${got.copied}”.`);
  }
  if (!embed) screenTitle('workbench', fileId, S.title || 'Untitled');
  const finished = doneSet(S); // so a task's finish time is noted when it becomes done, not for old ones

  const shadow = screen.attachShadow({ mode: 'open' });
  shadow.adoptedStyleSheets = [await sheetCss()];
  shadow.innerHTML = `<div class="wb-root${embed ? ' is-embed' : ''}"><div class="app"><main class="sheet" id="sheet"></main></div></div>`;
  const wb = shadow.querySelector('.wb-root');
  const dock = document.createElement('div');
  dock.className = 'wb-dock';
  dock.innerHTML = `<label class="wb-dock__find"><span class="wb-dock__ic">${icon('search', 24)}</span><input type="search" data-field="dockfind" placeholder="Quick find" aria-label="Find a task" enterkeyhint="search" autocomplete="off"></label>
    <button class="wb-dock__btn wb-dock__flt" data-act="fltmenu" aria-label="Filter" aria-haspopup="true">${icon('filter', 24)}</button>
    <button class="wb-dock__btn wb-dock__fold" data-act="collapseall"></button>
    <button class="wb-dock__btn" data-act="addgroup" aria-label="New section" title="New section">${icon('plus', 24)}</button>
    <button class="wb-dock__btn" data-act="undo" aria-label="Undo" title="Undo">${icon('undo', 24)}</button>`;
  wb.append(dock);
  // the entrance is built element by element from app.js, once, not on every redraw
  const sheet = shadow.getElementById('sheet');

  let sel = new Set();
  let justAdded = null;          // id of the task just added, so the redraw can show where it went
  let view = 'list';                 // 'list' or 'cal'
  let fltOpen = false;               // the Filter dropdown
  const flt = new Set();             // active label filters, like 'status:st_work' or 'priority:none'
  let ai = null, aiDock = null, aiGid = null;   // the AI planner panel and the section it adds to
  let pop = null;          // { col, itemId, edit, anchor }
  let drawerId = null, notesEd = null;
  let saveT = 0, dirty = false, gone = false, writing = Promise.resolve();
  let seenHash = meta.md5Checksum || '', sending = 0; // what Drive held when we last read or wrote it
  let findOpen = false, query = '';
  let fileTitle = meta.name.replace(/\.workbench$/, '');
  const $ = s => shadow.querySelector(s);
  const $$ = s => shadow.querySelectorAll(s);
  const setSaved = text => {
    const el = shadow.getElementById('saved'); if (!el || el.dataset.s === text) return;
    el.dataset.s = el.title = text;
    el.innerHTML = text === 'Saved' ? clip('saved-thumbs-up', { size: 14 }) : text === 'Saving…' ? clip('saving', { size: 14, loop: true }) : esc(text);
    if (text === 'Saved') setTimeout(() => { if (el.dataset.s === 'Saved') el.innerHTML = ''; }, 1600);
  };

  // ---------- undo ----------
  // every change keeps the list as it was before it (Ctrl+Z, Ctrl+Y, and the button in the phone's bar)
  const past = [], future = [];
  // The pages of this list (bottom right): every section says which page it is on, so reminders, the calendar and
  // exports still see every task. A section without a number is on the first.
  const PAGE_KEY = `benchroom.wbpage.${fileId}`;
  let page = embed ? 0 : Number(localStorage.getItem(PAGE_KEY)) || 0, pager = null;
  const onPage = g => (g.page || 0) === page;
  const pageGroups = () => S.groups.filter(onPage);
  const freshGroup = () => ({ ...newGroup(S.groups.length), ...(page ? { page } : {}) });
  function turnPage(i) {
    page = Math.max(0, Math.min((S.pages || 1) - 1, i));
    localStorage.setItem(PAGE_KEY, page);
    sel.clear(); closePop(); render();
  }
  function addPage() {
    S.pages = (S.pages || 1) + 1; page = S.pages - 1;
    S.groups.push(freshGroup()); save(); turnPage(page);
  }
  function renamePage(i, name) {
    const names = Array.from({ length: S.pages || 1 }, (_, n) => S.pageNames?.[n] || '');
    names[i] = name; S.pageNames = names; save();
  }
  function removePage(i) {
    const before = S.groups.slice(), count = S.pages || 1, names = S.pageNames?.slice();
    S.pageNames?.splice(i, 1);
    S.groups = S.groups.filter(g => (g.page || 0) !== i).map(g => ((g.page || 0) > i ? { ...g, page: g.page - 1 } : g));
    S.pages = count - 1; save(); turnPage(page > i ? page - 1 : page);
    toast('Page deleted', { label: 'Undo', run: () => { S.groups = before; S.pages = count; S.pageNames = names; save(); turnPage(i); } });
  }
  const snap = () => JSON.stringify({ groups: S.groups, labels: S.labels, pages: S.pages, pageNames: S.pageNames });
  let last = snap(), lastAt = 0; // the list as it was opened is the first thing to go back to
  const unfolded = s => s.replace(/"collapsed":(true|false)/g, '');
  function remember() {
    const now = snap();
    if (now === last) return;
    const typing = Date.now() - lastAt < 800 && shadow.activeElement?.matches?.('input:not([type=checkbox]), textarea'); // a word being typed is one step
    if (unfolded(now) !== unfolded(last) && !typing) { past.push(last); if (past.length > 100) past.shift(); future.length = 0; }
    last = now; lastAt = Date.now();
  }
  function step(from, to, said) {
    if (!from.length) return toast(`Nothing to ${said}.`);
    to.push(snap()); last = from.pop(); lastAt = 0;
    const was = JSON.parse(last);
    const old = document.getElementById('toast'); if (old) old.hidden = true; // its own Undo would now put things back twice
    S.groups = was.groups; S.labels = was.labels; S.pages = was.pages; S.pageNames = was.pageNames; sel.clear(); closePop(); play('undo');
    save(); render(); refreshDrawer();
  }
  const undo = () => step(past, future, 'undo');
  const redo = () => step(future, past, 'redo');

  // ---------- saving ----------
  function save() {
    remember();
    dirty = true;
    if (embed) queueMicrotask(() => embed.changed?.());
    setSaved('Saving…');
    clearTimeout(saveT);
    saveT = setTimeout(flush, 400);
  }
  function flush() {
    clearTimeout(saveT);
    if (!dirty || gone) return writing;
    dirty = false;
    stampDone(S, finished);
    if (embed) { dirty = false; embed.save(S); setSaved('Saved'); return writing; }
    const snapshot = JSON.stringify(S);
    const title = cleanTitle(S.title);
    sending++;
    keep(fileId, JSON.parse(snapshot), seenHash);
    writing = writing.then(async () => {
      try {
        seenHash = (await drive.writeFile(fileId, JSON.parse(snapshot)))?.md5Checksum || '';
        sent(fileId, JSON.parse(snapshot), seenHash);
        noteWorkbench(fileId, S);
        if (title !== fileTitle) { await drive.renameFile(fileId, `${title}.workbench`); fileTitle = title; }
        setSaved(dirty ? 'Saving…' : 'Saved');
      } catch (e) {
        dirty = true;
        setSaved('Not saved');
        if (!(e instanceof auth.AuthError)) toast(`Couldn’t save the tasks: ${e.message}`);
      } finally { sending--; }
    });
    return writing;
  }

  // ---------- helpers ----------
  function findItem(id) { for (const g of S.groups) { const i = g.items.find(x => x.id === id); if (i) return { g, i }; } return {}; }
  const label = (col, id) => S.labels[col].find(l => l.id === id) || null;
  const touch = i => { i.updatedAt = iso(); };
  const matches = i => {
    if (embed?.filter && !embed.filter(i)) return false;
    if (query && !`${i.name}\n${i.notes}`.toLowerCase().includes(query.toLowerCase())) return false;
    for (const col of ['status', 'label', 'priority']) {
      const on = [...flt].filter(k => k.startsWith(`${col}:`)).map(k => k.slice(col.length + 1));
      if (on.length && !on.includes(i[col] || 'none')) return false;
    }
    return true;
  };

  // ---------- render ----------
  const COL_ICON = { status: 'droplet', label: 'tag', priority: 'flag', date: 'calendar', time: 'clock', cost: 'cost', number: 'hash', progress: 'progress' };
  const lum = hex => { const m = /^#([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return 1; const n = parseInt(m[1], 16); const [r, g, b] = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => v / 255); return .2126 * r + .7152 * g + .0722 * b; };
  const hex6 = c => { const m = /^#([0-9a-f]{3})$/i.exec(c || ''); return m ? '#' + [...m[1]].map(x => x + x).join('') : (/^#[0-9a-f]{6}/i.test(c || '') ? c.slice(0, 7) : '#579bfc'); };
  let badgeIn = null;      // { id, col }: the task whose priority was just set, so its badge turns in
  const isBuiltin = (col, l) => col === 'priority' && !!l && builtinLevel(l.id) >= 0;   // the five levels have a drawn badge; other labels are coloured rectangles like Status
  const badgeOf = l => priorityBadge(builtinLevel(l.id));
  // the icon on a label is only ever one you chose: the built-in ones are just their words (user, 2026-12-28)
  const iconName = l => l?.icon ?? '';
  const stIcon = l => (iconName(l) ? icon(iconName(l), 14) : '');
  const LABEL_ICONS = ['', 'check', 'st-work', 'st-stuck', 'star', 'flag', 'pin', 'clock', 'calendar', 'bell', 'eye', 'think', 'suggest', 'warn', 'circle-check', 'circle-x', 'stop', 'retry', 'step', 'send', 'search', 'lock', 'edit', 'link', 'tag', 'image', 'file', 'list', 'chat', 'home', 'dry', 'progress', 'cost', 'hash', 'droplet'];
  // a label can wear any icon there is: the ones meant for labels first, then all the rest, each drawing once
  const ALL_ICONS = ['', ...new Map([...LABEL_ICONS.slice(1), ...Object.keys(ICONS)].map(n => [ICONS[n], n])).values()];
  function lblBtn(col, i) {
    const l = label(col, i[col]);
    const open = pop && pop.itemId === i.id && pop.col === col;
    const badge = isBuiltin(col, l);
    const text = !l ? '' : badge ? badgeOf(l) : `${stIcon(l)}<span class="lbl__t">${esc(l.name)}</span>`;
    const fresh = badge && badgeIn && badgeIn.id === i.id;
    const style = l ? `--c:${l.color};--fg:${lum(l.color) > .5 ? '#111' : '#fff'}` : '';
    return `<button class="lbl lbl--${col}${badge ? ' pb-host is-badge' : ''}${fresh ? ' pb-new' : ''}${l ? '' : ' is-empty'}${l && lum(l.color) < .25 ? ' is-solid' : ''}${open ? ' is-open' : ''}" style="${style}" title="${esc(l ? l.name : '')}" data-act="pick" data-col="${col}" data-id="${i.id}" aria-label="${COLS[col]}: ${esc(l ? l.name : 'none')}">${text}</button>`;
  }

  function rowHtml(g, i) {
    const late = isLate(S, i);
    const dn = doneId(S), isDone = !!dn && i.status === dn;
    return `<div class="row row--item${sel.has(i.id) ? ' is-sel' : ''}${isDone ? ' is-done' : ''}${i.sub ? ' is-sub' : ''}" data-id="${i.id}">
    <span class="gripcell"><span class="grip" data-id="${i.id}" title="Drag to another place or group">${icon('grip', 16)}</span></span>
    <label class="cb"><input type="checkbox" data-act="sel" data-id="${i.id}" ${sel.has(i.id) ? 'checked' : ''} aria-label="Select ${esc(i.name)}"></label>
    <span class="namecell">${embed ? `<button type="button" class="tcol" data-act="tcol" data-id="${i.id}" style="--c:${i.color || '#AEF25F'}" aria-label="Colour of this task" title="Colour"></button>` : ''}${g.items.indexOf(i) > 0 ? `<button class="subhint" data-act="sub" data-id="${i.id}" tabindex="-1" title="Make it a subtask (Tab)" aria-label="Make it a subtask"><i></i></button>` : ''}<input class="name" data-field="name" data-id="${i.id}" value="${esc(i.name)}" aria-label="Task name">${isDone ? `<span class="strike" aria-hidden="true">${esc(i.name)}</span>` : ''}</span>
    <span class="open"><button class="${i.notes ? 'has' : ''}" data-act="open" data-id="${i.id}" aria-label="${isPhone() ? 'Task details' : 'Open task'}">${DESC_ICON}</button></span>
    ${S.colOrder.includes('priority') ? `<span class="lblcell col-priority">${lblBtn('priority', i)}</span>` : ''}
    ${S.colOrder.includes('status') ? `<span class="lblcell col-status">${lblBtn('status', i)}</span>` : ''}
    ${S.colOrder.includes('label') ? `<span class="lblcell col-label">${lblBtn('label', i)}</span>` : ''}
    ${S.colOrder.includes('date') ? `<span class="datecell col-date">
      <button class="date${i.date ? '' : ' is-empty'}${late ? ' is-late' : ''}" data-act="date" data-id="${i.id}" aria-label="Deadline">${i.date ? fmtDate(i.date) : 'Set date'}</button>
      ${i.date ? `<button class="date-clear" data-act="cleardate" data-id="${i.id}" aria-label="Clear date">${icon('x', 14)}</button>` : ''}
    </span>` : ''}
    ${S.colOrder.includes('time') ? `<span class="timecell col-time"><button type="button" class="timein" data-act="time" data-id="${i.id}" aria-haspopup="dialog" aria-label="Deadline time">${i.time ? timeLabel(i.time) : '--:--'}</button></span>` : ''}
    ${S.colOrder.includes('cost') ? numCell('cost', i) : ''}${S.colOrder.includes('number') ? numCell('number', i) : ''}${S.colOrder.includes('progress') ? progCell(g, i) : ''}
    <button class="row-del" data-act="idel" data-id="${i.id}" aria-label="Delete task" title="Delete task">${icon('trash', 14)}</button>
  </div>`;
  }
  const progLabel = p => (p.parent ? `${p.n}/${p.of}` : `${p.pct}%`);
  const progInner = (g, i) => { const p = progressOf(g.items, g.items.indexOf(i), doneId(S)); return `<span class="prog${p.pct === 100 ? ' is-full' : ''}"><i style="width:${p.pct}%"></i></span><b>${progLabel(p)}</b>`; };
  const progCell = (g, i) => `<span class="progcell col-progress" data-id="${i.id}" title="${(() => { const p = progressOf(g.items, g.items.indexOf(i), doneId(S)); return p.parent ? `${p.n} of ${p.of} subtasks done` : (p.pct ? 'Done' : 'Not done'); })()}">${progInner(g, i)}</span>`;
  // A table wider than its room keeps the names (and ticks) at the left while the other columns slide under them, so a
  // swipe to the far end never leaves rows with nothing to say which is which.
  // inside another file, columns cut off at the right fade out rather than stopping dead
  const more = sc => {
    sc.classList.toggle('more', !!embed && sc.scrollWidth - sc.clientWidth - sc.scrollLeft > 2);
    sc.classList.toggle('is-slid', isPhone() && sc.scrollLeft > 8); // phones: the pinned names draw in
  };
  const slideWatch = new ResizeObserver(() => sheet.querySelectorAll('.group .scroll').forEach(sc => {
    more(sc); sc.onscroll = () => more(sc);
    // Measure the table with the section's head let go: the head is held at the room's width, so asking whether the box
    // scrolls would keep saying yes after the window grew, and scroll into nothing (user, 2026-12-31). The class stays on,
    // or a phone's drawn-in name would jump open and shut.
    sc.style.setProperty('--view', '0px');
    const cs = getComputedStyle(sc), room = sc.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    sc.style.setProperty('--view', `${room}px`);
    sc.classList.toggle('is-wide', !!sc.firstElementChild && sc.firstElementChild.offsetWidth - room > 2);   // not scrollWidth: the delete button past a row is not the table
  }));
  function watchWidth() {
    slideWatch.disconnect();
    sheet.querySelectorAll('.group .scroll').forEach(sc => { slideWatch.observe(sc); if (sc.firstElementChild) slideWatch.observe(sc.firstElementChild); });
  }
  // after a task moves in or out of a parent, or its status changes: refresh the progress cells and the section's bar without redrawing
  function repaintProgress(g) {
    const gEl = sheet.querySelector(`.group[data-g="${g.id}"]`); if (!gEl) return;
    gEl.querySelectorAll('.progcell').forEach(c => { const i = g.items.find(x => x.id === c.dataset.id); if (i) c.innerHTML = progInner(g, i); });
    const s = gEl.querySelector('.sumpill.col-progress'); if (s) s.innerHTML = sumProgress(g);
  }
  const sumProgress = g => { const p = groupProgress(g.items, doneId(S)); return `<span class="prog${p.pct === 100 ? ' is-full' : ''}"><i style="width:${p.pct}%"></i></span><b>${p.of ? p.pct + '%' : '–'}</b>`; };
  function setSub(g, i, on) {
    if (!!i.sub === on) return;
    i.sub = on; touch(i); save();
    sheet.querySelector(`.row--item[data-id="${i.id}"]`)?.classList.toggle('is-sub', on);
    repaintProgress(g);
  }
  const curSign = () => `<i class="cur">${esc(sign())}</i>`;
  const numCell = (c, i) => `<span class="numcell col-${c}"><label class="numwrap${i[c] == null ? ' is-empty' : ''}">${c === 'cost' ? curSign() : ''}<input class="numin" data-field="${c}" data-id="${i.id}" inputmode="decimal" autocomplete="off" value="${esc(fmtNum(i[c]))}" placeholder="–" aria-label="${COL_NAMES[c]}" size="1"></label></span>`;
  // Summary row: the totals for figures, and for Status and Priority a bar that shows how the tasks are spread over the labels.
  const sumTotal = (g, c) => { const t = total(g, c); return t === '–' ? '–' : (c === 'cost' ? curSign() : '') + t; };
  const barPrev = new Map(), totPrev = new Map();   // what each bar and total showed last time, so a change can ease from it
  const spread = (g, col) => {
    const counts = new Map(); let n = 0;
    for (const i of g.items) if (i[col]) { counts.set(i[col], (counts.get(i[col]) || 0) + 1); n++; }
    const key = `${g.id}:${col}`, before = barPrev.get(key);
    barPrev.set(key, counts);
    if (!n) return '';
    return S.labels[col].filter(l => counts.has(l.id)).map(l => `<span class="seg-b" data-lid="${l.id}" style="flex:${before ? (before.get(l.id) || 0) : counts.get(l.id)};background:${l.color}" data-to="${counts.get(l.id)}" title="${esc(l.name)}: ${counts.get(l.id)}"></span>`).join('');
  };
  const sumCell = (g, c) => c === 'name' ? '' : c === 'progress' ? `<span class="sumpill sumpill--prog col-progress">${sumProgress(g)}</span>` : EXTRA_COLS.includes(c) ? `<span class="sumpill sumpill--tot col-${c}${total(g, c) === '–' ? ' is-empty' : ''}" data-key="${g.id}:${c}" data-v="${rawTotal(g, c)}">${sumTotal(g, c)}</span>`
    : c === 'date' || c === 'time' ? `<span class="sumpill sumpill--none col-${c}"></span>` : `<span class="sumpill sumpill--bar col-${c}">${spread(g, c)}</span>`;
  const rawTotal = (g, c) => { const v = g.items.map(i => i[c]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : ''; };
  const total = (g, c) => { const v = g.items.map(i => i[c]).filter(x => x != null); return v.length ? fmtNum(v.reduce((a, b) => a + b, 0)) : '–'; };

  // The grid variables for a column order. `--wcols` / `--c-*` are the data columns only (phones keep the names fixed on the left);
  // `--wcols-all` / `--d-*` also place the names (two tracks: the name and the open button), which desktop lets you move.
  const colVarMap = order => {
    const data = order.filter(c => c !== 'name'), v = {};
    v['--wcols'] = data.map(c => `var(--w-${c})`).join(' ');
    v['--w-first'] = data.length ? `var(--w-${data[0]})` : '0px';   // phones size the name so this column fits beside it
    v['--wcols-all'] = order.map(c => (c === 'name' ? 'var(--dw-name, 240px) 28px' : `var(--w-${c})`)).join(' ');
    data.forEach((c, n) => { v[`--c-${c}`] = String(5 + n); });
    let at = 3; order.forEach(c => { v[`--d-${c}`] = String(at); at += c === 'name' ? 2 : 1; });
    return v;
  };
  const tblStyle = g => `${Object.entries(colVarMap(S.colOrder)).map(([k, v]) => `${k}:${v}`).join(';')};${dimStyle(g)}`;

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
  function calcDims() {
    const d = { '--dw-name': 360, '--w-status': 180, '--w-label': 160, '--w-priority': 126, '--w-date': 152 };
    for (const c of EXTRA_COLS) if (S.colOrder.includes(c)) d[`--w-${c}`] = c === 'progress' ? 136 : c === 'cost' ? 124 : 112;
    if (S.colOrder.includes('time')) d['--w-time'] = 84;
    if (embed) Object.assign(d, { '--w-status': 144, '--w-label': 128, '--w-priority': 56, '--w-date': 84, '--w-time': 56 });
    // the whole table: handle, checkbox, name, open button, the chosen columns and the 8px gaps between them; the same folded or open
    const chosen = S.colOrder.filter(c => c !== 'name'), cols = chosen.reduce((n, c) => n + d[`--w-${c}`], 0);   // the name has its own place in the sum
    let fixed = (embed ? 0 : 46) + 39 + 28 + cols + 8 * (3 + chosen.length);
    // a narrower screen (a tablet) takes narrower columns and a shorter name; what still doesn't fit slides under the names
    const room = root.clientWidth - 128;   // less the grip gutter and the page's own margins
    if (!embed && fixed + d['--dw-name'] > room) {
      for (const [k, w] of [['--w-status', 164], ['--w-label', 112], ['--w-priority', 96], ['--w-date', 120]]) if (chosen.includes(k.slice(4))) { fixed -= d[k] - w; d[k] = w; }
      d['--dw-name'] = Math.max(240, Math.min(360, room - fixed));
    }
    // on a wide window the tasks take three quarters of it (user's design, 2026-12-31), the spare room going to the names
    else if (!embed) d['--dw-name'] = Math.max(360, Math.min(room, root.clientWidth * .75, 1600) - fixed);
    // inside another file the name takes whatever room is left, so the table is as wide as its side
    if (embed) {
      // the plan's + and - zoom the list, so its room is counted in the list's own, zoomed, pixels (user, 2026-12-31)
      const own = root.clientWidth / (sheet.currentCSSZoom || 1) - 24;
      // too tight even for a short name: the columns give up some width before anything is cut off
      if (own - fixed < 188) for (const [k, w] of [['--w-status', 112], ['--w-label', 96]]) if (chosen.includes(k.slice(4))) { fixed -= d[k] - w; d[k] = w; }
      d['--dw-name'] = Math.max(188, own - fixed);
    }
    d['--tbl-w'] = fixed + d['--dw-name'];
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
    if (matchMedia('(hover: none)').matches) return; // a finger is not a pointer resting there: the text stays put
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
  // Rows you add (rows.js): Enter opens the next task right underneath, and one left with no name goes again.
  const blank = new Set();                                  // tasks opened that way and not written in yet
  function openTask(g, at) {
    const item = newItem('');
    item.sub = at > 0 && !!(g.items[at - 1]?.sub || g.items[at]?.sub);
    g.collapsed = false;
    embed?.added?.(item);
    g.items.splice(at, 0, item); blank.add(item.id); tune('New task', 'add');
    render();
    const input = sheet.querySelector(`input.name[data-id="${item.id}"]`);
    if (!input) return;
    input.focus();
    const row = input.closest('.row--item');
    row.scrollIntoView({ block: 'nearest' });
    watchBlank(row, item.id);
  }
  function watchBlank(row, id) {
    leftEmpty(row, () => blank.has(id) && !findItem(id).i?.name.trim(), () => {
      for (const g of S.groups) g.items = g.items.filter(x => x.id !== id);
      blank.delete(id); sel.delete(id);
      const on = shadow.activeElement?.dataset;
      render(on?.id && on.field ? `input[data-field="${on.field}"][data-id="${on.id}"]` : undefined);
      save();
    });
  }
  // The add box folds back into the circle when it is left empty.
  // Leaving the box with text in it adds the task, as if Enter had been pressed.
  function commitAdd(t) {
    const name = t.value.trim(), g = S.groups.find(x => x.id === t.dataset.g);
    t.value = '';                                         // a second focusout during the redraw must find nothing to add
    if (!name || !g) return null;
    const item = newItem(name);
    embed?.added?.(item);
    g.items.push(item); justAdded = item.id; save(); tune('New task', 'add');
    return item;
  }
  // A list pasted into a task's name or an add box becomes a task a line (user, 2026-12-30). One line pastes as usual.
  shadow.addEventListener('paste', e => {
    const t = e.composedPath()[0];
    if (!t.matches?.('input.name, input.add-input')) return;
    const names = pastedTasks(e.clipboardData?.getData('text/plain'));
    if (names.length < 2) return;
    const own = t.matches('input.name'), { i } = own ? findItem(t.dataset.id) : {};
    const g = S.groups.find(x => (own ? x.items.includes(i) : x.id === t.dataset.g));
    if (!g) return;
    e.preventDefault();
    // what was already written stays, around the paste, as in any other box
    const head = t.value.slice(0, t.selectionStart ?? t.value.length), tail = t.value.slice(t.selectionEnd ?? t.value.length);
    names[0] = head + names[0]; names[names.length - 1] += tail;
    const was = i?.name, fresh = !!i && blank.has(i.id);
    if (i) { i.name = names.shift(); t.value = i.name; blank.delete(i.id); touch(i); } else t.value = '';
    const made = names.map(name => { const it = newItem(name); it.sub = !!i?.sub; embed?.added?.(it); return it; });
    g.items.splice(i ? g.items.indexOf(i) + 1 + subsOf(g.items, g.items.indexOf(i)).length : g.items.length, 0, ...made);
    const last = made[made.length - 1], inRow = t.closest('.row--add');
    justAdded = last.id; save(); tune('New task', 'add');
    render(() => sheet.querySelector(own ? `input.name[data-id="${last.id}"]` : `${inRow ? '.row--add' : '.row--sum'} .add-input[data-g="${g.id}"]`));
    const count = made.length + (i ? 1 : 0);
    toast(`Added ${count} tasks`, { label: 'Undo', run: () => {
      for (const gg of S.groups) gg.items = gg.items.filter(x => !made.includes(x));
      if (i) i.name = fresh ? '' : was;
      if (i && fresh) g.items.splice(g.items.indexOf(i), 1);
      render(); save();
    } });
  });
  const typed = new WeakSet();
  shadow.addEventListener('input', e => typed.add(e.composedPath()[0]));
  shadow.addEventListener('focusin', e => typed.delete(e.composedPath()[0]));
  shadow.addEventListener('focusout', e => {
    const t = e.target;
    if (t.matches?.('input.name')) {                      // a task whose name is erased and left empty is deleted (Undo brings it back with its old name)
      const { i } = findItem(t.dataset.id);
      if (blank.has(t.dataset.id)) { if (t.value.trim()) blank.delete(t.dataset.id); return; } // watchBlank sees to an empty one
      if (i && !t.value.trim()) {
        const removed = [];
        S.groups.forEach(gg => { const idx = gg.items.indexOf(i); if (idx >= 0) { removed.push({ gid: gg.id, idx, item: i }); gg.items.splice(idx, 1); } });
        i.name = t._prev || 'Untitled task';
        sel.delete(i.id); save(); render(); refreshDrawer();
        toast(`Deleted “${i.name}”`, { label: 'Undo', run: () => restoreItems(removed) });
      }
      return;
    }
    if (!t.matches?.('.add-input') || !t.isConnected) return;
    if (t.value.trim()) {
      const item = commitAdd(t);
      if (!item) return;
      if (!e.relatedTarget) render();
      else shadow.addEventListener('click', () => { if (!sheet.querySelector(`[data-id="${item.id}"]`)) render(); }, { once: true });   // let the click that took focus land before the rows are redrawn
      return;
    }
    if (!t.matches('.row--sum .add-input')) return;
    t.closest('.row--sum')?.classList.remove('is-adding'); t.tabIndex = -1;
  });
  // A tap on empty space doesn't always move focus (phones), so end the edit explicitly.
  const onDocDown = e => {
    const a = shadow.activeElement;
    if (a?.matches?.('.add-input') && !e.composedPath().includes(a) && !e.composedPath().some(n => n.matches?.('input,textarea,select,button,a,[contenteditable]'))) a.blur();
  };
  document.addEventListener('pointerdown', onDocDown, true);
  shadow.addEventListener('focusin', e => {
    const t = e.target;
    if (t.matches?.('input.name')) t._prev = findItem(t.dataset.id).i?.name;
    if (t.matches?.('input.numin')) { const { i } = findItem(t.dataset.id); t.value = i?.[t.dataset.field] == null ? '' : String(i[t.dataset.field]); t._was = i?.[t.dataset.field] ?? null; }
    if (t.matches?.(SLIDE)) { clearTimeout(t._wait); cancelAnimationFrame(t._slide); t.dataset.slide = ''; t.classList.remove('is-sliding'); if (!t.matches('input')) t.style.transform = ''; }
  });

  function groupHtml(g) {
    const shown = g.items.filter(matches);
    const allSel = shown.length && shown.every(i => sel.has(i.id));
    const n = g.items.length;
    const countText = embed?.filter ? `${shown.length}` : flt.size || query ? `${shown.length}/${n}` : `${n}`;
    const folded = g.collapsed && !query; // a search looks inside closed sections too
    const sum = `<div class="row row--sum"><span class="addcell"><button class="addbtn" data-act="addopen" data-g="${g.id}" aria-label="Add a task to ${esc(g.name)}" title="Add a task">${icon('plus', 16)}</button><input class="add-input" data-field="add" data-g="${g.id}" placeholder="Add here" aria-label="Add task to ${esc(g.name)}" tabindex="-1"></span>${S.colOrder.map(c => sumCell(g, c)).join('')}</div>`;
    return `<section class="group${folded ? ' is-collapsed' : ''}" style="--g:${g.color};${tblStyle(g)}" data-g="${g.id}">
    <div class="scroll"><div class="tbl">
      <div class="row row--ghead">
        ${isPhone() ? '' : `<span class="ggrip" title="Drag to move this section">${icon('grip', 16)}</span>`}
        <button class="group__chev" data-act="collapse" data-g="${g.id}" aria-expanded="${!folded}" aria-label="Collapse group">${folded ? icon('chevron-right', 18) : icon('chevron-down', 18)}</button>
        <div class="group__titlebox"><input class="group__name" data-field="gname" data-g="${g.id}" value="${esc(g.name)}" placeholder="Section name" aria-label="Section name"></div>
        <button class="group__plus" data-act="colmenu" data-g="${g.id}" aria-haspopup="true" aria-label="Show or hide columns" title="Columns">${icon('plus', 20)}</button>
        <div class="group__bar">
          <button class="group__copy" data-act="gcopy" data-g="${g.id}" aria-label="Copy tasks as a list" title="Copy tasks as a list">${icon('copy', 14)}</button>
          <button class="group__del" data-act="gdel" data-g="${g.id}" aria-label="Delete section" title="Delete section">${icon('trash', 14)}</button>
          <span class="group__count">${countText} ${n === 1 ? 'task' : 'tasks'}</span>
        </div>
        ${noAi() ? '' : `<button class="group__ai" data-act="ai" data-g="${g.id}" aria-label="Plan this section with AI" title="Plan with AI">${icon('ai-chat', 22)}</button>`}
      </div>
      ${folded ? '' : `
      <div class="row row--head">
        <span class="spine"></span>
        <label class="cb"><input type="checkbox" data-act="selall" data-g="${g.id}" ${allSel ? 'checked' : ''} aria-label="Select all in group"></label>
      </div>
      <div class="row row--colhead">${S.colOrder.map(c => `<span class="ch col-${c}" data-col="${c}"${c === 'name' ? '' : ` title="Drag to move the ${COL_NAMES[c]} column" aria-label="Move the ${COL_NAMES[c]} column"`}>${c === 'name' ? '' : icon('grip', 16)}<span class="ch__t">${c === 'name' ? 'Task' : COL_NAMES[c]}</span></span>`).join('')}</div>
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

  const onWide = () => { applySize(); render(); };
  wide.addEventListener('change', onWide);
  const addBox = gid => sheet.querySelector(`.row--sum .add-input[data-g="${gid}"]`);
  // After a redraw: bars grow or shrink to their new shares, and totals count to their new figure.
  function easeSummaries() {
    void sheet.offsetWidth;
    sheet.querySelectorAll('.seg-b[data-to]').forEach(el => { el.style.flex = el.dataset.to; });
    sheet.querySelectorAll('.sumpill--tot[data-key]').forEach(el => {
      const key = el.dataset.key, to = el.dataset.v === '' ? null : Number(el.dataset.v), from = totPrev.get(key);
      totPrev.set(key, to);
      if (from == null || to == null || from === to) return;
      const cur = key.endsWith(':cost') ? curSign() : '', t0 = performance.now();
      const step = now => { const k = Math.min(1, (now - t0) / 450), e = 1 - Math.pow(1 - k, 3); el.innerHTML = cur + fmtNum(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }

  function paintDock() {
    applySize();
    const b = dock.querySelector('.wb-dock__fold'), open = pageGroups().some(g => !g.collapsed), label = open ? 'Collapse all' : 'Expand all';
    b.innerHTML = icon(open ? 'collapse' : 'expand', 24); b.setAttribute('aria-label', label); b.title = label;
    b.hidden = view !== 'list' || !S.groups.length;
    dock.querySelector('.wb-dock__flt').classList.toggle('has-on', !!flt.size);
  }
  // When a value changes on a task, the other boxes on its line pull in a little, one after another, outwards from it.
  const seenVals = new Map();
  function wave() {
    for (const g of S.groups) for (const i of g.items) {
      const now = [i.status, i.priority, i.date, i.label], was = seenVals.get(i.id);
      seenVals.set(i.id, now);
      const changed = was && ['status', 'priority', 'date', 'label'].filter((_, n) => (was[n] || '') !== (now[n] || ''));
      if (!changed?.length) continue;
      const row = sheet.querySelector(`.row--item[data-id="${i.id}"]`);
      if (!row) continue;
      const cells = [...row.querySelectorAll(':scope > :is(.namecell, .lblcell, .datecell)')];
      const from = cells.findIndex(c => c.classList.contains(`col-${changed[0]}`));
      cells.forEach((c, n) => {
        if (n === from) return;
        c.style.setProperty('--wave', Math.max(0, Math.abs(n - from) - 1));
        c.classList.add('is-wave');
        c.addEventListener('animationend', () => c.classList.remove('is-wave'), { once: true });
      });
    }
  }
  function render(focus) {
    if (page >= (S.pages || 1)) page = (S.pages || 1) - 1;
    const scrollTop = screen.scrollTop;
    pager?.paint();
    sheet.innerHTML = `
    ${embed ? '' : `<header class="wb-head"><button class="wb-back" data-act="back" aria-label="Back to Home">${icon('chevron-left', 20)}</button><input class="wb-title" data-field="title" value="${esc(S.title)}" placeholder="Untitled tasks" aria-label="Tasks name">${collapseHtml()}<span class="wb-saved" id="saved" data-s="${dirty ? 'Saving…' : 'Saved'}">${dirty ? clip('saving', { size: 14, loop: true }) : ''}</span>${toolsHtml()}</header>`}
    ${embed ? '' : descHtml()}
    ${view === 'cal' ? '<div class="wb-cal"></div>' : pageGroups().length ? pageGroups().map(groupHtml).join('') : `<div class="empty">${art('bench', 6)}<b>No sections yet</b>Create a section to start listing work.</div>`}
    <button class="add-group" data-act="addgroup"><span class="add-group__plus">${icon('plus', 20)}</span><span class="add-group__txt">Create Section</span></button>
  `;
    fitDesc();
    paintMonth();
    screen.scrollTop = scrollTop;
    paintDock();
    fitSections();
    easeSummaries();
    watchWidth();
    renderBulk();
    if (justAdded) {
      const r = sheet.querySelector(`.row--item[data-id="${justAdded}"]`); justAdded = null;
      if (r) { r.classList.add('is-new'); r.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
    }
    if (focus) { const el = typeof focus === 'function' ? focus() : sheet.querySelector(focus); if (el) { el.closest('.row--sum')?.classList.add('is-adding'); el.tabIndex = 0; el.focus(); } }
    wave();
  }

  const allItems = () => S.groups.flatMap(g => g.items);
  const targets = id => (sel.has(id) && sel.size > 1 ? allItems().filter(x => sel.has(x.id)) : [findItem(id).i].filter(Boolean));
  const undoToast = before => toast(`Changed ${before.length} tasks`, { label: 'Undo', run: () => { for (const [x, was] of before) { Object.assign(x, was); touch(x); } save(); render(); refreshDrawer(); } });
  function change(id, patch) {
    const list = targets(id), before = list.map(x => [x, Object.fromEntries(Object.keys(patch).map(k => [k, x[k] ?? null]))]);
    const done = patch.status && patch.status === doneId(S) && list.some(x => x.status !== patch.status);
    const undone = 'status' in patch && patch.status !== doneId(S) && list.some(x => x.status === doneId(S));
    for (const x of list) { Object.assign(x, patch); touch(x); }
    if (done) {
      // the longer climb when that was the last thing due today
      const today = localDay(), due = allItems().filter(x => x.date === today);
      tune(due.length && list.some(x => x.date === today) && due.every(x => x.status === doneId(S)) ? 'Day cleared' : 'Task done', 'complete');
    } else if (undone) tune('Task undone');
    else if ('priority' in patch) tune('Priority');
    else if ('date' in patch) tune('Date set');
    if (list.length) save();
    if (list.length > 1) undoToast(before);
  }
  // Shift picks everything from the last task picked to this one; Ctrl or Cmd adds or removes just this one.
  let anchorId = null;
  function pickRow(id, e) {
    const order = [...sheet.querySelectorAll('.row--item')].map(r => r.dataset.id), from = order.indexOf(anchorId), to = order.indexOf(id);
    if (e.shiftKey && from >= 0) for (const x of order.slice(Math.min(from, to), Math.max(from, to) + 1)) sel.add(x);
    else { sel.has(id) && !e.shiftKey ? sel.delete(id) : sel.add(id); anchorId = id; }
    syncSel();
  }
  const modified = e => e.shiftKey || e.ctrlKey || e.metaKey;
  const typingIn = e => { const t = e.composedPath()[0]; return t === shadow.activeElement && t.matches?.('input:not([type="checkbox"])'); };   // there Shift+click selects text
  function onRowDown(e) { if (modified(e) && e.target.closest?.('.row--item') && !typingIn(e)) e.preventDefault(); }   // no text highlight, no caret
  function onRowPick(e) {
    const row = e.target.closest?.('.row--item'); if (!row) return;
    const box = e.target.matches?.('input[data-act="sel"]');
    if (!modified(e)) { if (box) anchorId = row.dataset.id; return; }
    if (typingIn(e)) return;
    e.stopPropagation();
    if (!box) e.preventDefault();   // a checkbox has already flipped; syncSel sets it right
    pickRow(row.dataset.id, e);
  }

  // Hold a tick and drag up or down: every task passed over is ticked (or unticked, if the first one was), and dragging
  // back gives them up again. A plain click stays a click.
  function startTickDrag(e) {
    const rows = () => [...sheet.querySelectorAll('.row--item')].filter(r => r.offsetParent);
    const first = e.target.closest('.row--item').dataset.id, on = !sel.has(first), before = new Set(sel);
    let dragged = false, y = e.clientY, last = first, frame = 0, scroller = shadow.host;
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    const paint = () => {
      const all = rows(), from = all.findIndex(r => r.dataset.id === first);
      let to = 0; all.forEach((r, n) => { if (r.getBoundingClientRect().top <= y) to = n; });
      if (from < 0 || (!dragged && to === from)) return;
      dragged = true;
      if (all[to].dataset.id !== last) play('check');
      last = all[to].dataset.id;
      sel.clear(); before.forEach(x => sel.add(x));
      for (const r of all.slice(Math.min(from, to), Math.max(from, to) + 1)) sel[on ? 'add' : 'delete'](r.dataset.id);
      anchorId = last; syncSel();
    };
    const scroll = () => {                                 // near the top or bottom edge the list moves along
      const by = y > innerHeight - 90 ? 8 : y < 90 ? -8 : 0;
      if (dragged && by && scroller) { scroller.scrollTop += by; paint(); }
      frame = requestAnimationFrame(scroll);
    };
    const move = ev => { y = ev.clientY; paint(); };
    const eat = ev => { ev.preventDefault(); ev.stopPropagation(); };
    const end = () => {
      cancelAnimationFrame(frame);
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      if (!dragged) return;
      shadow.addEventListener('click', eat, true);         // letting go on a tick must not flip it back
      setTimeout(() => { shadow.removeEventListener('click', eat, true); syncSel(); });
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
    frame = requestAnimationFrame(scroll);
  }

  // Selecting only repaints the selection, so the table doesn't redraw (and lose focus or flicker) on every tick.
  function syncSel() {
    sheet.querySelectorAll('.row--item').forEach(r => {
      const on = sel.has(r.dataset.id); r.classList.toggle('is-sel', on);
      const c = r.querySelector('input[data-act="sel"]'); if (c) c.checked = on;
    });
    sheet.querySelectorAll('input[data-act="selall"]').forEach(c => {
      const g = S.groups.find(x => x.id === c.dataset.g), shown = g ? g.items.filter(matches) : [];
      c.checked = !!shown.length && shown.every(i => sel.has(i.id));
    });
    renderBulk();
  }
  function restoreItems(list) {
    for (const { gid, idx, item } of list) { const g = S.groups.find(x => x.id === gid) || S.groups[0]; if (g) g.items.splice(Math.min(idx, g.items.length), 0, item); }
    save(); render();
  }

  // Every save is kept by Google Drive for a while: look back through them for tasks that are no longer here.
  async function bringBack(anchor) {
    toast('Looking through earlier saves…');
    try {
      await flush();
      const here = new Set(S.groups.flatMap(g => g.items.map(i => i.id))), found = [];
      const revs = (await drive.listRevisions(fileId)).slice(-60).reverse(); // newest first
      for (const r of revs) {
        const old = await drive.readRevision(fileId, r.id);
        for (const g of old.groups || []) g.items.forEach((item, idx) => {
          if (here.has(item.id) || !item.name?.trim()) return;
          here.add(item.id); found.push({ group: g, idx, item });
        });
      }
      if (!found.length) return toast('Nothing removed was found in the earlier saves.');
      const put = list => {
        for (const { group, idx, item } of list) {
          let g = S.groups.find(x => x.id === group.id);
          if (!g) { g = { ...group, items: [] }; S.groups.push(g); }
          if (!g.items.some(x => x.id === item.id)) g.items.splice(Math.min(idx, g.items.length), 0, item);
        }
        save(); render(); toast(`Brought back ${list.length} ${list.length === 1 ? 'task' : 'tasks'}`);
      };
      menu(anchor.isConnected ? anchor : sheet.querySelector('.wb-more'), [{ head: 'Removed, newest first' },
        { label: `Bring back all (${found.length})`, icon: 'undo', run: () => put(found) }, '-',
        ...found.slice(0, 12).map(x => ({ label: `${x.item.name.slice(0, 40)} · ${x.group.name || 'section'}`, run: () => put([x]) }))]);
    } catch (e) { toast(`Couldn’t read the earlier saves: ${e.message}`); }
  }

  // The names alone, as a bulleted list: the picked tasks if any are (from any section), else the section whose button it was.
  function copyTasks(gid) {
    const parts = S.groups.filter(g => sel.size || g.id === gid).map(g => ({ name: g.name, items: g.items.filter(i => i.name?.trim() && (!sel.size || sel.has(i.id))) })).filter(p => p.items.length);
    const n = parts.reduce((all, p) => all + p.items.length, 0);
    if (!n) return toast('No tasks to copy.');
    const list = p => p.items.map(i => `- ${i.name.trim()}`).join('\n');
    const text = sel.size ? parts.map(list).join('\n') : parts.map(p => `${p.name || 'Section'}\n${list(p)}`).join('\n\n');
    navigator.clipboard.writeText(text).then(() => toast(`Copied ${n} ${n === 1 ? 'task' : 'tasks'}`), () => toast('Couldn’t copy. Click the list and try again.'));
  }

  function renderBulk() {
    const had = $('.bulk');
    if (!sel.size) { had?.remove(); return; }
    const first = allItems().find(i => sel.has(i.id)); if (!first) { had?.remove(); return; }
    const has = c => S.colOrder.includes(c), fid = first.id;
    const actions = `${['status', 'label', 'priority'].filter(has).map(c => `<button data-act="pick" data-col="${c}" data-id="${fid}">${COL_NAMES[c]}</button>`).join('')}${has('date') ? `<button data-act="date" data-id="${fid}">${COL_NAMES.date}</button>` : ''}${['cost', 'number'].filter(has).map(c => `<input class="bulk__num" data-bulk="${c}" data-id="${fid}" inputmode="decimal" autocomplete="off" placeholder="${COL_NAMES[c]}" aria-label="${COL_NAMES[c]} for the selected tasks">`).join('')}<button class="danger" data-act="bulkdel">Delete</button><button data-act="bulkclear" aria-label="Clear selection">${icon('x', 14)}</button>`;
    const b = had || document.createElement('div');
    if (!had) { b.className = 'bulk'; b.innerHTML = '<b></b><span class="bulk__acts"></span>'; wb.appendChild(b); }
    b.firstChild.textContent = `${sel.size} selected`;
    if (b._actions !== actions) { b._actions = actions; b.lastChild.innerHTML = actions; }   // left alone otherwise, so an open picker keeps its button
  }

  // ---------- label picker ----------
  // ---------- our colour picker, for a label's colour: every change shows at once in the table and the summary bars ----------
  let cpEl = null, cpFor = null, cpCol = null;
  function closeColor() { vanish(cpEl); cpEl = null; cpFor = null; }
  function repaintLabel(col, l) {
    const fg = lum(l.color) > .5 ? '#111' : '#fff';
    sheet.querySelectorAll(`.lbl--${col}`).forEach(b => {
      const { i } = findItem(b.dataset.id); if (!i || i[col] !== l.id) return;
      b.style.setProperty('--c', l.color); b.style.setProperty('--fg', fg); b.classList.toggle('is-solid', lum(l.color) < .25);
    });
    sheet.querySelectorAll('.seg-b').forEach(s => { if (s.dataset.lid === l.id) s.style.background = l.color; });
    $$('.fchip').forEach(c => { if (c.dataset.k === `${col}:${l.id}`) { c.style.setProperty('--c', l.color); c.style.setProperty('--fg', fg); } });
  }
  function openColor(anchor, l, col) {
    closeColor();
    if (!l) return;
    const sw = anchor, before = l.color;
    const cp = colorPicker({ value: l.color, presets: PALETTE,
      onInput: hex => { l.color = hex; const row = sw.closest('.edit-row'); row.style.setProperty('--c', hex); row.style.setProperty('--fg', lum(hex) > .5 ? '#111' : '#fff'); repaintLabel(col, l); },
      onCommit: () => { if (l.color !== before || true) save(); } });
    cpEl = document.createElement('div'); cpEl.className = 'cpop'; cpEl.append(cp.el);
    cpFor = anchor; cpCol = col;
    wb.appendChild(cpEl); placeColor();
  }
  /** A task's own colour, from the lean box at its left (a plan: its card on the calendar is the same colour). */
  function openTaskColor(anchor, item) {
    closeColor();
    if (!item) return;
    const cp = colorPicker({ value: item.color || '#AEF25F', presets: PALETTE,
      onInput: hex => { item.color = hex; anchor.style.setProperty('--c', hex); },
      onCommit: () => { item.updatedAt = new Date().toISOString(); save(); } });
    cpEl = document.createElement('div'); cpEl.className = 'cpop'; cpEl.append(cp.el);
    cpFor = anchor;
    wb.appendChild(cpEl); place(cpEl, anchor);
  }
  // every icon there is, in a panel of its own under the label's; a press anywhere else puts it away
  let ipEl = null, ipFor = null;
  function closeIcons() { vanish(ipEl); ipEl = null; ipFor = null; }
  function openIcons(anchor, l) {
    closeColor(); closeIcons();
    if (!l) return;
    ipEl = document.createElement('div'); ipEl.className = 'ipop'; ipEl.setAttribute('role', 'dialog'); ipEl.setAttribute('aria-label', 'Icons');
    ipEl.innerHTML = ALL_ICONS.map(n => `<button type="button" data-act="lpick" data-lid="${l.id}" data-icon="${n}" class="${iconName(l) === n ? 'on' : ''}" aria-label="${n ? n.replace(/-/g, ' ') : 'No icon'}">${n ? icon(n, 14) : '–'}</button>`).join('');
    ipFor = anchor; wb.appendChild(ipEl); place(ipEl, anchor);
    const on = ipEl.querySelector('.on');
    ipEl.scrollTop = on.offsetTop - ipEl.clientHeight / 2;
    on.focus({ preventScroll: true });
  }
  // to one side of the label list, level with its label, so the colour can be watched changing
  function placeColor() {
    const list = $('.pop:not([data-closing])'); if (!cpEl || !list || !cpFor?.isConnected) return;
    const p = list.getBoundingClientRect(), r = cpFor.getBoundingClientRect(), w = cpEl.offsetWidth, h = cpEl.offsetHeight, gap = 16;
    let x = p.right + gap; if (x + w > innerWidth - 10) x = p.left - gap - w;
    if (x < 10) { place(cpEl, cpFor); return; }   // no room on either side (a phone)
    cpEl.style.left = `${x}px`; cpEl.style.top = `${Math.max(10, Math.min(innerHeight - h - 10, r.top - 8))}px`;
  }
  const onColorOutside = e => {
    const path = e.composedPath();
    if (cpEl && !path.some(n => n === cpEl || n === cpFor)) closeColor();
    if (ipEl && !path.some(n => n === ipEl || n === ipFor)) closeIcons();
  };
  const onColorKey = e => {
    if (ipEl && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); const b = ipFor; closeIcons(); b.focus(); return; }
    if (cpEl && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); const b = cpFor; closeColor(); b.focus(); }
  };
  document.addEventListener('pointerdown', onColorOutside, true);
  document.addEventListener('keydown', onColorKey, true);
  // the filter leaves in place, without redrawing the page under whatever was pressed
  function closeFlt() { fltOpen = false; vanish($('.flt-pop:not([data-closing])')); $$('[data-act="fltmenu"]').forEach(b => b.setAttribute('aria-expanded', 'false')); }
  function closePop(instant) { closeColor(); closeIcons(); const open = $('.pop:not([data-closing])'); if (instant) open?.remove(); else vanish(open); const was = pop; pop = null; if (was) $$('.lbl.is-open').forEach(e => e.classList.remove('is-open')); }

  // Labels stand in columns of six, more columns as there are more labels, but never more than the screen holds:
  // past that the columns grow longer and the list scrolls down. Nothing is ever off the side.
  function columns(el, n, min, gap) {
    const fit = Math.max(1, Math.floor((innerWidth - 60 + gap) / (min + gap)));
    const cols = Math.max(1, Math.min(fit, Math.ceil(n / 6)));
    el.style.setProperty('--pcols', String(cols));
    el.style.setProperty('--prows', String(Math.max(Math.ceil(n / cols), Math.min(6, n))));
  }
  function showPop(el, anchor) {
    wb.appendChild(el);
    el.classList.toggle('pop--tall', el.scrollHeight > innerHeight - 68);
    for (const c of el.querySelectorAll('.chip:not(.chip--blank)')) if (c.scrollWidth > c.clientWidth) c.title = c.textContent.trim();
    place(el, anchor);
  }

  function openPop(col, itemId, anchor, edit = false, fresh = null) {
    const again = !!$('.pop:not([data-closing])');
    closeColor(); closeIcons(); $('.pop:not([data-closing])')?.remove();
    if (!S.labels[col].length) edit = true;   // nothing to pick from yet: straight to writing one
    pop = { col, itemId, edit, anchor, fresh };
    $$('.lbl.is-open').forEach(e => e.classList.remove('is-open'));
    anchor.classList.add('is-open');
    const { i } = findItem(itemId);
    const el = document.createElement('div');
    el.className = again ? 'pop instant' : 'pop';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', `${COLS[col]} labels`);
    const ls = S.labels[col];
    el.classList.toggle('pop--labels', !!edit); el.classList.toggle('pop--pick', !edit);
    columns(el, ls.length + 1, edit ? 200 : 148, edit ? 20 : 8); // the narrowest a column may be
    el.innerHTML = edit ? `
    <div class="pop__list">
      ${ls.map(l => isBuiltin(col, l)
        ? `<div class="edit-row edit-row--built pb-host" data-lid="${l.id}"><span class="built-tag" title="Built in: its look and colour are fixed">${icon('lock', 12)}</span><span class="chip__pb">${badgeOf(l)}</span><input value="${esc(l.name)}" data-field="lname" data-lid="${l.id}" aria-label="Label name"></div>`
        : `<div class="edit-row" data-lid="${l.id}" style="--c:${l.color};--fg:${lum(l.color) > .5 ? '#111' : '#fff'}"><button type="button" class="licon" data-act="licons" aria-label="Icon of ${esc(l.name)}" title="Choose an icon">${stIcon(l) || icon('plus', 14)}</button><input value="${esc(l.name)}" data-field="lname" data-lid="${l.id}" aria-label="Label name"><button type="button" class="swbox" data-act="lcolor" data-lid="${l.id}" aria-label="Colour of ${esc(l.name)}" title="Change the colour"><i class="swdot"></i></button><button class="more" data-act="lmore" aria-label="Label options" title="Options">${icon('more', 16)}</button><div class="lmenu"><button data-act="ldel" data-lid="${l.id}">${icon('trash', 14)}Delete label</button></div></div>`).join('')}
      <button class="pop__new" data-act="lnew">${icon('plus', 14)}New label</button>
    </div>
    <div class="pop__foot"><button class="pop__btn" data-act="ldone">${icon('check', 14)}Apply</button></div>` : `
    <div class="pop__list">
      ${ls.map(l => isBuiltin(col, l)
        ? `<button class="chip chip--pb pb-host${i && i[col] === l.id ? ' is-on' : ''}" style="--c:${l.color}" data-act="set" data-lid="${l.id}"><span class="chip__pb">${badgeOf(l)}</span>${esc(l.name)}</button>`
        : `<button class="chip chip--${col}${i && i[col] === l.id ? ' is-on' : ''}" style="--c:${l.color};--fgc:${lum(l.color) > .5 ? '#111' : '#fff'}" data-act="set" data-lid="${l.id}">${stIcon(l)}${esc(l.name)}</button>`).join('')}
      <button class="chip chip--blank${i && !i[col] ? ' is-on' : ''}" style="--c:var(--blank)" data-act="set" data-lid="" aria-label="No label"></button>
    </div>
    <div class="pop__foot"><button class="pop__btn" data-act="ledit">${icon('edit', 14)}Edit labels</button><button class="pop__btn" data-act="lcopy" aria-haspopup="menu" title="Bring in labels from another task list">${icon('copy', 14)}Copy labels</button></div>`;
    showPop(el, anchor);
    (el.querySelector(edit ? 'input' : '.chip.is-on') || el.querySelector('button'))?.focus({ preventScroll: true });
  }

  // ---------- labels from another list ----------
  // Its labels for this column that this list doesn't have yet (by name) are offered, and the ones ticked are added
  // here with their colours and icons.
  async function copyLabels(button) {
    const col = pop.col, at = pop;
    let lists;
    try { lists = (await drive.listFiles()).filter(f => drive.kindOf(f.name) === 'workbench' && f.id !== fileId); }
    catch (e) { toast(`Couldn’t look for your lists: ${e.message}`); return; }
    if (pop !== at) return;
    if (!lists.length) return toast('There is no other task list to copy from yet.');
    const take = async f => {
      try {
        const theirs = normalizeWorkbench(await drive.readFile(f.id)).labels[col];
        const have = new Set(S.labels[col].map(l => l.name.trim().toLowerCase()));
        const fresh = theirs.filter(l => !have.has(l.name.trim().toLowerCase()) && !isBuiltin(col, l));
        if (!fresh.length) return toast(`Nothing new: you have all of ${drive.titleOf(f.name)}’s labels.`);
        const btn = at.anchor.isConnected ? at.anchor : sheet.querySelector(`.lbl--${col}[data-id="${at.itemId}"]`);
        if (btn) offerLabels(col, at.itemId, btn, drive.titleOf(f.name), fresh);
      } catch (e) { toast(`Couldn’t read that list: ${e.message}`); }
    };
    menu(button, [{ head: 'Copy labels from' }, ...lists.slice(0, 20).map(f => ({ label: drive.titleOf(f.name), icon: 'list', run: () => take(f) }))]);
  }
  function offerLabels(col, itemId, anchor, from, labels) {
    $('.pop:not([data-closing])')?.remove();
    pop = { col, itemId, anchor, offer: { from, labels, picked: new Set() } };
    anchor.classList.add('is-open');
    const el = document.createElement('div');
    el.className = 'pop pop--pick pop--copy instant';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', `Copy labels from ${from}`);
    columns(el, labels.length, 148, 8);
    el.innerHTML = `<div class="pop__head">From ${esc(from)}</div>
    <div class="pop__list">${labels.map((l, n) => `<button class="chip" role="checkbox" aria-checked="false" style="--c:${l.color};--fgc:${lum(l.color) > .5 ? '#111' : '#fff'}" data-act="ctick" data-n="${n}"><i class="ds-check" aria-hidden="true"></i>${esc(l.name)}</button>`).join('')}</div>
    <div class="pop__foot"><button class="pop__btn" data-act="call">Select all</button><button class="pop__btn" data-act="cgo" disabled>${icon('copy', 14)}<span>Copy</span></button></div>`;
    showPop(el, anchor);
    el.querySelector('.chip').focus({ preventScroll: true });
  }
  // ticks in place, without redrawing
  function tickLabels(el, chips, on) {
    const { picked, labels } = pop.offer;
    for (const c of chips) {
      picked[on ? 'add' : 'delete'](+c.dataset.n);
      c.setAttribute('aria-checked', String(on)); c.querySelector('.ds-check').classList.toggle('on', on);
    }
    const go = el.querySelector('[data-act="cgo"]');
    go.disabled = !picked.size; go.querySelector('span').textContent = picked.size ? `Copy ${picked.size}` : 'Copy';
    el.querySelector('[data-act="call"]').textContent = picked.size === labels.length ? 'Select none' : 'Select all';
  }
  function addPicked() {
    const { col, itemId, anchor, offer: { from, labels, picked } } = pop;
    const ids = new Set(S.labels[col].map(l => l.id)), add = labels.filter((_, n) => picked.has(n));
    if (!add.length) return;
    S.labels[col].push(...add.map(l => ({ ...l, id: ids.has(l.id) ? `l_${uid()}` : l.id })));
    save(); tune('Carbon copy'); toast(`Copied ${add.length} ${add.length === 1 ? 'label' : 'labels'} from ${from}`);
    openPop(col, itemId, anchor);
  }

  // ---------- the + button: add or take away the optional Cost and Number columns ----------
  function openColMenu(anchor, gid, keep = false) {
    closePop(keep);
    pop = { kind: 'cols', anchor, gid };
    const el = document.createElement('div');
    el.className = 'pop pop--cols' + (keep ? ' instant' : '');
    el.setAttribute('role', 'menu'); el.setAttribute('aria-label', 'Columns');
    el.innerHTML = `<div class="pop__list"><button class="colopt is-on is-locked" role="menuitemcheckbox" aria-checked="true" aria-disabled="true" tabindex="-1" title="The task names are always shown"><span class="colopt__box">${icon('check', 14)}</span>${icon('file', 18)}Cards</button>${ALL_COLS.filter(c => c !== 'name').map(c => { const on = S.colOrder.includes(c); return `<button class="colopt${on ? ' is-on' : ''}" role="menuitemcheckbox" aria-checked="${on}" data-act="coltoggle" data-col="${c}"><span class="colopt__box">${on ? '✓' : ''}</span>${icon(COL_ICON[c], 18)}${COL_NAMES[c]}</button>`; }).join('')}</div>`;
    wb.appendChild(el);
    place(el, anchor);
    el.querySelector('button')?.focus({ preventScroll: true });
  }

  // ---------- date picker: the app's month (calendar-view.js) ----------
  function openDatePop(itemId, anchor) {
    $('.pop:not([data-closing])')?.remove();
    const { i } = findItem(itemId); if (!i) return;
    pop = { kind: 'date', itemId, anchor };
    const today = localDay(), sel = i.date || null;
    const month = createMonth({
      month: sel ? new Date(`${sel}T00:00`) : new Date(), preview: true,
      marks: hover => ({ tag: sel, from: today, to: hover || sel }),
      onPick: d => { change(i.id, { date: d === i.date ? null : d, start: null }); closePop(); render(); refreshDrawer(); }, // the chosen day again takes it off
    });
    const el = document.createElement('div');
    el.className = 'pop pop--date';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Pick a date');
    el.append(month.el);
    wb.appendChild(el);
    place(el, anchor);
    month.focus();
  }

  // ---------- time picker (time-picker.js) ----------
  function openTimePop(itemId, anchor) {
    $('.pop:not([data-closing])')?.remove();
    const { i } = findItem(itemId); if (!i) return;
    pop = { kind: 'time', itemId, anchor };
    const picker = createTimePicker({
      value: i.time,
      onChange: v => {
        if ((v || undefined) === i.time) return;
        if (v) i.time = v; else delete i.time;
        anchor.textContent = v ? timeLabel(v) : '--:--'; touch(i); save();
      },
      onDone: () => { closePop(); anchor.focus({ preventScroll: true }); },
    });
    const el = document.createElement('div');
    el.className = 'pop pop--time';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Pick a time');
    el.append(picker.el);
    wb.appendChild(el);
    place(el, anchor);
    picker.focus();
  }

  // ---------- AI planner: ask for a list, press Insert, the lines become tasks ----------
  const boardText = () => `The task board "${S.title || 'Untitled'}". ${S.groups.length ? S.groups.map(g => `Section "${g.name}"${g.items.length ? ': ' + g.items.map(i => i.name || 'Untitled').join('; ') : ' (empty)'}`).join('. ') : 'It has no sections yet.'}`;
  // where a dragged task would land: a section, before the row it is over
  function dropAt(x, y, show) {
    const el = x < 0 ? null : shadow.elementFromPoint(x, y), sec = el?.closest('.group'), row = el?.closest('.row--item');
    sheet.querySelectorAll('.group.is-drop').forEach(n => { if (!show || n !== sec) n.classList.remove('is-drop'); });
    if (!sec) return !S.groups.length && el?.closest('.sheet') ? { gid: null } : null;
    if (show) sec.classList.add('is-drop');
    return { gid: sec.dataset.g, before: row?.dataset.id };
  }
  function addTasks(tasks, gid = aiGid, before = null) {
    if (!tasks.length) return;
    let g = S.groups.find(x => x.id === gid) || pageGroups()[0];
    if (!g) { g = freshGroup(); S.groups.push(g); }
    g.collapsed = false; aiGid = g.id;
    const made = tasks.map(x => { const it = newItem(x.name); it.notes = x.notes; if (x.date) it.date = x.date; if (x.time) it.time = x.time; return it; });
    const at = g.items.findIndex(i => i.id === before);
    g.items.splice(at < 0 ? g.items.length : at, 0, ...made);
    save(); render(); if (ai) ai.titleEl.textContent = `Adding to “${g.name}”`;
    toast(`Added ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'} to “${g.name}”`);
  }
  function closeAi() { ai?.destroy(); aiDock?.remove(); ai = aiDock = null; screen.classList.remove('ai-open'); }
  function openAi(gid) {
    const g = S.groups.find(x => x.id === gid) || pageGroups()[0]; aiGid = g?.id || null;
    if (!ai) {
      aiDock = document.createElement('div'); aiDock.className = 'wb-ai'; root.append(aiDock);
      ai = new ChatPanel({
        host, side: 'right', tab: 'Plan', title: 'Plan with AI', voiceList: [{ id: 'planner', name: 'Planner', style: '' }], kind: () => 'tasks', tasksTarget: () => screen.chatCtx.tasks,
        hint: 'Ask a question or for a list, like ten tasks to launch a podcast. Press Insert or drag the tasks into a section. Their descriptions become notes.', placeholder: 'Ask for a list of tasks…  (Enter sends)',
        getDoc: boardText, onClose: closeAi,
      });
      ai.el.querySelector('[aria-label="Move to the other side"]')?.remove();
      aiDock.append(ai.el);
      edgeResize(aiDock, { edge: 'left', key: 'benchroom.aiW', min: 300, max: 720 });
    }
    ai.titleEl.textContent = g ? `Adding to “${g.name}”` : 'Plan with AI';
    screen.classList.add('ai-open'); ai.focus();
  }

  function place(el, anchor) {
    const r = anchor.getBoundingClientRect();
    el.style.left = el.style.top = '0px'; // measured from the corner: near an edge it would be squeezed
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
      <div class="drawer__head"><span class="drawer__title"><input class="drawer__name" data-field="name" data-id="${i.id}" value="${esc(i.name)}" placeholder="Task name" aria-label="Task name"></span><button class="x" data-act="dclose" aria-label="Close">${icon('x', 14)}</button></div>
      <div class="drawer__facts">${lblBtn('status', i)}${lblBtn('label', i)}<button class="drawer__date${isLate(S, i) ? ' is-late' : ''}" data-act="date" data-id="${i.id}">${icon('calendar', 14)}<span>${i.date ? fmtDate(i.date) : 'Set deadline'}</span></button></div>
      ${i.source ? `<div class="drawer__src"><a href="#/canvas/${encodeURIComponent(i.source.canvasId)}">Open the board: ${esc(i.source.title || 'source')}</a></div>` : ''}
      <div class="drawer__body"><slot name="notes"></slot></div>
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
    mountNotes(i, instant);
  }
  async function mountNotes(i, instant) {
    // a box in the page itself (so it is exactly the Pages editor), shown in the drawer through its slot
    const el = document.createElement('div');
    el.slot = 'notes';
    screen.append(el);
    const gone_ = () => drawerId !== i.id || !el.isConnected;
    try {
      const ed = await mountWriter(el, { value: i.notes, placeholder: 'Notes, links, next steps. / for blocks', previews: true, simple: true, onChange: md => {
        i.notes = md; touch(i); save();
        sheet.querySelector(`[data-act="open"][data-id="${i.id}"]`)?.classList.toggle('has', !!md.trim());
      } });
      if (gone_()) { ed.destroy(); el.remove(); return; }
      notesEd = { el, destroy() { ed.destroy(); el.remove(); } };
      if (!instant && !isPhone()) ed.focus();   // on a phone, opening is for reading: the keyboard comes up on a tap
    } catch (e) { el.textContent = 'The editor didn’t load: ' + e.message; }
  }
  // ---------- the list's description (user, 2026-12-31): read under the title, written in the one writing box ----------
  let descEd = null, descOpen = false;
  function descHtml() {
    if (descEd) return '<div class="wb-desc is-editing"><slot name="desc"></slot></div>';
    const text = S.description || '';
    if (!text.trim()) return '<div class="wb-desc is-empty"><button type="button" class="wb-desc__add" data-act="descedit">Add a description</button></div>';
    return `<div class="wb-desc${descOpen ? ' is-open' : ''}"><div class="wb-desc__text" data-act="descedit" tabindex="0" role="button" aria-label="Edit the description">${markdown(text)}</div><button type="button" class="wb-desc__more" data-act="descmore" aria-expanded="${descOpen}">${descOpen ? 'Show less' : 'Show more'}${icon('chevron-down', 14)}</button></div>`;
  }
  // only a text too long for its few lines is cut off and offers the rest
  function fitDesc() {
    const box = sheet.querySelector('.wb-desc__text');
    if (box) box.parentElement.classList.toggle('is-long', descOpen || box.scrollHeight > box.clientHeight + 2);
  }
  async function editDesc() {
    if (descEd) return;
    const el = document.createElement('div');
    el.slot = 'desc';
    const mine = descEd = { el, ed: null };
    screen.append(el);
    render();
    try {
      const ed = await mountWriter(el, { value: S.description || '', placeholder: 'What this list is for. / for blocks', simple: true, onChange: md => { S.description = md; save(); } });
      if (descEd !== mine) return ed.destroy();
      mine.ed = ed; ed.focus();
    } catch (e) { el.textContent = 'The editor didn’t load: ' + e.message; }
  }
  function endDesc() {
    if (!descEd) return;
    descEd.ed?.destroy(); descEd.el.remove(); descEd = null;
    render();
  }
  // a press elsewhere on the list puts the writing away; the box's own menus live outside the list, so they don't
  shadow.addEventListener('pointerdown', e => { if (descEd && !e.composedPath().some(n => n === descEd.el || n.classList?.contains('wb-desc'))) setTimeout(endDesc, 0); });
  shadow.addEventListener('keydown', e => { if (e.target.matches?.('.wb-desc__text') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); editDesc(); } });
  screen.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented && descEd && e.composedPath().includes(descEd.el)) endDesc(); });

  const DRAWER_KEY = 'benchroom.drawerWidth3';
  // one notes box at a time: a box still loading is taken out too, and mountNotes then drops it
  function closeDrawer() { notesEd?.destroy(); notesEd = null; screen.querySelectorAll(':scope > [slot="notes"]').forEach(el => el.remove()); $('.drawer-wrap')?.remove(); drawerId = null; }
  function refreshDrawer() { if (drawerId) openDrawer(drawerId, true); }

  // ---------- actions ----------
  function addGroup() {
    const g = freshGroup();
    S.groups.push(g); save(); tune('New section', 'add'); render(`[data-g="${g.id}"].group__name`);
    sheet.querySelector(`.group__name[data-g="${g.id}"]`)?.select();
  }

  // ---------- the page menu and finding ----------
  const focusFind = () => { const el = sheet.querySelector('.wb-find'); el?.focus({ preventScroll: true }); el?.setSelectionRange(el.value.length, el.value.length); };
  // Small, Medium or Large rows: the phone and the computer each remember their own.
  const SIZE_KEY = 'benchroom.taskSize';
  const sizes = () => { try { return JSON.parse(localStorage.getItem(SIZE_KEY)) || {}; } catch { return {}; } };
  const device = () => (wide.matches ? 'desktop' : 'phone');
  const size = () => (embed ? 's' : null) || sizes()[device()] || (wide.matches ? 'm' : 's');
  const applySize = () => { wb.dataset.size = size(); };
  const setSize = v => { localStorage.setItem(SIZE_KEY, JSON.stringify({ ...sizes(), [device()]: v })); applySize(); render(); };
  const openFind = () => { if (!wide.matches) { dock.querySelector('input').focus(); return; } findOpen = true; render(focusFind); };
  const closeFind = () => { findOpen = false; query = ''; render(); };
  const onFindKey = e => {
    if (!screen.getClientRects().length) return; // this tab is in the background
    const key = e.key.toLowerCase(), t = e.composedPath()[0];
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'z' || key === 'y')) {
      if (t.matches?.('input:not([type=checkbox]):not([type=radio]), textarea, [contenteditable="true"], [contenteditable="true"] *') && typed.has(t.closest('[contenteditable="true"]') || t)) return; // words just typed are the field's to undo
      e.preventDefault(); (key === 'y' || e.shiftKey ? redo : undo)();
    }
    else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === 'f') { e.preventDefault(); openFind(); }
    else if (e.key === 'Escape' && findOpen && e.composedPath()[0].classList?.contains('wb-find')) closeFind();
  };
  function openMenu(anchor) {
    const all = S.groups.flatMap(g => g.items), dn = doneId(S);
    const done = dn ? all.filter(i => i.status === dn).length : 0, late = all.filter(i => isLate(S, i)).length;
    openFileMenu(anchor, [
      { head: [`${all.length} ${all.length === 1 ? 'task' : 'tasks'}`, `${done} done`, late ? `${late} late` : ''].filter(Boolean).join(' · ') },
      { label: 'Find a task (Ctrl+F)', icon: 'search', run: openFind },
      { label: 'Undo (Ctrl+Z)', icon: 'undo', disabled: !past.length, run: undo },
      !embed && { label: 'Bring back removed tasks', icon: 'retry', run: () => bringBack(anchor) },
      { label: 'Filter', icon: 'filter', run: () => { fltOpen = true; render(); } },
      !isPhone() && { label: 'Plan with AI', icon: 'ai-chat', run: () => openAi(pageGroups()[0]?.id) },
      '-', { head: 'Size' },
      ...[['s', 'Small'], ['m', 'Medium'], ['l', 'Large']].map(([v, name]) => ({ label: `${name}${size() === v ? '  ✓' : ''}`, icon: `len-${{ s: 'short', m: 'medium', l: 'long' }[v]}`, run: () => setSize(v) })),
      '-', { head: 'View' },
      { label: `List${view === 'list' ? '  ✓' : ''}`, icon: 'list', run: () => { view = 'list'; render(); } },
      { label: `Calendar${view === 'cal' ? '  ✓' : ''}`, icon: 'calendar', run: () => { view = 'cal'; render(); } },
      !isPhone() && view === 'list' && S.groups.length && { label: 'Columns', icon: 'columns', run: () => openColMenu(anchor.isConnected ? anchor : sheet.querySelector('.wb-more'), S.groups[0].id) },
      view === 'list' && pageGroups().length && { label: pageGroups().some(g => !g.collapsed) ? 'Collapse all' : 'Expand all', icon: 'chevron-down', run: () => { const open = pageGroups().some(g => !g.collapsed); S.groups.forEach(g => { g.collapsed = open; }); save(); render(); } },
      ...fileItems({
        host, kind: 'workbench', fileId, meta, title: () => cleanTitle(S.title), print: true,
        duplicate: async () => { await flush(); const title = `${cleanTitle(S.title)} copy`; return drive.createFile(fileName(title, 'workbench'), { ...S, title }); },
        download: { label: 'Download as spreadsheet', run: () => download(`${cleanTitle(S.title)}.csv`, `\ufeff${toCsv(S)}`, 'text/csv') },
        stop: () => { gone = true; clearTimeout(saveT); return writing; }, resume: () => { gone = false; if (dirty) save(); },
      }),
    ]);
  }

  // ---------- toolbar, filter, calendar ----------
  function toolsHtml() {
    const chips = col => `<div class="flt-sec"><span class="flt-h">${COLS[col]}</span><span class="flt-g">${chipList(col)}</span></div>`;
    const chipList = col => [...S.labels[col], { id: 'none', name: 'No label', color: 'var(--blank)' }].map(l => {
      const k = `${col}:${l.id}`;
      return `<button class="fchip${flt.has(k) ? ' is-on' : ''}" style="--c:${l.id === 'none' ? '#E7E7EA' : l.color};--fg:${l.id === 'none' || lum(l.color) > .5 ? '#111' : '#fff'}" data-act="flt" data-k="${k}" aria-pressed="${flt.has(k)}" title="${COLS[col]}: ${esc(l.name)}">${esc(l.name)}</button>`;
    }).join('');
    return `<div class="wb-tools">
      ${findOpen ? `<input class="wb-find" data-field="find" value="${esc(query)}" placeholder="Find a task" aria-label="Find a task">` : ''}
      <div class="flt">
        <button class="tbtn flt-btn${flt.size ? ' has-on' : ''}" data-act="fltmenu" title="Filter" aria-haspopup="true" aria-expanded="${fltOpen}">${icon('filter', 14)}<span class="vh">Filter</span>${flt.size ? `<span>${flt.size}</span>` : ''}${icon('chevron-down', 14)}</button>
        ${fltOpen ? `<div class="flt-pop" role="dialog" aria-label="Filter tasks">${chips('status')}${S.labels.label.length ? chips('label') : ''}${chips('priority')}${flt.size ? '<button class="flt-clear" data-act="fltclear">Clear filters</button>' : ''}</div>` : ''}
      </div>
      <div class="seg" role="group" aria-label="View" data-v="${view === 'cal' ? 'cal' : 'list'}"><button data-act="view" data-v="list" title="List" aria-pressed="${view === 'list'}" class="${view === 'list' ? 'on' : ''}">${icon('list', 16)}<span class="vh">List</span></button><button data-act="view" data-v="cal" title="Calendar" aria-pressed="${view === 'cal'}" class="${view === 'cal' ? 'on' : ''}">${icon('calendar', 16)}<span class="vh">Calendar</span></button></div>
      <button class="tbtn wb-bell" data-act="bell" data-bell="1" aria-label="Notifications" aria-haspopup="dialog" title="Notifications">${icon('bell', 16)}${dueCount() ? `<i class="wb-bell__n">${dueCount() > 9 ? '9+' : dueCount()}</i>` : ''}</button>
      <button class="tbtn wb-more" data-act="more" aria-haspopup="menu" aria-label="Page menu" title="Page menu">${icon('more', 20)}</button>
    </div>`;
  }

  const collapseHtml = () => (view === 'list' && S.groups.length ? `<button class="tbtn wb-collapse" data-act="collapseall" title="${pageGroups().some(g => !g.collapsed) ? 'Collapse all' : 'Expand all'}">${S.groups.some(g => !g.collapsed) ? `${icon('collapse', 14)}<span class="vh">Collapse all</span>` : `${icon('expand', 14)}<span class="vh">Expand all</span>`}</button>` : '');

  // the month is the app's one calendar (calendar-view.js): kept between repaints, put back into the sheet each time
  let monthCal = null;
  const chipOf = i => {
    const st = label('status', i.status), day = i.date ? new Date(`${i.date}T00:00`) : new Date(new Date().setHours(0, 0, 0, 0));
    return { id: i.id, title: i.name || 'Untitled', start: day, end: new Date(+day + 86340000), allDay: true, color: i.color || st?.color || '#D9D9D9', late: isLate(S, i) };
  };
  function paintMonth() {
    const host_ = sheet.querySelector('.wb-cal');
    if (!host_) return;
    const tasks = () => S.groups.flatMap(g => g.items).filter(matches);
    monthCal ||= createCalendar({
      head: true, view: 'month', max: Infinity, timeless: true, scroller: screen,
      items: () => tasks().filter(i => i.date).map(chipOf),
      shelf: { label: 'No date · drag onto a day', empty: 'Everything has a date.', items: () => tasks().filter(i => !i.date).map(chipOf) },
      onPick: item => openDrawer(item.id),
      onMove: (item, start) => {
        const { i } = findItem(item.id), to = start ? localDay(start) : null;
        if (!i || (i.date || null) === to) return;
        i.date = to; if (!to || (i.start && i.start >= to)) i.start = null;
        tune('Date set', 'drop'); touch(i); save(); render();
      },
      onCreate: start => {
        const g = pageGroups()[0] || S.groups[0];
        if (!g) return toast('Make a section first.');
        const item = newItem(''); item.date = localDay(start); g.items.push(item); touch(item); save(); tune('New task', 'add'); render(); openDrawer(item.id);
      },
    });
    host_.append(monthCal.el);
    monthCal.paint();
  }

  // ---------- dragging a task by its grip ----------
  // The row lifts off and follows the pointer; the other rows slide out of the way as you move, so the gap always shows
  // where it will land. Dropping settles it into the gap. Escape puts it back.
  let rowDrag = null;
  const EASE = 'cubic-bezier(.2, 0, 0, 1)';
  function flipRows(row, change) {
    const els = [...sheet.querySelectorAll('.group .row, .add-group')].filter(r => r !== row);
    const first = new Map(els.map(r => [r, r.getBoundingClientRect()]));
    els.forEach(r => r.getAnimations().forEach(a => a.cancel()));
    change();
    for (const r of els) {
      const a = first.get(r), b = r.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
      if (Math.abs(dx) < .5 && Math.abs(dy) < .5) continue;
      r.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 190, easing: EASE });
    }
  }
  function startRowDrag(e, grip) {
    const row = grip.closest('.row--item'); if (!row || rowDrag) return;
    e.preventDefault();
    const rect = row.getBoundingClientRect();
    rowDrag = { row, id: row.dataset.id, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, dx: e.clientX - rect.left, dy: e.clientY - rect.top, w: rect.width, h: rect.height,
      home: { parent: row.parentNode, next: row.nextSibling }, lifted: false, ghost: null, raf: 0 };
    addEventListener('pointermove', onRowMove, true);
    addEventListener('pointerup', onRowUp, true);
    addEventListener('pointercancel', onRowUp, true);
    addEventListener('keydown', onRowKey, true);
  }
  function liftRow() {
    const d = rowDrag;
    d.ghost = carry({ host: wb, pieces: [...d.row.children].filter(c => !c.matches('.row-del')).map(c => [c]), x: d.sx, y: d.sy });
    d.from = d.row.getBoundingClientRect(); d.lifted = true; tune('Pick up task', 'lift');
    d.row.classList.add('is-placeholder'); wb.classList.add('is-dragging-row');
    document.activeElement?.blur?.(); shadow.activeElement?.blur?.();
    const tick = () => {
      if (!rowDrag) return;
      autoScroll(); d.ghost.move(d.x, d.y);
      // carried out of the table, onto whatever holds it: the row goes back to where it was while the other side shows where it would land
      if (embed?.drag?.move(d.x, d.y, findItem(d.id).i)) { if (d.home.parent.isConnected && (d.row.parentNode !== d.home.parent || d.row.nextSibling !== d.home.next)) flipRows(d.row, () => d.home.parent.insertBefore(d.row, d.home.next)); }
      else reorderRow();
      d.raf = requestAnimationFrame(tick);
    };
    d.raf = requestAnimationFrame(tick);
  }
  function autoScroll(d = rowDrag) {
    const r = screen.getBoundingClientRect(), edge = 72;
    const up = d.y - (r.top + edge), down = d.y - (r.bottom - edge);
    if (up < 0) screen.scrollTop -= Math.min(20, Math.pow(Math.min(1, -up / edge), 2) * 22 + 1);
    else if (down > 0) screen.scrollTop += Math.min(20, Math.pow(Math.min(1, down / edge), 2) * 22 + 1);
  }
  // Which section and which place in it the dragged row is over, judged by the middle of the lifted row.
  function reorderRow() {
    const d = rowDrag, cy = d.y - d.dy + d.h / 2;
    const groups = [...sheet.querySelectorAll('.group')].filter(g => !g.classList.contains('is-collapsed'));
    if (!groups.length) return;
    let best = null, bestDist = Infinity;
    for (const g of groups) { const r = g.getBoundingClientRect(), dist = cy < r.top ? r.top - cy : cy > r.bottom ? cy - r.bottom : 0; if (dist < bestDist) { best = g; bestDist = dist; } }
    const rows = [...best.querySelectorAll('.row--item')].filter(r => r !== d.row);
    const before = rows.find(r => { const b = r.getBoundingClientRect(); return cy < b.top + b.height / 2; });
    const ref = before || best.querySelector('.row--add');
    if (!ref || (ref.parentNode === d.row.parentNode && ref === d.row.nextElementSibling)) return;
    flipRows(d.row, () => ref.parentNode.insertBefore(d.row, ref));
    BLEEPS.slot();
  }
  function onRowMove(e) {
    const d = rowDrag; if (!d) return;
    d.x = e.clientX; d.y = e.clientY;
    if (!d.lifted && Math.hypot(d.x - d.sx, d.y - d.sy) > 4) liftRow();
    if (d.lifted) e.preventDefault();
  }
  const onRowUp = e => endRowDrag(e.type !== 'pointercancel');
  const onRowKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endRowDrag(false); } };
  function endRowDrag(commit) {
    const d = rowDrag; if (!d) return;
    rowDrag = null; cancelAnimationFrame(d.raf);
    removeEventListener('pointermove', onRowMove, true); removeEventListener('pointerup', onRowUp, true);
    removeEventListener('pointercancel', onRowUp, true); removeEventListener('keydown', onRowKey, true);
    if (!d.lifted) return;
    const { row, ghost } = d; if (commit) tune('Put down task', 'drop'); else BLEEPS.flyHome();
    embed?.drag?.leave();
    if (commit && embed?.drag?.drop(d.x, d.y, findItem(d.id).i)) {
      ghost.remove(); wb.classList.remove('is-dragging-row'); row.classList.remove('is-placeholder'); render();
      return;
    }
    if (commit) {
      const to = S.groups.find(x => x.id === row.closest('.group')?.dataset.g), { g: from, i } = findItem(d.id);
      if (to && i) {
        from.items = from.items.filter(x => x !== i);
        const asRow = el => (el?.classList?.contains('row--item') ? el : null), next = asRow(row.nextElementSibling), prev = asRow(row.previousElementSibling);
        const idx = next ? to.items.findIndex(x => x.id === next.dataset.id) : prev ? to.items.findIndex(x => x.id === prev.dataset.id) + 1 : to.items.length;
        to.items.splice(idx < 0 ? to.items.length : idx, 0, i); touch(i); save();
      }
    } else if (d.home.parent?.isConnected) flipRows(row, () => d.home.parent.insertBefore(row, d.home.next));
    const land = row.getBoundingClientRect();
    const done = () => { wb.classList.remove('is-dragging-row'); row.classList.remove('is-placeholder'); if (commit) render(); };
    ghost.drop(land.left - d.from.left, land.top - d.from.top).then(done);
  }
  shadow.addEventListener('pointerdown', e => {
    if (e.button === 0 && !modified(e) && e.composedPath()[0]?.closest?.('.row--item > .cb')) { e.preventDefault(); startTickDrag(e); return; }
    const grip = e.composedPath()[0]?.closest?.('.grip');
    if (grip && e.button === 0) startRowDrag(e, grip);
    const ggrip = e.composedPath()[0]?.closest?.('.ggrip');
    if (ggrip && e.button === 0) startSecDrag(e, ggrip);
  });

  // ---------- dragging a section by its handle: the same lift as a task ----------
  // The sections fold to their title bars while one is carried, so any place is within reach. The bar lifts off and follows the
  // pointer up and down, the others slide out of its way, and Esc puts it back.
  let secDrag = null;
  const headOf = el => el.querySelector('.row--ghead');
  const sectionEls = () => [...sheet.querySelectorAll(':scope > .group')];
  function flipSecs(change) {
    const els = [...sectionEls(), sheet.querySelector('.add-group')].filter(Boolean);
    const first = new Map(els.map(x => [x, x.getBoundingClientRect().top]));
    els.forEach(x => x.getAnimations().forEach(a => a.cancel()));
    change();
    for (const x of els) { const dy = first.get(x) - x.getBoundingClientRect().top; if (Math.abs(dy) >= .5) x.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 190, easing: EASE }); }
  }
  function startSecDrag(e, grip) {
    const sec = grip.closest('.group'); if (!sec || secDrag || rowDrag) return;
    e.preventDefault();
    const r = headOf(sec).getBoundingClientRect();
    secDrag = { sec, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height, home: sec.nextSibling, lifted: false, ghost: null, raf: 0 };
    addEventListener('pointermove', onSecMove, true); addEventListener('pointerup', onSecUp, true);
    addEventListener('pointercancel', onSecUp, true); addEventListener('keydown', onSecKey, true);
  }
  function liftSec() {
    const d = secDrag, head = headOf(d.sec);
    document.activeElement?.blur?.(); shadow.activeElement?.blur?.();
    d.ghost = carry({ host: wb, pieces: [...head.children].map(c => [c]), x: d.sx, y: d.sy });
    d.from = head.getBoundingClientRect(); d.lifted = true; tune('Pick up task', 'lift');
    // fold, then keep the carried bar where it was on the screen
    const top = head.getBoundingClientRect().top;
    wb.classList.add('is-dragging-sec'); d.sec.classList.add('is-placeholder');
    screen.scrollTop += head.getBoundingClientRect().top - top;
    const gap = top - head.getBoundingClientRect().top;
    if (gap > 0) sheet.style.marginTop = `${gap}px`;
    const tick = () => { if (!secDrag) return; autoScroll(d); d.ghost.move(d.x, d.y); reorderSec(); d.raf = requestAnimationFrame(tick); };
    d.raf = requestAnimationFrame(tick);
  }
  function reorderSec() {
    const d = secDrag, cy = d.y - d.dy + d.h / 2;
    const others = sectionEls().filter(x => x !== d.sec);
    const before = others.find(x => { const b = x.getBoundingClientRect(); return cy < b.top + b.height / 2; });
    const ref = before || sheet.querySelector(':scope > .add-group');
    if (ref === d.sec.nextElementSibling) return;
    flipSecs(() => sheet.insertBefore(d.sec, ref));
    BLEEPS.slot();
  }
  function onSecMove(e) {
    const d = secDrag; if (!d) return;
    d.x = e.clientX; d.y = e.clientY;
    if (!d.lifted && Math.hypot(d.x - d.sx, d.y - d.sy) > 4) liftSec();
    if (d.lifted) e.preventDefault();
  }
  const onSecUp = e => endSecDrag(e.type !== 'pointercancel');
  const onSecKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endSecDrag(false); } };
  function endSecDrag(commit) {
    const d = secDrag; if (!d) return;
    secDrag = null; cancelAnimationFrame(d.raf);
    removeEventListener('pointermove', onSecMove, true); removeEventListener('pointerup', onSecUp, true);
    removeEventListener('pointercancel', onSecUp, true); removeEventListener('keydown', onSecKey, true);
    if (!d.lifted) return;
    const { sec, ghost } = d; tune('Put down task', 'drop');
    if (commit) {
      const order = sectionEls().map(x => x.dataset.g);
      const mine = pageGroups();
      if (order.join() !== mine.map(g => g.id).join()) { // this page's sections change places among themselves
        const sorted = [...mine].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
        let n = 0; S.groups = S.groups.map(g => (onPage(g) ? sorted[n++] : g)); save();
      }
    } else flipSecs(() => sheet.insertBefore(sec, d.home));
    const land = headOf(sec).getBoundingClientRect();
    const done = () => {
      wb.classList.remove('is-dragging-sec'); sec.classList.remove('is-placeholder'); sheet.style.marginTop = '';
      screen.scrollTop += headOf(sec).getBoundingClientRect().top - land.top;   // open again around the place it landed
    };
    ghost.drop(land.left - d.from.left, land.top - d.from.top).then(done);
  }

  // ---------- opening and closing a section: in steps, one row after another ----------
  let foldRun = 0;
  const STEP = 'steps(3, end)';
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  // Leaving is arriving played backwards (GAME-FEEL): what goes shrinks away in its place, then the rest close up in steps.
  function goneBy(els) {
    els = els.filter(Boolean);
    if (calm() || !els.length) return render();
    els.forEach(el => { el.style.pointerEvents = 'none'; el.animate(SHUT, { duration: BEAT * 3, fill: 'forwards' }); });
    setTimeout(() => {
      const key = el => el.matches('.row--item') ? `r${el.dataset.id}` : el.matches('.group') ? `g${el.dataset.g}` : null;
      const rest = () => [...sheet.querySelectorAll('.row--item, .group')];
      const was = new Map(rest().map(el => [key(el), el.getBoundingClientRect().top]));
      render();
      for (const el of rest()) {
        const dy = was.get(key(el)) - el.getBoundingClientRect().top;
        if (Math.abs(dy) > .5 && (el.matches('.group') || !el.closest('.group').getAnimations().length))
          el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: BEAT * 3, easing: 'steps(3, end)' });
      }
    }, BEAT * 3);
  }
  const rowsOf = ids => ids.map(id => sheet.querySelector(`.row--item[data-id="${id}"]`));
  const groupEl = id => sheet.querySelector(`.group[data-g="${id}"]`);
  const bodyRows = el => [...el.querySelectorAll('.tbl > :not(.row--ghead)')].filter(r => r.offsetHeight);
  const headHeight = el => el.querySelector('.row--ghead').offsetHeight;
  // Rows come in from the top (or leave from the bottom) a beat apart, and the section's height follows in the same jerks.
  function playFold(el, open) {
    const rows = bodyRows(el); if (!rows.length) return 0;
    const gap = Math.min(45, 320 / rows.length), each = 150, total = Math.round(each + gap * (rows.length - 1));
    const from = [{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }];
    rows.forEach((r, n) => r.animate(open ? from : [...from].reverse(), { duration: each, delay: gap * (open ? n : rows.length - 1 - n), easing: STEP, fill: 'both' }));
    const full = el.offsetHeight, shut = headHeight(el), heights = [{ height: `${shut}px`, overflow: 'hidden' }, { height: `${full}px`, overflow: 'hidden' }];
    el.animate(open ? heights : heights.reverse(), { duration: total, easing: `steps(${Math.max(3, Math.min(10, rows.length))}, end)`, fill: open ? 'none' : 'forwards' });
    return total;
  }
  function setFold(groups, collapsed) {
    const changing = groups.filter(g => g.collapsed !== collapsed);
    for (const g of changing) g.collapsed = collapsed;
    if (!changing.length) return;
    tune(collapsed ? 'Fold section' : 'Unfold section');
    save();
    const run = ++foldRun;
    if (still.matches || query) { render(); return; }
    if (!collapsed) { render(); changing.forEach(g => { const el = groupEl(g.id); if (el) playFold(el, true); }); return; }
    let wait = 0;
    for (const g of changing) {
      const el = groupEl(g.id); if (!el) continue;
      el.querySelector('.group__chev').innerHTML = icon('chevron-right', 18);
      wait = Math.max(wait, playFold(el, false));
    }
    setTimeout(() => { if (run === foldRun) render(); }, wait);
  }

  // ---------- dragging a column by its handle: the same lift as a task ----------
  // The whole column lifts off (this section's header, cells and total) and follows the pointer sideways; the other columns
  // slide out of its way as it passes them, so the gap always shows where it will land. Every section changes together.
  let colDrag = null;
  const colCells = (gEl, c) => [...gEl.querySelectorAll(c === 'name' ? '.row > .col-name, .row--item > .namecell, .row--item > .open, .row--sum > .addcell' : `.row > .col-${c}`)];
  function applyColVars(order) { const vars = colVarMap(order); sheet.querySelectorAll('.group').forEach(el => { for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v); }); }
  function flipCols(change) {
    const els = [...sheet.querySelectorAll('.group .row > *')];
    const first = new Map(els.map(r => [r, r.getBoundingClientRect()]));
    els.forEach(r => r.getAnimations().forEach(a => a.cancel()));
    change();
    for (const r of els) {
      const a = first.get(r), b = r.getBoundingClientRect(), dx = a.left - b.left;
      if (Math.abs(dx) < .5) continue;
      r.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 190, easing: EASE });
    }
  }
  function startColDrag(e, ch) {
    if (colDrag || e.button !== 0) return;
    e.preventDefault();
    colDrag = { col: ch.dataset.col, gEl: ch.closest('.group'), x: e.clientX, sx: e.clientX, sy: e.clientY, order: S.colOrder.slice(), start: S.colOrder.slice(), lifted: false, ghost: null, raf: 0 };
    addEventListener('pointermove', onColMove, true); addEventListener('pointerup', onColUp, true);
    addEventListener('pointercancel', onColUp, true); addEventListener('keydown', onColKey, true);
  }
  function liftCol() {
    const d = colDrag, cells = colCells(d.gEl, d.col).filter(c => c.offsetHeight), rs = cells.map(c => c.getBoundingClientRect());
    const L = Math.min(...rs.map(r => r.left)), R = Math.max(...rs.map(r => r.right));
    Object.assign(d, { cells, left: L, w: R - L, dx: d.sx - L });
    const lines = new Map();   // one part for each line, so the column trails after the hand
    for (const c of cells) lines.set(c.parentElement, [...(lines.get(c.parentElement) || []), c]);
    d.ghost = carry({ host: wb, pieces: [...lines.values()], x: d.sx, y: d.sy, axis: 'x' });
    d.lifted = true; play('lift');
    cells.forEach(c => c.classList.add('is-colph')); wb.classList.add('is-dragging-col');
    document.activeElement?.blur?.(); shadow.activeElement?.blur?.();
    const tick = () => { if (!colDrag) return; d.ghost.move(d.x, d.sy); reorderCols(); d.raf = requestAnimationFrame(tick); };
    d.raf = requestAnimationFrame(tick);
  }
  function reorderCols() {
    const d = colDrag, cx = d.x - d.dx + d.w / 2;
    const others = d.order.filter(c => c !== d.col);
    const mids = others.map(c => { const rs = colCells(d.gEl, c).map(el => el.getBoundingClientRect()); return (Math.min(...rs.map(r => r.left)) + Math.max(...rs.map(r => r.right))) / 2; });
    let at = mids.findIndex(m => cx < m); if (at < 0) at = others.length;
    if (others[0] === 'name') at = Math.max(1, at);   // nothing goes in front of it
    const next = [...others.slice(0, at), d.col, ...others.slice(at)];
    if (next.join() === d.order.join()) return;
    flipCols(() => { d.order = next; applyColVars(next); });
  }
  function onColMove(e) {
    const d = colDrag; if (!d) return;
    d.x = e.clientX;
    if (!d.lifted && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4) liftCol();
    if (d.lifted) e.preventDefault();
  }
  const onColUp = e => endColDrag(e.type !== 'pointercancel');
  const onColKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endColDrag(false); } };
  function endColDrag(commit) {
    const d = colDrag; if (!d) return;
    colDrag = null; cancelAnimationFrame(d.raf);
    removeEventListener('pointermove', onColMove, true); removeEventListener('pointerup', onColUp, true);
    removeEventListener('pointercancel', onColUp, true); removeEventListener('keydown', onColKey, true);
    if (!d.lifted) return;
    if (commit) { if (d.order.join() !== S.colOrder.join()) { S.colOrder = d.order; save(); } }
    else if (d.order.join() !== d.start.join()) flipCols(() => applyColVars(d.start));
    const land = Math.min(...colCells(d.gEl, d.col).filter(c => c.offsetHeight).map(c => c.getBoundingClientRect().left));
    const done = () => { wb.classList.remove('is-dragging-col'); d.cells.forEach(c => c.classList.remove('is-colph')); if (commit) render(); };
    d.ghost.drop(land - d.left).then(done);

  }
  shadow.addEventListener('pointerdown', e => {
    const ch = e.composedPath()[0]?.closest?.('.ch[data-col]');
    if (ch && ch.dataset.col !== 'name') startColDrag(e, ch);   // the Task column never moves (a rule, CLAUDE.md)
  });

  function onClick(e) {
    const t = e.target.closest?.('[data-act]');
    if (pop && !e.target.closest?.('.pop, .cpop, .ipop') && !(t && (t.dataset.act === 'pick' || t.dataset.act === 'colmenu' || t.dataset.act === 'date' || t.dataset.act === 'time'))) closePop();
    if (fltOpen && !e.target.closest?.('.flt, .wb-dock__flt')) closeFlt();
    if (!t) return;
    const a = t.dataset.act, id = t.dataset.id, gid = t.dataset.g;
    const g = gid && S.groups.find(x => x.id === gid);
    switch (a) {
      case 'tcol': { if (cpEl && cpFor === t) closeColor(); else openTaskColor(t, findItem(id).i); break; }
      case 'pick': {
        if (pop && pop.itemId === id && pop.col === t.dataset.col) { closePop(); break; }
        openPop(t.dataset.col, id, t); break;
      }
      case 'set': {
        const { i } = findItem(pop.itemId), col = pop.col, next = t.dataset.lid || null, anchor = pop.anchor;
        const was = i ? i[col] : null;
        if (i) change(i.id, { [col]: next });
        const badge = col === 'priority' && was && !next ? anchor?.querySelector('.pb') : null;   // a built-in badge turns out; a custom label just goes
        closePop();
        if (col === 'priority' && next && next !== was && i && builtinLevel(next) >= 0) badgeIn = { id: i.id };
        const redraw = () => { render(); refreshDrawer(); badgeIn = null; };
        if (badge) { badge.classList.add('pb-out'); setTimeout(redraw, 230); } else redraw();
        break;
      }
      case 'ledit': openPop(pop.col, pop.itemId, pop.anchor, true); break;
      case 'lcopy': copyLabels(t); break;
      case 'ctick': tickLabels(t.closest('.pop'), [t], t.getAttribute('aria-checked') !== 'true'); break;
      case 'call': tickLabels(t.closest('.pop'), [...t.closest('.pop').querySelectorAll('.chip')], pop.offer.picked.size < pop.offer.labels.length); break;
      case 'cgo': addPicked(); break;
      case 'ldone': closePop(); render(); refreshDrawer(); break;
      case 'lnew': {
        const ls = S.labels[pop.col];
        const nl = { id: `l_${uid()}`, name: 'New label', color: PALETTE[(ls.length * 5) % PALETTE.length] };
        ls.push(nl);
        const mine = findItem(pop.itemId).i;   // a label written from a task with none is that task's
        if (pop.col === 'label' && mine && !mine.label) { change(mine.id, { label: nl.id }); render(); pop.anchor = sheet.querySelector(`.lbl--label[data-id="${mine.id}"]`) || pop.anchor; }
        save(); openPop(pop.col, pop.itemId, pop.anchor, true);
        const ins = $$('.pop input'); ins[ins.length - 1]?.select(); break;
      }
      case 'lcolor': { if (cpEl && cpFor === t) { closeColor(); break; } openColor(t, S.labels[pop.col].find(x => x.id === t.dataset.lid), pop.col); break; }
      case 'licons': { if (ipEl && ipFor === t) closeIcons(); else { t.closest('.edit-row').parentElement.querySelectorAll('.edit-row').forEach(r => r.classList.remove('is-menu')); openIcons(t, S.labels[pop.col].find(x => x.id === t.closest('.edit-row').dataset.lid)); } break; }
      case 'lpick': {
        const col = pop.col, l = S.labels[col].find(x => x.id === t.dataset.lid), row = $(`.pop:not([data-closing]) .edit-row[data-lid="${t.dataset.lid}"]`);
        l.icon = t.dataset.icon; save();
        row.querySelector('.licon').innerHTML = stIcon(l) || icon('plus', 14);
        closeIcons();
        sheet.querySelectorAll(`.lbl--${col}`).forEach(b => { if (findItem(b.dataset.id).i?.[col] === l.id) b.innerHTML = `${stIcon(l)}<span class="lbl__t">${esc(l.name)}</span>`; });
        break;
      }
      case 'lmore': { const row = t.closest('.edit-row'), was = row.classList.contains('is-menu'); row.parentElement.querySelectorAll('.edit-row.is-menu').forEach(r => r.classList.remove('is-menu')); if (!was) row.classList.add('is-menu'); break; }
      case 'ldel': {
        const col = pop.col, lid = t.dataset.lid, p = pop;
        const finish = () => {
          S.labels[col] = S.labels[col].filter(x => x.id !== lid);
          S.groups.forEach(gg => gg.items.forEach(i => { if (i[col] === lid) { i[col] = null; touch(i); } }));
          save(); if (pop === p) openPop(col, p.itemId, p.anchor, true);
        };
        const badge = col === 'priority' ? t.closest('.edit-row')?.querySelector('.pb') : null;
        if (badge) { badge.classList.add('pb-out'); setTimeout(finish, 230); } else finish();
        break;
      }
      case 'sel': { t.checked ? sel.add(id) : sel.delete(id); syncSel(); break; }
      case 'sub': { const { g: gg, i } = findItem(id); if (i) { setSub(gg, i, true); render(); play('select'); } break; }
      case 'selall': { const on = t.checked; g.items.filter(matches).forEach(i => (on ? sel.add(i.id) : sel.delete(i.id))); syncSel(); break; }
      case 'bulkclear': sel.clear(); syncSel(); break;
      case 'idel': {
        const { g: gg, i } = findItem(id); if (!i) break;
        const removed = [{ gid: gg.id, idx: gg.items.indexOf(i), item: i }];
        gg.items = gg.items.filter(x => x !== i); sel.delete(id); save(); play('delete'); goneBy(rowsOf([id]));
        toast(`Deleted “${i.name || 'task'}”`, { label: 'Undo', run: () => restoreItems(removed) }); break;
      }
      case 'bulkdel': {
        const n = sel.size, removed = [];
        S.groups.forEach(gg => { gg.items.forEach((item, idx) => { if (sel.has(item.id)) removed.push({ gid: gg.id, idx, item }); }); gg.items = gg.items.filter(i => !sel.has(i.id)); });
        sel.clear(); save(); play('delete'); goneBy(rowsOf(removed.map(x => x.item.id))); toast(`Deleted ${n} ${n === 1 ? 'task' : 'tasks'}`, { label: 'Undo', run: () => restoreItems(removed) }); break;
      }
      case 'descedit': if (!e.target.closest('a')) editDesc(); break;
      case 'descmore': descOpen = !descOpen; render(); break;
      case 'collapse': setFold([g], !g.collapsed); break;
      case 'addtask': { if (g.collapsed) { g.collapsed = false; save(); } render(() => addBox(g.id)); break; }
      case 'collapseall': setFold(pageGroups(), pageGroups().some(x => !x.collapsed)); break;
      case 'view': {
        const moved = view !== t.dataset.v; view = t.dataset.v; render();
        if (moved) sheet.querySelector('.wb-head .seg')?.classList.add('is-moving'); // the knob slides over, it doesn't jump
        break;
      }
      case 'flt': { const k = t.dataset.k; flt.has(k) ? flt.delete(k) : flt.add(k); render(); break; }
      case 'fltclear': flt.clear(); render(); break;
      case 'fltmenu': if (fltOpen) closeFlt(); else { fltOpen = true; render(); } break;
      case 'gcolor': g.color = GROUP_COLORS[(GROUP_COLORS.indexOf(g.color) + 1) % GROUP_COLORS.length]; save(); render(); break;
      case 'gcopy': copyTasks(gid); break;
      case 'gdel': {
        const run = () => {
          const at = S.groups.indexOf(g);
          g.items.forEach(i => sel.delete(i.id)); S.groups = S.groups.filter(x => x !== g); save(); tune('Swept away', 'delete'); goneBy([groupEl(g.id)]);
          toast(`Deleted “${g.name || 'section'}”`, { label: 'Undo', run: () => { S.groups.splice(Math.min(at, S.groups.length), 0, g); save(); render(); } });
        };
        const gEl = t.closest('.group'); // stays red while you are asked
        gEl?.classList.add('is-asking');
        if (g.items.length) confirmDialog({ title: `Delete “${g.name}”?`, message: `Its ${g.items.length} ${g.items.length === 1 ? 'task goes' : 'tasks go'} with it.`, confirm: 'Delete', danger: true }).then(ok => { gEl?.classList.remove('is-asking'); if (ok) run(); });
        else run();
        break;
      }
      case 'addgroup': addGroup(); break;
      case 'undo': undo(); break;
      case 'open': openDrawer(id); break;
      case 'dclose': closeDrawer(); render(); break;
      case 'date': {
        if (pop?.kind === 'date' && pop.itemId === id) closePop(); else openDatePop(id, t); break;   // the same button again closes it
      }
      case 'time': {
        if (pop?.kind === 'time' && pop.itemId === id) closePop(); else openTimePop(id, t); break;
      }
      case 'addopen': { const row = t.closest('.row--sum'), inp = row?.querySelector('.add-input'); if (!inp) break; row.classList.add('is-adding'); inp.tabIndex = 0; inp.focus(); break; }
      case 'colmenu': { if (pop?.kind === 'cols') closePop(); else openColMenu(t, gid); break; }
      case 'coltoggle': {
        const c = t.dataset.col, at = pop.gid;
        tune(S.colOrder.includes(c) ? 'Swept away' : 'Column in');
        S.colOrder = S.colOrder.includes(c) ? S.colOrder.filter(x => x !== c) : [...S.colOrder, c];
        save(); closePop(); render();
        const btn = sheet.querySelector(`.group[data-g="${at}"] [data-act="colmenu"]`); if (btn) openColMenu(btn, at, true);
        break;
      }
      case 'ai': openAi(gid); break;
      case 'more': openMenu(t); break;
      case 'back': host.navigate('#/'); break;
      case 'bell': document.querySelector('.chrome .bell')?.click(); break;   // the bar is hidden on a phone, its panel is not
      case 'cleardate': { change(id, { date: null, start: null }); render(); break; }
    }
  }

  function onInput(e) {
    const t = e.target, f = t.dataset?.field;
    if (!f) return;
    if (f === 'find') { query = t.value; render(focusFind); return; }
    if (f === 'dockfind') { query = t.value; render(); return; }
    if (f === 'title') {
      S.title = t.value; save();
      const c = sheet.querySelector('.wb-crumb b'); if (c) c.textContent = `${t.value || 'Untitled'}.workbench`;
      screenTitle('workbench', fileId, t.value || 'Untitled');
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
    } else if (f === 'lname') { const l = S.labels[pop.col].find(x => x.id === t.dataset.lid); l.name = t.value; save(); }
  }

  // a figure typed into one of the selected rows goes into the others too
  function spreadNum(t) {
    const f = t.dataset.field, id = t.dataset.id, { i } = findItem(id); if (!i || !sel.has(id) || sel.size < 2) return;
    const list = targets(id), before = list.map(x => [x, { [f]: (x === i ? t._was : x[f]) ?? null }]);
    for (const x of list) {
      x[f] = i[f]; touch(x);
      const el = sheet.querySelector(`.numin[data-id="${x.id}"][data-field="${f}"]`);
      if (el && el !== t) { el.value = fmtNum(x[f]); el.closest('.numwrap')?.classList.toggle('is-empty', x[f] == null); }
    }
    t._was = i[f]; save();
    sheet.querySelectorAll('.group').forEach(gEl => { fitGroupOf(gEl); updateSums(gEl); });
    undoToast(before);
  }

  function onChange(e) {
    const t = e.target;
    if (t.dataset?.field === 'cost' || t.dataset?.field === 'number') { const { i } = findItem(t.dataset.id); t.value = fmtNum(i?.[t.dataset.field]); fitGroupOf(t); spreadNum(t); return; }
    if (t.dataset?.bulk) { if (t.value.trim()) { change(t.dataset.id, { [t.dataset.bulk]: parseNum(t.value) }); t.value = ''; render(); } return; }
    if (t.dataset?.field === 'date') { tune('Date set'); const { i } = findItem(t.dataset.id); i.date = t.value || null; touch(i); save(); render(); }
  }

  function onKey(e) {
    const t = e.composedPath()[0];
    if (t?.isContentEditable && t.closest?.('.writer') && (e.key !== 'Escape' || e.defaultPrevented)) return;   // the writing box has its own keys
    if (e.key === 'Escape') {
      if (t?.matches?.('.add-input')) { t.value = ''; t.blur(); return; }
      if (fltOpen) closeFlt(); else if (pop) { const a = pop.anchor; closePop(); a?.focus(); } else if (drawerId) { closeDrawer(); render(); } else if (sel.size) { sel.clear(); syncSel(); }
      return;
    }
    // Tab turns a task into a subtask of the one above it; Shift+Tab makes it an ordinary task again
    if (e.key === 'Tab' && t?.matches?.('input.name') && !e.isComposing && !e.altKey && !e.ctrlKey && !e.metaKey) {
      const { g, i } = findItem(t.dataset.id);
      if (g && i) {
        const idx = g.items.indexOf(i);
        if (!e.shiftKey && idx > 0) { e.preventDefault(); setSub(g, i, true); return; }
        if (e.shiftKey && i.sub) { e.preventDefault(); setSub(g, i, false); return; }
      }
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && t?.matches?.('input.name') && !e.isComposing && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
      const all = [...sheet.querySelectorAll('input.name')], n = all[all.indexOf(t) + (e.key === 'ArrowDown' ? 1 : -1)];
      if (n) { e.preventDefault(); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
      return;
    }
    if (e.key !== 'Enter' || e.isComposing || !t?.dataset) return;
    if (t.dataset.field === 'add') {
      const gid = t.dataset.g;
      if (!commitAdd(t)) return;
      render(() => addBox(gid));
    } else if (t.dataset.field === 'lname') { // the name is kept and the panel stays; the labels on the page take it at once
      const col = pop.col, l = S.labels[col].find(x => x.id === t.dataset.lid);
      sheet.querySelectorAll(`.lbl--${col}`).forEach(b => { const text = b.querySelector('.lbl__t'); if (text && findItem(b.dataset.id).i?.[col] === l.id) text.textContent = l.name; });
      t.blur();
    }
    else if (t.dataset.field === 'gname') {
      const g = S.groups.find(x => x.id === t.dataset.g);
      if (g) { e.preventDefault(); t.blur(); openTask(g, 0); }
    } else if (t.matches('.name') && t.value.trim()) {
      const { g, i } = findItem(t.dataset.id);
      if (g) { e.preventDefault(); t.blur(); openTask(g, g.items.indexOf(i) + 1); }
    } else if (['name', 'title'].includes(t.dataset.field)) t.blur();
  }

  const reposition = () => { if (pop?.anchor.isConnected) place($('.pop:not([data-closing])'), pop.anchor); placeColor(); if (ipEl && ipFor.isConnected) place(ipEl, ipFor); };
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };

  // Clicks outside the shadow root (the title bar) also close the picker.
  const onDocClick = e => { if (pop && (e.composedPath()[0] === screen || !e.composedPath().includes(screen))) closePop(); };

  shadow.addEventListener('mouseover', e => {
    if (pop?.kind !== 'date') return;
  });
  // pointing at a delete button shows what it would take: the whole section, or the one task
  const doom = (e, on) => {
    const b = e.target.closest?.('[data-act="gdel"], [data-act="idel"]');
    if (b && !(e.relatedTarget && b.contains(e.relatedTarget))) {
      b.closest(b.dataset.act === 'gdel' ? '.group' : '.row--item')?.classList.toggle('march', on);
      b.querySelector('svg')?.classList.toggle('march-beckon', on);
    }
  };
  for (const [type, on] of [['mouseover', true], ['focusin', true], ['mouseout', false], ['focusout', false]]) shadow.addEventListener(type, e => doom(e, on));
  shadow.addEventListener('mousedown', onRowDown);
  shadow.addEventListener('click', onRowPick, true);
  shadow.addEventListener('click', onClick);
  shadow.addEventListener('input', onInput);
  // the floating bar on a phone: made once, outside the part that is redrawn, so typing in it keeps its place
  dock.querySelector('input').addEventListener('keydown', e => { if (e.key === 'Escape') { e.target.value = query = ''; e.target.blur(); render(); } else if (e.key === 'Enter') e.target.blur(); });
  shadow.addEventListener('change', onChange);
  shadow.addEventListener('keydown', onKey);
  document.addEventListener('click', onDocClick);
  document.addEventListener('visibilitychange', onHide);
  addEventListener('keydown', onFindKey, true);
  addEventListener('resize', reposition);
  screen.addEventListener('scroll', reposition);

  render();
  if (unsaved) { dirty = true; flush(); }
  if (!embed) {
    pager = pageSheets({ kind: 'tasks', name: i => S.pageNames?.[i] || '', rename: renamePage, count: () => S.pages || 1, current: () => page, pick: turnPage, add: addPage, remove: removePage, surface: () => sheet.querySelectorAll('.group') });
    pager.el.classList.add('wb-sheets');
    root.append(pager.el);
  }
  embed?.ready?.({ render: () => render(), flush });

  // the room a table inside another file has changes with that file's own handle
  const roomWatch = new ResizeObserver(() => { if (root.clientWidth) { sheet.querySelectorAll('.group').forEach(fitGroupOf); sheet.querySelectorAll('.group .scroll').forEach(more); } });   // a hidden screen has no width to fit
  roomWatch.observe(root);
  if (embed) roomWatch.observe(sheet);   // zooming changes the list's room, not the screen's

  // on touch an unfocused name takes no finger of its own (tasks-custom.css), so a swipe moves the table, never the words
  shadow.addEventListener('click', e => {
    const input = e.target.closest?.('.namecell')?.querySelector('input.name');
    if (!input || e.target === input || !matchMedia('(pointer: coarse)').matches) return;
    input.focus(); input.setSelectionRange(input.value.length, input.value.length);
  });
  shadow.addEventListener('focusout', e => { if (e.target.matches?.('input.name')) e.target.scrollLeft = 0; });

  // a phone's bar shows for three seconds, then keeps out of the way until the screen is tapped (user, 2026-12-29)
  let dockWait = 0;
  const WRITING = 'input.name, input.add-input, input.group__name, input.wb-title, textarea';
  function awayDock() {
    if (query || fltOpen || dock.contains(shadow.activeElement)) { dockWait = setTimeout(awayDock, 3000); return; }
    dock.classList.add('is-away');
  }
  function peekDock() {
    clearTimeout(dockWait);
    if (shadow.activeElement?.matches?.(WRITING)) { dock.classList.add('is-away'); return; } // never over what is being written
    dock.classList.remove('is-away');
    dockWait = setTimeout(awayDock, 3000);
  }
  const onTap = () => setTimeout(peekDock); // once the tap has put the focus where it goes
  document.addEventListener('click', onTap, true);
  shadow.addEventListener('focusin', onTap);
  peekDock();

  const cleanup = () => {
    clearTimeout(dockWait); document.removeEventListener('click', onTap, true);
    roomWatch?.disconnect();
    notesEd?.destroy(); notesEd = null;
    descEd?.ed?.destroy(); descEd?.el.remove(); descEd = null;
    document.removeEventListener('click', onDocClick);
    document.removeEventListener('pointerdown', onDocDown, true); document.removeEventListener('pointerdown', onColorOutside, true); document.removeEventListener('keydown', onColorKey, true);
    document.removeEventListener('visibilitychange', onHide);
    pager?.destroy();
    removeEventListener('resize', reposition);
    endRowDrag(false);
    wide.removeEventListener('change', onWide); removeEventListener('keydown', onFindKey, true);
    closeAi();
    return flush(); // the write continues after this screen is gone
  };
  cleanup.onHide = () => { stopPointing(); closePop(); pager?.hide(); flush(); };
  // Sent here for one task (spot.js): bring its row into view and point at it. `stale` when the list was already open.
  cleanup.locate = embed ? null : async (id, stale) => {
    if (stale) await cleanup.onPoll().catch(() => {});
    const { g, i } = findItem(id);
    if (!i) return toast('That task isn’t in this list any more.');
    const row = () => sheet.querySelector(`.row--item[data-id="${CSS.escape(id)}"]`);
    if (view !== 'list' || !row()) { // on another page, in a shut section, filtered out, or the calendar is up
      view = 'list'; flt.clear(); query = ''; dock.querySelector('input').value = '';
      g.collapsed = false; page = g.page || 0; localStorage.setItem(PAGE_KEY, page);
      render();
    }
    const at = row(); if (!at) return;
    at.scrollIntoView({ block: 'center' });
    // the rows are still arriving: point once this one is there
    await Promise.race([Promise.allSettled(at.getAnimations().map(a => a.finished)), new Promise(done => setTimeout(done, 3000))]);
    if (at.isConnected && screen.offsetParent) pointAt(at);
  };
  // "New task" from the app's icon (shortcuts.js): an empty row at the top, ready to be written in
  cleanup.addTask = embed ? null : () => {
    if (!S.groups[0]) return;
    view = 'list'; flt.clear(); query = ''; dock.querySelector('input').value = ''; page = 0;
    openTask(S.groups[0], 0);
  };
  // the same list changed somewhere else: take it in, unless something of ours is still on its way or open
  const busy = () => dirty || sending || gone || pop || drawerId;
  cleanup.onPoll = embed ? null : async () => {
    if (busy()) return;
    const now = await drive.getFile(fileId);
    const name = now.name.replace(/\.workbench$/, '');
    if ((!seenHash || now.md5Checksum === seenHash) && name === fileTitle) return;
    const next = normalizeWorkbench(await drive.readFile(fileId));
    if (busy()) return;
    seenHash = now.md5Checksum || '';
    Object.assign(S, next);
    S.title = fileTitle = name;
    screenTitle('workbench', fileId, name);
    last = snap(); past.length = future.length = 0; // undoing past this would undo their work
    render();
  };
  return cleanup;
}
