// Calendar screen (#/calendar): time blocks on EventCalendar (vendored, web/vendor/eventcalendar), tasks dragged in from
// your task lists, a timer and "done" on each block, and how the week went. Saved by calendar-store.js.
import { play } from './sound.js';
import { clip } from './icon-life.js';
import { h, icon, toast } from './ui.js';
import * as drive from './drive.js';
import { isPhone } from './device.js';
import { normalizeWorkbench, doneId } from './workbench-model.js';
import { loadCalendar, saveCalendar, flushCalendar, onCalendarState } from './calendar-store.js';
import { COLORS, REPEATS, newEvent, occurrences, setState, stateOf, spentSeconds, startTimer, stopTimers, summary, parseTime, duration, dayOf, stampOf } from './calendar-model.js';

const VIEWS = [['timeGridDay', 'Day'], ['timeGridWeek', 'Week'], ['dayGridMonth', 'Month'], ['listWeek', 'List']];
const HOUR = 3600000;

let libP = null;
const load = () => libP ||= Promise.all([
  new Promise((ok, no) => { const s = h('script', { src: '/vendor/eventcalendar/event-calendar.min.js' }); s.onload = () => ok(window.EventCalendar); s.onerror = () => { libP = null; no(new Error('The calendar didn’t load.')); }; document.head.append(s); }),
  ...['/vendor/eventcalendar/event-calendar.min.css', '/calendar.css'].map(href => new Promise(res => { const l = h('link', { rel: 'stylesheet', href }); l.onload = l.onerror = res; document.head.append(l); })),
]).then(([lib]) => lib);

/** Unfinished tasks and their deadlines, from every task list. */
async function openTasks() {
  const files = (await drive.listFiles()).filter(f => drive.kindOf(f.name) === 'workbench').slice(0, 25);
  const lists = await Promise.all(files.map(async f => {
    try {
      const S = normalizeWorkbench(await drive.readFile(f.id)), done = doneId(S);
      return S.groups.flatMap(g => g.items).filter(i => i.name.trim() && i.status !== done).map(i => ({ wb: f.id, list: drive.titleOf(f.name), id: i.id, name: i.name, date: i.date }));
    } catch { return []; }
  }));
  return lists.flat().sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
}

