// #/plan/<id>: a plan for a few days off. A new one asks which days (a strip of dates, plan-strip.js) and what to call it;
// then a day calendar on the left and, on the right, the plan's own task list (the Tasks screen, kept in this file) above a
// checklist. Tasks are dragged onto the calendar, which gives them their deadline and time. Data and rules: plan-model.js.
import { createCalendar } from './calendar-view.js';
import { h, icon, toast } from './ui.js';
import { play } from './sound.js';
import { game, late, show } from './game.js';
import { fileItems, dotsButton, openFileMenu } from './file-menu.js';
import { fileName, cleanTitle } from './files.js';
import { renderWorkbench } from './workbench.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import { localDay } from './due.js';
import { createStrip } from './plan-strip.js';
import { MAX_DAYS, BLOCK, normalizePlan, emptyDay, setUp, shiftDay, dateOf, dayIndex, prettyDay, tasksOn, minutesOf, timeOf } from './plan-model.js';
import { doneId, newItem } from './workbench-model.js';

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

  // ---------- setting it up: which days, then what to call it ----------
  const span = { start: 0, count: 3 }; // the days picked on the strip
  let strip = null;
  const arrowed = (cls, label, run, text, mark) => h(`button.${cls}`, { type: 'button', 'aria-label': label, on: { click: run } }, text ? h('span', text) : null, h('span.pl-arrow', { html: icon(mark, 14) }));
  /** The question, what answers it, and the row in the corner that goes back or on. */
  async function ask(question, middle, foot) {
    strip?.stop();
    const words = g.say('h2', question);
    const body = late(h('div.pl-answers', middle)), row = late(h('div.pl-foot', foot));
    main.replaceChildren(h('div.pl-ask', words, body, row));
    await words.enter();
    show(body); show(row);
  }
  async function askDays() {
    const count = h('output.pl-howmany');
    const paint = () => { count.textContent = `${span.count} ${span.count === 1 ? 'Day' : 'Days'}`; };
    paint();
    strip = createStrip({ today: localDay(), picked: span, changed: paint });
    await ask('How many days are you planning for?', strip.el, [
      arrowed('pl-goback', 'Back to Home', () => host.navigate('#/'), '', 'right'), count,
      arrowed('pl-on-to', 'Enter more details', askName, 'Enter more details', 'right'),
    ]);
    await strip.arrive(g.beat);
  }
  function askName() {
    const count = span.count, start = shiftDay(localDay(), span.start);
    const input = h('input.pl-input', { type: 'text', maxlength: 120, 'aria-label': 'Name of the plan', value: /^Untitled/.test(plan.title) ? `${count} days off` : plan.title });
    const make = () => {
      plan.title = name.value = cleanTitle(input.value);
      document.title = `${plan.title} — Benchroom`;
      setUp(plan, start, count);
      play('complete'); save(); flush(); strip?.stop(); draw(true);
    };
    const form = h('form', { on: { submit: e => { e.preventDefault(); make(); } } }, input);
    ask('What is it called?', form, [
      arrowed('pl-goback', 'Back to the dates', askDays, '', 'right'),
      arrowed('pl-on-to', 'Make the plan', make, 'Make the plan', 'right'),
    ]).then(() => { input.focus({ preventScroll: true }); input.select(); });
  }

  // ---------- the calendar: the app's one calendar (calendar-view.js) on the plan's days; widen it to see a week ----------
  const cal = createCalendar({
    min: 112, hour: 8,
    items: () => {
      const done = doneId(plan.book);
      return plan.days.flatMap((_, i) => tasksOn(plan, i).map(t => {
        const start = new Date(`${dateOf(plan, i)}T00:00`);
        if (t.time) start.setMinutes(minutesOf(t.time));
        return { id: t.id, title: t.name || 'Untitled', start, end: new Date(+start + BLOCK * 60000), allDay: !t.time, color: '#00C875', done: t.status === done };
      }));
    },
    dayHead: (d, i) => [
      h('span.pl-num', `Day ${i + 1} · ${prettyDay(dateOf(plan, i), { weekday: 'short', day: 'numeric' })}`),
      editable('input.pl-name', plan.days[i].name, `Name of day ${i + 1}`, v => { plan.days[i].name = v; save(); paintTabs(); }, { maxlength: 80, placeholder: 'Unnamed' }),
    ],
    action: item => h('button', { type: 'button', 'aria-label': `Take ${item.title} off the calendar`, title: 'Take off the calendar', html: icon('x', 12), on: { click: e => { e.stopPropagation(); place(find(item.id), null); play('delete'); } } }),
    onMove: (item, start, end, allDay) => place(find(item.id), start && slotOf(start, allDay)),
    onCreate: (start, end, allDay) => {
      const group = plan.book?.groups?.[0];
      if (!group) return toast('Make a section in the list first.');
      const t = newItem('New task'); group.items.push(t); play('add'); place(t, slotOf(start, allDay));
    },
  });
  const scroller = cal.grid;
  const slide = dir => { scroller.scrollLeft += dir * column(); };
  const column = () => scroller.querySelector('.kal-col')?.offsetWidth || 160;
  const arrow = (dir, label) => h('button.pl-slide', { type: 'button', 'aria-label': label, title: label, html: icon(dir < 0 ? 'chevron-left' : 'chevron-right', 16), on: { click: () => slide(dir) } });
  const earlier = arrow(-1, 'Earlier days'), later = arrow(1, 'Later days');
  const calSide = h('div.pl-calside', cal.el, h('div.pl-float', earlier, later));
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
  const fit = () => { earlier.hidden = later.hidden = scroller.scrollWidth <= scroller.clientWidth + 1; };
  const items = () => (plan.book?.groups || []).flatMap(x => x.items);
  const find = id => items().find(t => t.id === id);
  const slotOf = (start, allDay) => ({ day: dayIndex(plan, localDay(start)), min: allDay ? null : start.getHours() * 60 + start.getMinutes() });
  function paintCal() {
    cal.setDays(plan.days.map((_, i) => new Date(`${dateOf(plan, i)}T00:00`)));
    fit();
  }

  /** Give a task a day and time (or take them away with null), and draw both sides again. */
  function place(t, slot) {
    if (!t) return;
    if (!slot) { t.date = null; delete t.time; }
    else { t.date = dateOf(plan, slot.day); if (slot.min == null) delete t.time; else t.time = timeOf(slot.min); }
    t.updatedAt = new Date().toISOString();
    save(); paintCal(); list?.render();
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
    tab = value;
    paintTabs(); list?.render();
  }

  // ---------- together ----------
  const tasks = h('div.pl-tasks');
  let list = null, listCleanup = null, watcher = null;
  async function draw(arriving) {
    main.replaceChildren(h('div.pl-plan' + (arriving ? '.arrive' : ''), calSide, handle, h('div.pl-side', tabs, tasks)));
    paintCal(); paintTabs(); resize(size, false);
    // on today's column
    scroller.scrollLeft = Math.max(0, dayIndex(plan, localDay())) * column();
    watcher?.disconnect(); watcher = new ResizeObserver(fit); watcher.observe(scroller);
    listCleanup = await renderWorkbench(tasks, host, fileId, {
      state: plan.book,
      save: book => { plan.book = book; save(); paintCal(); },
      changed: () => paintCal(),
      filter: t => tab == null || t.date === dateOf(plan, tab),
      added: t => { if (tab != null) t.date = dateOf(plan, tab); },
      ready: api => { list = api; },
      drag: {   // a task carried out of the list onto the calendar
        move: (x, y) => !!cal.preview(x, y, BLOCK)?.date,
        leave: () => cal.clearPreview(),
        drop: (x, y, t) => { const at = cal.slotAt(x, y); cal.clearPreview(); if (!at?.date || !t) return false; place(t, { day: at.day, min: at.allDay ? null : at.min }); return true; },
      },
    });
    if (dead) listCleanup?.();
  }
  function addDay() { plan.days.push(emptyDay()); play('add'); save(); paintCal(); paintTabs(); fit(); scroller.scrollLeft = scroller.scrollWidth; }
  function dropDay() {
    const gone = plan.days.pop();
    const redraw = () => { save(); paintCal(); paintTabs(); list?.render(); fit(); };
    play('delete'); redraw();
    toast('Last day removed', { label: 'Undo', run: () => { plan.days.push(gone); redraw(); } });
  }

  if (plan.days.length) await draw(true); else { name.value = ''; askDays(); };

  const cleanup = () => { cal.destroy(); listCleanup?.(); watcher?.disconnect(); const saved = flush(); g.destroy(); removeEventListener('pagehide', flush); return saved; };
  cleanup.onHide = () => flush();
  return cleanup;
}
