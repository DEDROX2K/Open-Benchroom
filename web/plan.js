// #/plan/<id>: a plan for a few days off. A new one asks how long, from when and what to call it, one thing at a time;
// then a day calendar on the left and, on the right, the plan's own task list (the Tasks screen, kept in this file) above a
// checklist. Tasks are dragged onto the calendar, which gives them their deadline and time. Data and rules: plan-model.js.
import { h, icon, menu, toast } from './ui.js';
import { play } from './sound.js';
import { game, late, show } from './game.js';
import { fileItems, dotsButton, openFileMenu } from './file-menu.js';
import { fileName, cleanTitle } from './files.js';
import { renderWorkbench } from './workbench.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import { localDay } from './due.js';
import { MAX_DAYS, BLOCK, normalizePlan, emptyDay, newCheck, setUp, shiftDay, dateOf, dayIndex, prettyDay, tasksOn, layout, minutesOf, timeOf } from './plan-model.js';
import { doneId } from './workbench-model.js';

const HOUR = 44, GUTTER = 56; // pixels an hour takes; the column of times

export async function renderPlan(root, host, fileId) {
  const [raw, meta] = await Promise.all([drive.readFile(fileId), drive.getFile(fileId)]);
  const plan = normalizePlan(raw), g = game();
  let fileTitle = drive.titleOf(meta.name);
  plan.title = fileTitle;
  let timer = null, dirty = false, dead = false;

  // ---------- saving ----------
  async function flush() {
    clearTimeout(timer);
    if (!dirty || dead) return;
    dirty = false;
    try {
      await drive.writeFile(fileId, plan);
      const title = cleanTitle(plan.title);
      if (title !== fileTitle) { await drive.renameFile(fileId, fileName(title, 'plan')); fileTitle = title; }
    } catch (e) { dirty = true; if (!(e instanceof auth.AuthError)) toast(`Couldn’t save the plan: ${e.message}`); }
  }
  const save = () => { dirty = true; clearTimeout(timer); timer = setTimeout(flush, 700); };
  addEventListener('pagehide', flush);

  const back = h('button.tc-home', { type: 'button', 'aria-label': 'Back to Home', html: icon('chevron-left', 16), on: { click: () => host.navigate('#/') } });
  /** Text that reads as text until it is double-clicked (or double-tapped). */
  function editable(sel, value, label, change, extra = {}) {
    const input = h(sel, { type: 'text', value, readonly: true, 'aria-label': label, title: 'Double-click to rename', ...extra });
    const start = () => { input.readOnly = false; input.focus(); input.select(); };
    input.addEventListener('dblclick', start);
    input.addEventListener('keydown', e => { e.stopPropagation(); if (input.readOnly && e.key === 'Enter') { e.preventDefault(); start(); } else if (e.key === 'Enter' || e.key === 'Escape') input.blur(); });
    input.addEventListener('input', () => change(input.value));
    input.addEventListener('blur', () => { input.readOnly = true; });
    return input;
  }
  const name = editable('input.pl-title', plan.title, 'Name of the plan', v => { plan.title = v || 'Untitled'; document.title = `${plan.title} — Benchroom`; save(); }, { maxlength: 120 });

  // now: the day, the date and the time, so you know where you are
  const clock = h('time.pl-clock');
  const tick = () => {
    const now = new Date();
    clock.textContent = `${now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · ${now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
  };
  tick(); g.every(1000, tick);

  const dots = dotsButton(anchor => openFileMenu(anchor, [
    plan.days.length && { head: 'This plan' },
    plan.days.length && plan.days.length < MAX_DAYS && { label: 'Add a day', icon: 'plus', run: addDay },
    plan.days.length > 1 && { label: 'Remove the last day', icon: 'x', run: dropDay },
    ...fileItems({
      host, kind: 'plan', fileId, meta, title: () => cleanTitle(plan.title),
      duplicate: async () => { await flush(); const title = `${cleanTitle(plan.title)} copy`; return drive.createFile(fileName(title, 'plan'), { ...plan, title }); },
      stop: () => { dead = true; clearTimeout(timer); }, resume: () => { dead = false; save(); },
    }),
  ]));
  const main = h('div.pl-main');
  const el = h('div.pl', h('header.pl-top', back, name, h('div.pl-bar', clock, dots)), main);
  root.append(el);
  document.title = `${plan.title} — Benchroom`;

  // ---------- setting it up: three questions, one at a time ----------
  async function ask(question, answers, focus) {
    const words = g.say('h2', question);
    const box = late(h('div.pl-answers', answers));
    main.replaceChildren(h('div.pl-ask', words, box));
    await words.enter();
    show(box);
    focus?.focus({ preventScroll: true });
  }
  const pill = (label, run, cls = '') => h(`button.pl-pill${cls}`, { type: 'button', on: { click: run } }, label);

  function askLength() {
    const other = h('input.pl-input.short', { type: 'text', inputmode: 'numeric', maxlength: 2, placeholder: 'Other', 'aria-label': 'Number of days' });
    const form = h('form', { on: { submit: e => {
      e.preventDefault();
      const n = Number(other.value);
      if (!Number.isInteger(n) || n < 1 || n > MAX_DAYS) return toast(`Type a number of days from 1 to ${MAX_DAYS}.`);
      askStart(n);
    } } }, other);
    ask('How many days are you planning for?', [[2, 3, 4, 5, 7, 10].map(n => pill(String(n), () => askStart(n))), form]);
  }
  function askStart(count) {
    const today = localDay();
    let day = shiftDay(today, 1);
    const shown = h('output.pl-date');
    const paint = () => { shown.textContent = prettyDay(day); earlier.disabled = day <= today; };
    const step = n => { day = shiftDay(day, n); paint(); };
    const earlier = h('button.pl-step', { type: 'button', 'aria-label': 'A day earlier', html: icon('chevron-left', 16), on: { click: () => step(-1) } });
    const later = h('button.pl-step', { type: 'button', 'aria-label': 'A day later', html: icon('chevron-right', 16), on: { click: () => step(1) } });
    paint();
    ask(`${count} ${count === 1 ? 'day' : 'days'}. Starting when?`, [
      pill('Today', () => askName(count, today)),
      h('span.pl-picker', earlier, shown, later),
      pill('Start this day', () => askName(count, day), '.go'),
    ]);
  }
  function askName(count, start) {
    const input = h('input.pl-input', { type: 'text', maxlength: 120, 'aria-label': 'Name of the plan', value: /^Untitled/.test(plan.title) ? `${count} days off` : plan.title });
    const form = h('form', { on: { submit: e => {
      e.preventDefault();
      plan.title = name.value = cleanTitle(input.value);
      document.title = `${plan.title} — Benchroom`;
      setUp(plan, start, count);
      play('complete'); save(); flush(); draw(true);
    } } }, input, h('button.pl-pill.go', { type: 'submit' }, 'Make the plan'));
    ask('What is it called?', form, input);
    setTimeout(() => input.select(), 700);
  }

  // ---------- the calendar: a column a day, a few at a time; slide across for the rest, or widen it to see a week ----------
  const scroller = h('div.pl-cal'), grid = h('div.pl-grid');
  scroller.append(grid);
  const slide = dir => { scroller.scrollLeft += dir * column; };
  const arrow = (dir, label) => h('button.pl-slide', { type: 'button', 'aria-label': label, title: label, html: icon(dir < 0 ? 'chevron-left' : 'chevron-right', 16), on: { click: () => slide(dir) } });
  const earlier = arrow(-1, 'Earlier days'), later = arrow(1, 'Later days');
  const calSide = h('div.pl-calside', scroller, h('div.pl-float', earlier, later));
  // the handle on the calendar's right edge: drag it to give the calendar more or less room, all the way for a whole week
  const CAL = 'benchroom.plan.cal';
  const handle = h('div.pl-handle', { role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Resize the calendar', title: 'Drag to resize. Double-click for full width.', tabindex: 0 }, h('i'));
  let size = localStorage.getItem(CAL) || '';
  function resize(next, keep = true) {
    const room = main.clientWidth;
    let full = next === 'full';
    if (!full && next && room && Number(next) > room - 420) full = true; // no room left for the lists: give it all to the days
    size = full ? 'full' : next ? String(Math.max(280, Math.round(Number(next)))) : '';
    if (full !== el.classList.contains('wide')) { el.classList.toggle('wide', full); play('toggle'); }
    if (size && !full) el.style.setProperty('--cal', `${size}px`); else el.style.removeProperty('--cal');
    if (keep) localStorage.setItem(CAL, size);
    fit();
  }
  handle.addEventListener('dblclick', () => resize(el.classList.contains('wide') ? '' : 'full'));
  handle.addEventListener('keydown', e => {
    const step = e.key === 'ArrowRight' ? 48 : e.key === 'ArrowLeft' ? -48 : 0;
    if (!step) return;
    e.preventDefault();
    resize((el.classList.contains('wide') ? main.clientWidth - 420 : calSide.clientWidth) + step);
  });
  handle.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    const move = ev => resize(ev.clientX - main.getBoundingClientRect().left, false);
    const up = () => { handle.removeEventListener('pointermove', move); localStorage.setItem(CAL, size); };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up, { once: true });
    handle.addEventListener('pointercancel', up, { once: true });
  });
  let column = 160, nowLine = null;

  function fit() {
    const room = scroller.clientWidth - GUTTER, wide = el.classList.contains('wide');
    if (room <= 0) return;
    const shown = Math.max(1, Math.min(wide ? 7 : 4, plan.days.length, Math.floor(room / (wide ? 104 : 116))));
    column = room / shown;
    grid.style.setProperty('--col', `${column}px`);
    earlier.hidden = later.hidden = plan.days.length <= shown;
  }
  const items = () => (plan.book?.groups || []).flatMap(x => x.items);
  const find = id => items().find(t => t.id === id);

  function block(t) {
    const done = t.status === doneId(plan.book);
    return h('div.pl-ev' + (done ? '.done' : ''), { 'data-id': t.id, on: { pointerdown: e => liftBlock(e, t) } },
      h('span.pl-ev-text', t.time ? `${t.time} ${t.name || 'Untitled'}` : t.name || 'Untitled'),
      h('button.pl-off', { type: 'button', 'aria-label': `Take ${t.name || 'Untitled'} off the calendar`, title: 'Take off the calendar', html: icon('x', 12), on: { click: () => { place(t, null); play('delete'); } } }));
  }
  function paintCal() {
    const today = localDay(), n = plan.days.length;
    grid.style.setProperty('--days', n);
    const heads = plan.days.map((d, i) => h('div.pl-dayhead' + (dateOf(plan, i) === today ? '.today' : ''),
      h('span.pl-num', `Day ${i + 1} · ${prettyDay(dateOf(plan, i), { weekday: 'short', day: 'numeric' })}`),
      editable('input.pl-name', d.name, `Name of day ${i + 1}`, v => { d.name = v; save(); paintTabs(); }, { maxlength: 80, placeholder: 'Unnamed' })));
    const allday = plan.days.map((d, i) => h('div.pl-allday', { 'data-day': i }, tasksOn(plan, i).filter(t => !t.time).map(block)));
    const hours = h('div.pl-hours', Array.from({ length: 24 }, (_, i) => h('span', { style: `top:${i * HOUR}px` }, i ? timeOf(i * 60) : '')));
    nowLine = null;
    const cols = plan.days.map((d, i) => {
      const col = h('div.pl-col', { 'data-day': i });
      for (const b of layout(tasksOn(plan, i).filter(t => t.time).map(t => ({ t, start: minutesOf(t.time) })))) {
        const node = block(b.t);
        node.style.cssText = `top:${(b.start / 60) * HOUR}px;height:${(BLOCK / 60) * HOUR - 2}px;left:${(b.col / b.cols) * 100}%;width:calc(${100 / b.cols}% - 4px)`;
        col.append(node);
      }
      if (dateOf(plan, i) === today) col.append(nowLine = h('i.pl-now'));
      return col;
    });
    grid.replaceChildren(h('div.pl-corner'), ...heads, h('div.pl-corner.low', 'All day'), ...allday, hours, ...cols);
    paintNow();
  }
  const paintNow = () => { const d = new Date(); if (nowLine) nowLine.style.top = `${((d.getHours() * 60 + d.getMinutes()) / 60) * HOUR}px`; };
  g.every(30000, paintNow);

  // ---------- putting tasks on the calendar ----------
  /** The day and time under the pointer, or null off the calendar. Half-hour steps; the top row is "all day". */
  function slotAt(x, y) {
    const view = scroller.getBoundingClientRect();
    if (x < view.left + GUTTER || x > view.right || y < view.top || y > view.bottom) return null;
    for (const cell of grid.querySelectorAll('.pl-allday')) {
      const r = cell.getBoundingClientRect();
      if (x < r.left || x >= r.right) continue;
      if (y <= r.bottom) return { day: Number(cell.dataset.day), min: null, cell };
      const col = grid.querySelector(`.pl-col[data-day="${cell.dataset.day}"]`);
      const min = Math.floor((y - col.getBoundingClientRect().top) / HOUR * 2) * 30;
      return { day: Number(cell.dataset.day), min: Math.max(0, Math.min(23 * 60 + 30, min)), cell: col };
    }
    return null;
  }
  const gap = h('div.pl-gap');
  function preview(slot) {
    if (!slot) return gap.remove();
    gap.style.cssText = slot.min == null ? '' : `top:${(slot.min / 60) * HOUR}px;height:${(BLOCK / 60) * HOUR - 2}px`;
    gap.classList.toggle('timed', slot.min != null);
    gap.textContent = slot.min == null ? '' : timeOf(slot.min);
    if (gap.parentNode !== slot.cell) slot.cell.append(gap);
  }
  /** Give a task a day and time (or take them away with null), and draw both sides again. */
  function place(t, slot) {
    if (!t) return;
    if (!slot) { t.date = null; delete t.time; }
    else { t.date = dateOf(plan, slot.day); if (slot.min == null) delete t.time; else t.time = timeOf(slot.min); }
    t.updatedAt = new Date().toISOString();
    save(); paintCal(); list?.render();
  }

  // a block on the calendar is moved as everything is: it lifts, a gap shows where it will land, Esc puts it back
  let carrying = null;
  function liftBlock(e, t) {
    if (e.button !== 0 || e.target.closest('.pl-off') || carrying) return;
    e.preventDefault();
    const node = e.currentTarget, r = node.getBoundingClientRect(), sx = e.clientX, sy = e.clientY;
    let ghost = null, slot = null;
    const move = ev => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
        ghost = h('div.pl-ev.pl-ghost', { style: `width:${r.width}px;height:${r.height}px` }, node.querySelector('.pl-ev-text').textContent);
        document.body.append(ghost); node.classList.add('held'); play('lift');
      }
      ghost.style.transform = `translate(${ev.clientX - (sx - r.left)}px, ${ev.clientY - (sy - r.top)}px) scale(1.015) rotate(.35deg)`;
      slot = slotAt(ev.clientX, ev.clientY); preview(slot);
    };
    const end = commit => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); removeEventListener('keydown', key, true);
      carrying = null; preview(null); node.classList.remove('held');
      if (!ghost) return;
      ghost.remove(); play('drop');
      if (commit && slot) place(t, slot);
    };
    const up = () => end(true), cancel = () => end(false), key = ev => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(false); } };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel); addEventListener('keydown', key, true);
    carrying = cancel;
  }

  // ---------- Master and the days: which of them both lists are showing ----------
  let tab = null; // null is Master (everything), otherwise a day
  const tabs = h('div.pl-tabs', { role: 'tablist', 'aria-label': 'Show' });
  function paintTabs() {
    if (tab != null && tab >= plan.days.length) tab = null;
    const one = (value, text) => h('button.pl-tab' + (tab === value ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': String(tab === value), on: { click: () => show_(value) } }, text);
    tabs.replaceChildren(one(null, 'Master'), ...plan.days.map((d, i) => one(i, d.name ? `Day ${i + 1} · ${d.name}` : `Day ${i + 1}`)));
  }
  function show_(value) {
    tab = value; picked.clear();
    paintTabs(); paintChecks(); list?.render(); realign();
  }

  // the checklist wears the same wide header as the table above it (its arrow folds it away) and lines up with it
  const FOLD = 'benchroom.plan.listfolded';
  const caret = h('button.pl-chev', { type: 'button', 'aria-label': 'Collapse the checklist', on: { click: () => { localStorage.setItem(FOLD, shut() ? '' : '1'); paintFold(); } } });
  const shut = () => localStorage.getItem(FOLD) === '1';
  function checkPanel() {
    const add = h('button.pl-plus', { type: 'button', 'aria-label': 'Add to the checklist', title: 'Add to the checklist', html: icon('plus', 16), on: { click: () => { localStorage.setItem(FOLD, ''); paintFold(); checks.querySelector('.pl-new input').focus(); } } });
    const sel = h('button.pl-select', { type: 'button', 'aria-label': 'Select items', title: 'Select items. Or Ctrl-click and Shift-click the rows.', html: icon('check', 16), on: { click: () => { if (selecting) return stopSelecting(); selecting = true; localStorage.setItem(FOLD, ''); paintFold(); syncPicked(); } } });
    listBox = h('section.pl-listing', h('div.pl-panelhead', caret, h('span.pl-named', 'Checklist'), add, bulk, sel), checks);
    paintFold();
    return listBox;
  }
  function paintFold() {
    listBox.classList.toggle('folded', shut());
    caret.setAttribute('aria-expanded', String(!shut()));
    caret.innerHTML = icon(shut() ? 'chevron-right' : 'chevron-down', 14);
  }
  let listBox = null;
  /** Folded, the table gives its room to the checklist; and the two headers keep the same left and right edges. */
  function align() {
    const head = tasks.querySelector('.screen')?.shadowRoot?.querySelector('.row--ghead');
    if (!listBox || !head) return;
    tasks.classList.toggle('folded', (plan.book?.groups || []).every(x => x.collapsed));
    const r = head.getBoundingClientRect(), side = tasks.parentNode.getBoundingClientRect();
    if (!r.width) return;
    listBox.style.marginLeft = `${Math.max(0, r.left - side.left)}px`;
    listBox.style.width = `${Math.min(r.width, side.right - r.left)}px`;
  }
  const realign = () => requestAnimationFrame(align);

  // ---------- the checklist: plain ticks, not tasks ----------
  const checks = h('div.pl-checks'), bulk = h('div.pl-bulk');
  const picked = new Set();
  let selecting = false, anchor = null;
  const onShow = () => plan.checklist.filter(t => tab == null || t.day === tab);
  function syncPicked() {
    for (const row of checks.querySelectorAll('.pl-row')) row.classList.toggle('picked', picked.has(row.dataset.id));
    checks.classList.toggle('selecting', selecting);
    const n = picked.size;
    const act = (label, run) => h('button.pl-act', { type: 'button', disabled: !n, on: { click: run } }, label);
    bulk.replaceChildren(...(selecting || n ? [
      h('span.pl-num', `${n} selected`),
      act('Done', () => changePicked(t => { t.done = true; }, 'done')),
      act('Move to…', e => menu(e.currentTarget, [{ label: 'No day', run: () => changePicked(t => { t.day = null; }) }, ...plan.days.map((d, i) => ({ label: `Day ${i + 1}${d.name ? ` · ${d.name}` : ''}`, run: () => changePicked(t => { t.day = i; }) }))])),
      act('Delete', deletePicked),
      h('button.pl-act', { type: 'button', on: { click: stopSelecting } }, 'Cancel'),
    ] : [h('span.pl-count', `${onShow().length} ${onShow().length === 1 ? 'item' : 'items'}`)]));
  }
  function stopSelecting() { selecting = false; picked.clear(); syncPicked(); }
  function changePicked(change, cue) {
    plan.checklist.filter(t => picked.has(t.id)).forEach(change);
    if (cue) play(cue);
    save(); stopSelecting(); paintChecks();
  }
  function deletePicked() {
    const before = [...plan.checklist];
    plan.checklist = plan.checklist.filter(t => !picked.has(t.id));
    const n = before.length - plan.checklist.length;
    play('delete'); save(); stopSelecting(); paintChecks();
    toast(`Removed ${n} from the checklist`, { label: 'Undo', run: () => { plan.checklist = before; save(); paintChecks(); } });
  }
  /** Ctrl or Cmd adds one, Shift takes everything from the last one; in Select mode a plain click does the same as Ctrl. */
  function pick(e, id) {
    if (!(selecting || e.ctrlKey || e.metaKey || e.shiftKey)) return;
    e.preventDefault(); e.stopPropagation();
    const ids = onShow().map(t => t.id), from = ids.indexOf(anchor), to = ids.indexOf(id);
    if (e.shiftKey && from >= 0) ids.slice(Math.min(from, to), Math.max(from, to) + 1).forEach(x => picked.add(x));
    else { if (picked.has(id)) picked.delete(id); else picked.add(id); anchor = id; }
    play('select'); syncPicked();
  }
  function checkRow(t) {
    const box = h('input', { type: 'checkbox', checked: t.done, 'aria-label': `Done: ${t.text}` });
    const text = h('input.pl-text', { type: 'text', maxlength: 300, value: t.text, 'aria-label': 'Checklist item' });
    const row = h('div.pl-row' + (t.done ? '.done' : ''), { 'data-id': t.id }, h('label.pl-check', box), text,
      tab == null && t.day != null ? h('span.pl-on', `Day ${t.day + 1}`) : null,
      h('button.pl-x', { type: 'button', 'aria-label': `Delete ${t.text}`, title: 'Delete', html: icon('x', 14), on: { click: () => drop(true) } }));
    const drop = undoable => {
      const i = plan.checklist.indexOf(t);
      if (i < 0) return;
      plan.checklist.splice(i, 1); picked.delete(t.id); row.remove(); save(); play('delete'); syncPicked();
      if (undoable) toast('Removed from the checklist', { label: 'Undo', run: () => { plan.checklist.splice(i, 0, t); save(); paintChecks(); } });
    };
    row.addEventListener('mousedown', e => { if (selecting || e.ctrlKey || e.metaKey || e.shiftKey) e.preventDefault(); });
    row.addEventListener('click', e => pick(e, t.id), true);
    box.addEventListener('change', () => { t.done = box.checked; row.classList.toggle('done', t.done); if (t.done) play('done'); save(); });
    text.addEventListener('input', () => { t.text = text.value; save(); });
    text.addEventListener('keydown', e => { if (e.key === 'Enter') checks.querySelector('.pl-new input').focus(); if (e.key === 'Escape' && (selecting || picked.size)) stopSelecting(); });
    text.addEventListener('blur', () => { if (!t.text.trim()) drop(false); });
    return row;
  }
  function paintChecks() {
    const rows = h('div.pl-rows', onShow().map(checkRow));
    const fresh = h('input', { type: 'text', maxlength: 300, placeholder: tab == null ? 'Add to the checklist' : `Add to day ${tab + 1}`, 'aria-label': 'New checklist item' });
    const add = h('form.pl-new', { on: { submit: e => {
      e.preventDefault();
      if (!fresh.value.trim()) return;
      const t = newCheck(fresh.value, tab);
      plan.checklist.push(t); fresh.value = ''; rows.append(checkRow(t)); play('add'); save(); syncPicked();
    } } }, h('span.pl-check', { html: icon('plus', 16) }), fresh);
    checks.replaceChildren(rows, add);
    syncPicked();
  }

  // ---------- together ----------
  const tasks = h('div.pl-tasks');
  let list = null, listCleanup = null, watcher = null;
  async function draw(arriving) {
    main.replaceChildren(h('div.pl-plan' + (arriving ? '.arrive' : ''), calSide, handle, h('div.pl-side', tabs, tasks, checkPanel())));
    paintCal(); paintTabs(); paintChecks(); resize(size, false);
    // start the day in the morning, on today's column
    scroller.scrollTop = 8 * HOUR - 12;
    scroller.scrollLeft = Math.max(0, dayIndex(plan, localDay())) * column;
    watcher?.disconnect(); watcher = new ResizeObserver(() => { fit(); align(); }); watcher.observe(scroller); watcher.observe(tasks);
    listCleanup = await renderWorkbench(tasks, host, fileId, {
      state: plan.book,
      save: book => { plan.book = book; save(); paintCal(); realign(); },
      changed: () => { paintCal(); realign(); },
      filter: t => tab == null || t.date === dateOf(plan, tab),
      added: t => { if (tab != null) t.date = dateOf(plan, tab); },
      ready: api => { list = api; },
      drag: {
        move: (x, y) => { const slot = slotAt(x, y); preview(slot); return !!slot; },
        leave: () => preview(null),
        drop: (x, y, t) => { const slot = slotAt(x, y); if (!slot || !t) return false; place(t, slot); return true; },
      },
    });
    if (dead) listCleanup?.();
    realign();
  }
  function addDay() { plan.days.push(emptyDay()); play('add'); save(); paintCal(); paintTabs(); fit(); scroller.scrollLeft = scroller.scrollWidth; }
  function dropDay() {
    const gone = plan.days.pop(), moved = plan.checklist.filter(t => t.day === plan.days.length);
    moved.forEach(t => { t.day = null; });
    const redraw = () => { save(); paintCal(); paintTabs(); paintChecks(); list?.render(); fit(); };
    play('delete'); redraw();
    toast('Last day removed', { label: 'Undo', run: () => { plan.days.push(gone); moved.forEach(t => { t.day = plan.days.length - 1; }); redraw(); } });
  }

  if (plan.days.length) await draw(true); else askLength();

  const cleanup = () => { carrying?.(); listCleanup?.(); watcher?.disconnect(); flush(); g.destroy(); removeEventListener('pagehide', flush); };
  cleanup.onHide = () => flush();
  return cleanup;
}