export async function renderCalendar(root, host) {
  const screen = h('div.screen.cal', h('div.cal-note', 'Opening…'));
  root.append(screen);
  let EC, events;
  try { [EC, events] = await Promise.all([load(), loadCalendar()]); }
  catch (e) { screen.replaceChildren(h('div.cal-note', h('p', e.message), h('a', { href: '#/' }, 'Back to home'))); return; }

  let ec = null, tasks = [], sel = null, gone = false, drag = null, range = { from: new Date(), to: new Date() };
  const byId = id => events.find(e => e.id === id);
  const title = h('h1.cal-title'), status = h('span.cal-status', { role: 'status' }), grid = h('div.cal-grid'), side = h('aside.cal-side');
  onCalendarState(text => {
    status.title = text;
    status.innerHTML = text === 'Saved' ? clip('saved-thumbs-up', { size: 14 }) : text === 'Saving…' ? clip('saving', { size: 14, loop: true }) : '';
    if (text !== 'Saved' && text !== 'Saving…') status.textContent = text;
  });
  const nav = (label, ic, run) => h('button.btn.sm' + (ic ? '.cal-ic' : ''), { type: 'button', title: label, 'aria-label': label, on: { click: run } }, ic ? h('span', { html: icon(ic, 16) }) : label);
  let view = localStorage.getItem('benchroom.calView') || (isPhone() ? 'timeGridDay' : 'timeGridWeek');
  const views = h('div.cal-seg', { role: 'group', 'aria-label': 'View' }, VIEWS.map(([v, label]) => h('button.cal-tab', { type: 'button', 'data-view': v, on: { click: () => { view = v; localStorage.setItem('benchroom.calView', v); ec.setOption('view', v); paintViews(); } } }, label)));
  const paintViews = () => views.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.view === view); b.setAttribute('aria-pressed', String(b.dataset.view === view)); });
  paintViews();
  screen.replaceChildren(
    h('header.cal-head', title, nav('Earlier', 'chevron-left', () => ec.prev()), nav('Today', null, () => ec.setOption('date', new Date())), nav('Later', 'chevron-right', () => ec.next()), status, views,
      h('button.btn.sm.primary', { type: 'button', on: { click: () => { const s = new Date(); s.setMinutes(Math.ceil(s.getMinutes() / 30) * 30, 0, 0); add(s, new Date(+s + HOUR)); } } }, 'New block')),
    h('div.cal-main', grid, side));

  function items() {
    const blocks = occurrences(events, range.from, range.to).map(o => ({
      id: o.key, title: o.ev.title || 'Untitled', start: o.start, end: o.end, allDay: !!o.ev.allDay, backgroundColor: o.ev.color,
      classNames: [o.state.doneAt ? 'is-done' : '', o.state.runningSince ? 'is-running' : '', sel?.key === o.key ? 'is-picked' : ''].filter(Boolean),
    }));
    const due = tasks.filter(t => t.date).map(t => ({ id: `due:${t.wb}:${t.id}`, title: `Due: ${t.name}`, start: new Date(`${t.date}T00:00`), end: new Date(`${t.date}T23:59`), allDay: true, startEditable: false, durationEditable: false, classNames: ['is-due'] }));
    return [...blocks, ...due];
  }
  const refresh = () => { ec.setOption('events', items()); paintSide(); };
  const changed = () => { saveCalendar(); refresh(); };

  function add(start, end, extra = {}) {
    const ev = newEvent({ start, end, ...extra });
    events.push(ev); play('add');
    sel = { id: ev.id, day: dayOf(start), key: ev.id };
    changed();
    if (!ev.title) side.querySelector('input')?.focus();
  }
  function pick(key) {
    const [id, day] = key.split('@'), ev = byId(id);
    if (!ev) return;
    sel = { id, key, day: day || ev.start.slice(0, 10) };
    refresh();
  }
  /** A block was dragged or resized. A repeating one moves as a whole series. */
  function moved({ event, oldEvent }) {
    const ev = byId(event.id.split('@')[0]);
    if (!ev) return;
    const shift = event.start - oldEvent.start, grow = (event.end - event.start) - (oldEvent.end - oldEvent.start);
    const start = new Date(+new Date(ev.start) + shift), end = new Date(+new Date(ev.end) + shift + grow);
    Object.assign(ev, { start: stampOf(start), end: stampOf(end), allDay: event.allDay, u: Date.now() });
    if (ev.repeat !== 'none') { toast('Every repeat of this block moved.'); if (sel?.id === ev.id) sel = null; }
    else if (sel?.id === ev.id) sel.day = dayOf(start);
    changed();
  }

  // ---------- the side: one block's details, or tasks and the week ----------
  async function finish(ev, day, done) {
    setState(ev, day, { doneAt: done ? Date.now() : null });
    if (done) play('complete');
    if (done && stateOf(ev, day).runningSince) stopTimers(events);
    changed();
    if (!done || !ev.ref || ev.repeat !== 'none') return;
    try { // a block made from a task finishes the task as well
      const raw = await drive.readFile(ev.ref.wb), S = normalizeWorkbench(raw), item = S.groups.flatMap(g => g.items).find(i => i.id === ev.ref.id), id = doneId(S);
      if (!item || !id || item.status === id) return;
      item.status = id; item.doneAt = item.updatedAt = new Date().toISOString();
      await drive.writeFile(ev.ref.wb, S);
      host.dropView?.('workbench', ev.ref.wb);
      tasks = tasks.filter(t => t.id !== ev.ref.id); refresh();
      toast('The task is marked done in its list too.');
    } catch { toast('The block is done, but its task list couldn’t be updated.'); }
  }

  const field = (label, value, onSet, props = {}) => h('label.cal-field', h('span', label), h('input.field', { type: 'text', value, ...props, on: { change: e => onSet(e.target.value, e.target), keydown: e => { if (e.key === 'Enter') e.target.blur(); } } }));
  const clock = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  function detail(ev) {
    const start = new Date(ev.start), end = new Date(ev.end), s = stateOf(ev, sel.day), repeats = ev.repeat !== 'none';
    const set = patch => { Object.assign(ev, patch, { u: Date.now() }); changed(); };
    const retime = (which, text, input) => {
      const min = parseTime(text);
      if (min === null) { toast('Type a time like 9:30 or 2pm.'); input.value = clock(which === 'start' ? start : end); return; }
      const next = new Date(which === 'start' ? start : end); next.setHours(0, min, 0, 0);
      if (which === 'start') set({ start: stampOf(next), end: stampOf(new Date(+next + (end - start))) });
      else set({ end: stampOf(next > start ? next : new Date(+start + 15 * 60000)) });
    };
    const redate = (text, input) => {
      const d = new Date(`${text.trim()}T00:00`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(text.trim()) || Number.isNaN(+d)) { toast('Type a date like 2026-12-31.'); input.value = dayOf(start); return; }
      d.setHours(start.getHours(), start.getMinutes());
      sel = { id: ev.id, key: ev.id, day: dayOf(d) };
      set({ start: stampOf(d), end: stampOf(new Date(+d + (end - start))) });
      ec.setOption('date', d);
    };
    return [
      h('div.cal-side-head', h('h2.cal-h', repeats ? `Block · ${new Date(`${sel.day}T00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}` : 'Block'), nav('Close', 'x', () => { sel = null; refresh(); })),
      field('Title', ev.title, v => set({ title: v.trim() }), { placeholder: 'What is this time for?' }),
      field(repeats ? 'First day' : 'Date', dayOf(start), redate),
      ev.allDay ? null : h('div.cal-two', field('Starts', clock(start), (v, i) => retime('start', v, i)), field('Ends', clock(end), (v, i) => retime('end', v, i))),
      h('div.cal-field', h('span', 'Repeats'), h('div.cal-seg', REPEATS.map(([id, label]) => h('button.btn.sm' + (ev.repeat === id ? '.on' : ''), { type: 'button', 'aria-pressed': String(ev.repeat === id), on: { click: () => { sel.key = id === 'none' ? ev.id : `${ev.id}@${sel.day}`; set({ repeat: id }); } } }, label)))),
      h('div.cal-field', h('span', 'Colour'), h('div.cal-colors', COLORS.map(c => h('button', { type: 'button', 'aria-label': `Colour ${c}`, 'aria-pressed': String(ev.color === c), style: { background: c }, on: { click: () => set({ color: c }) } })))),
      field('Note', ev.note, v => set({ note: v }), { placeholder: 'Anything to remember' }),
      ev.allDay ? null : h('div.cal-timer',
        h('div', h('span', 'Planned'), h('b', duration((end - start) / 1000))),
        h('div', h('span', 'Spent'), h('b.cal-spent', duration(spentSeconds(s)))),
        h('button.btn.sm', { type: 'button', on: { click: () => { play(s.runningSince ? 'stop' : 'record'); s.runningSince ? stopTimers(events) : startTimer(events, ev, sel.day); changed(); } } }, s.runningSince ? 'Stop timer' : 'Start timer')),
      h('button.btn.primary', { type: 'button', on: { click: () => finish(ev, sel.day, !s.doneAt) } }, s.doneAt ? 'Not done after all' : 'Mark done'),
      s.doneAt ? h('p.cal-mute', `Done ${new Date(s.doneAt).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`) : null,
      ev.ref ? h('a.cal-link', { href: `#/workbench/${encodeURIComponent(ev.ref.wb)}` }, 'Open its task list') : null,
      h('div.cal-del',
        repeats ? h('button.btn.sm', { type: 'button', on: { click: () => { const day = sel.day; sel = null; set({ skip: [...(ev.skip || []), day] }); } } }, 'Delete this day') : null,
        h('button.btn.sm', { type: 'button', on: { click: () => remove(ev) } }, repeats ? 'Delete all' : 'Delete')),
    ];
  }
  function remove(ev) {
    const before = { ...ev };
    for (const k of Object.keys(ev)) if (k !== 'id') delete ev[k];
    Object.assign(ev, { deleted: true, start: before.start, end: before.end, u: Date.now() });
    sel = null; changed();
    toast('Block deleted.', { label: 'Undo', run: () => { delete ev.deleted; Object.assign(ev, before, { u: Date.now() }); changed(); } });
  }

  function overview() {
    const monday = new Date(range.from); monday.setHours(0, 0, 0, 0);
    if (view === 'dayGridMonth') monday.setTime(Date.now()), monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const next = new Date(monday); next.setDate(next.getDate() + 7);
    const s = summary(events, monday, next), most = Math.max(3600, ...s.days.map(d => Math.max(d.planned, d.tracked)));
    const planned = new Set(occurrences(events, new Date(), new Date(Date.now() + 60 * 86400000)).map(o => o.ev.ref?.id).filter(Boolean));
    const week = [
      h('div.cal-side-head.cal-week', h('h2.cal-h', `Week of ${monday.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`)),
      h('div.cal-stats', h('div', h('b', duration(s.planned)), h('span', 'planned')), h('div', h('b', duration(s.tracked)), h('span', 'spent')), h('div', h('b', `${s.done}/${s.blocks}`), h('span', 'done'))),
      h('div.cal-days', s.days.map(d => h('div', { title: `Planned ${duration(d.planned)}, spent ${duration(d.tracked)}` },
        h('div.cal-bars', h('i', { style: { height: `${(d.planned / most) * 100}%` } }), h('i.spent', { style: { height: `${(d.tracked / most) * 100}%` } })),
        h('span', new Date(`${d.day}T00:00`).toLocaleDateString(undefined, { weekday: 'narrow' }))))),
    ];
    return [
      h('div.cal-side-head', h('h2.cal-h', 'To schedule')),
      h('p.cal-mute', isPhone() ? 'Tap a task to give it an hour.' : 'Drag a task onto a time.'),
      h('div.cal-tasks', tasks.filter(t => !planned.has(t.id)).slice(0, 60).map(t => h('button.cal-task', { type: 'button', 'data-task': t.id, on: { pointerdown: e => lift(e, t) } },
        h('span.cal-grip', { html: icon('grip', 14) }), h('span.cal-task-name', t.name), h('small', t.date ? `${t.list} · due ${new Date(`${t.date}T00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : t.list)))),
      ...week,
    ];
  }
  function paintSide() {
    const ev = sel && byId(sel.id);
    if (ev && !ev.deleted) { side.replaceChildren(...detail(ev).filter(Boolean)); return; }
    sel = null;
    side.replaceChildren(...overview());
  }

  // ---------- lift and drag a task onto a time (docs/DESIGN-SYSTEM.md, "Moving things") ----------
  const fromTask = (t, start) => add(start, new Date(+start + HOUR), { title: t.name, ref: { wb: t.wb, id: t.id } });
  function lift(e, task) {
    if (e.button !== 0) return;
    const row = e.currentTarget;
    if (isPhone()) { row.addEventListener('click', () => { const s = new Date(); s.setHours(s.getHours() + 1, 0, 0, 0); fromTask(task, s); }, { once: true }); return; }
    const x0 = e.clientX, y0 = e.clientY, box = row.getBoundingClientRect();
    let ghost = null;
    const move = ev => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
        ghost = row.cloneNode(true); ghost.classList.add('cal-ghost'); ghost.style.width = `${box.width}px`;
        screen.append(ghost); row.classList.add('is-placeholder'); play('lift');
      }
      ghost.style.transform = `translate(${box.left + ev.clientX - x0}px, ${box.top + ev.clientY - y0}px) rotate(.35deg) scale(1.015)`;
    };
    const end = drop => ev => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('keydown', esc);
      if (ghost) play('drop');
      row.classList.remove('is-placeholder'); ghost?.remove(); drag = null;
      if (!drop || !ghost) return;
      const at = ec.dateFromPoint(ev.clientX, ev.clientY);
      if (!at) return;
      const start = new Date(at.date); if (at.allDay) start.setHours(9, 0, 0, 0);
      fromTask(task, start);
    };
    const up = end(true), cancel = end(false), esc = ev => { if (ev.key === 'Escape') cancel(ev); };
    drag = cancel;
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('keydown', esc);
  }

  ec = EC.create(grid, {
    view, firstDay: 1, height: '100%', nowIndicator: true, editable: true, selectable: true, dayMaxEvents: true, scrollTime: '08:00:00', slotDuration: '00:30:00',
    headerToolbar: { start: '', center: '', end: '' }, allDayContent: 'all day', events: [],
    ...(isPhone() ? { dayHeaderFormat: d => `${d.toLocaleDateString(undefined, { weekday: 'narrow' })} ${d.getDate()}` } : {}),
    ...(isPhone() ? { views: { dayGridMonth: { dayHeaderFormat: { weekday: 'narrow' } } } } : {}),
    datesSet: () => queueMicrotask(() => {
      if (gone || !ec) return;
      const v = ec.getView();
      title.textContent = v.title;
      range = { from: v.activeStart, to: v.activeEnd };
      refresh();
    }),
    select: info => { ec.unselect(); info.allDay ? add(info.start, new Date(+info.start + HOUR), { allDay: view !== 'dayGridMonth' }) : add(info.start, info.end); },
    eventClick: ({ event }) => { if (event.id.startsWith('due:')) host.navigate(`#/workbench/${encodeURIComponent(event.id.split(':')[1])}`); else pick(event.id); },
    eventDrop: moved, eventResize: moved,
  });
  openTasks().then(list => { if (!gone) { tasks = list; refresh(); } }).catch(() => {});
  const tick = setInterval(() => { // the running timer and the "now" line
    const out = side.querySelector('.cal-spent'), ev = sel && byId(sel.id);
    if (out && ev && stateOf(ev, sel.day).runningSince) out.textContent = duration(spentSeconds(stateOf(ev, sel.day)));
  }, 10000);
  const onHide = () => flushCalendar();
  addEventListener('pagehide', onHide);
  return () => { gone = true; drag?.({}); clearInterval(tick); removeEventListener('pagehide', onHide); flushCalendar(); onCalendarState(() => {}); EC.destroy(ec); ec = null; };
}
