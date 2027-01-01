// Calendar screen (#/calendar): time blocks on the app's one calendar (calendar-view.js), tasks dragged in from your task
// lists, a timer and "done" on each block, and how the week went. Saved by calendar-store.js.
import { carry } from './carry.js';
import { play } from './sound.js';
import { clip } from './icon-life.js';
import { h, icon, toast } from './ui.js';
import * as drive from './drive.js';
import { isPhone } from './device.js';
import { normalizeWorkbench, doneId, defaultLabels } from './workbench-model.js';
import { colorPicker } from './colorpicker.js';
import { loadCalendar, saveCalendar, flushCalendar, onCalendarState } from './calendar-store.js';
import { watching } from './live.js';
import { createCalendar } from './calendar-view.js';
import { COLORS, REPEATS, moveBlock, newEvent, occurrences, setState, stateOf, spentSeconds, startTimer, stopTimers, summary, parseTime, duration, dayOf, stampOf } from './calendar-model.js';
import { BLEEPS } from './bleeps.js';

const VIEWS = [['day', 'Day'], ['3day', '3 days'], ['week', 'Week'], ['month', 'Month'], ['list', 'List', 'list'], ['log', 'Loglines', 'timeline']];
const HOUR = 3600000;

const isDone = label => !!label && (label.id === 'st_done' || /^done$/i.test(label.name));
const ink = c => { const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return (r * 299 + g * 587 + b * 114) / 1000 > 130 ? '#0F0F0A' : '#FFFFFF'; };

/** Unfinished tasks and their deadlines from every task list, and the labels those lists use. */
async function openTasks() {
  const byList = new Map(), all = new Map();
  const files = (await drive.listFiles()).filter(f => drive.kindOf(f.name) === 'workbench').slice(0, 25);
  const lists = await Promise.all(files.map(async f => {
    try {
      const S = normalizeWorkbench(await drive.readFile(f.id)), done = doneId(S);
      byList.set(f.id, S.labels.status);
      for (const l of S.labels.status) if (l.name && !all.has(l.name.toLowerCase())) all.set(l.name.toLowerCase(), l);
      return S.groups.flatMap(g => g.items).filter(i => i.name.trim() && i.status !== done).map(i => ({ wb: f.id, list: drive.titleOf(f.name), id: i.id, name: i.name, date: i.date }));
    } catch { return []; }
  }));
  return { tasks: lists.flat().sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')), byList, all: [...all.values()] };
}

export async function renderCalendar(root, host) {
  const screen = h('div.screen.cal', h('div.cal-note', 'Opening…'));
  root.append(screen);
  let events;
  try { events = await loadCalendar(); }
  catch (e) { screen.replaceChildren(h('div.cal-note', h('p', e.message), h('a', { href: '#/' }, 'Back to home'))); return; }

  let tasks = [], labels = { byList: new Map(), all: [] }, sel = null, gone = false, drag = null, colouring = false;
  const byId = id => events.find(e => e.id === id);
  const status = h('span.cal-status', { role: 'status' }), side = h('aside.cal-side');
  onCalendarState(text => {
    status.title = text;
    status.innerHTML = text === 'Saved' ? clip('saved-thumbs-up', { size: 14 }) : text === 'Saving…' ? clip('saving', { size: 14, loop: true }) : '';
    if (text !== 'Saved' && text !== 'Saving…') status.textContent = text;
  });
  const nav = (label, ic, run) => h('button.btn.sm' + (ic ? '.cal-ic' : ''), { type: 'button', title: label, 'aria-label': label, on: { click: run } }, ic ? h('span', { html: icon(ic, 16) }) : label);
  const stored = { timeGridDay: 'day', timeGridWeek: 'week', dayGridMonth: 'month', listWeek: 'list' };
  const kept = localStorage.getItem('benchroom.calView');
  const cal = createCalendar({
    head: true, title: false, pickDays: true, views: VIEWS, view: stored[kept] || kept || (isPhone() ? 'day' : 'week'), canResize: true,
    onView: v => localStorage.setItem('benchroom.calView', v),
    onRange: () => paintSide(),
    items,
    extra: { status, after: h('button.btn.sm.primary', { type: 'button', on: { click: () => { const s = new Date(); s.setMinutes(Math.ceil(s.getMinutes() / 30) * 30, 0, 0); add(s, new Date(+s + HOUR)); } } }, 'New block') },
    onCreate: (start, end, allDay) => add(start, end, { allDay }),
    onPick: item => { if (item.due) host.navigate(`#/workbench/${encodeURIComponent(item.wb)}`); else pick(item.id); },
    onMove: moved,
  });
  screen.replaceChildren(h('div.cal-main', cal.el, side));

  function items(from, to) {
    const blocks = occurrences(events, from, to).map(o => ({
      id: o.key, title: o.ev.title || 'Untitled', start: o.start, end: o.end, allDay: !!o.ev.allDay, color: ['#06705A', '#00C875'].includes(o.ev.color) ? '#AEF25F' : o.ev.color,
      done: !!o.state.doneAt, running: !!o.state.runningSince, picked: sel?.key === o.key,
    }));
    const due = tasks.filter(t => t.date).map(t => ({ id: `due:${t.wb}:${t.id}`, wb: t.wb, title: `Due: ${t.name}`, start: new Date(`${t.date}T00:00`), end: new Date(`${t.date}T23:59`), allDay: true, due: true, fixed: true }));
    return [...blocks, ...due];
  }
  const refresh = () => cal.paint();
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
  /** A block was carried or stretched. A repeating one moves as a whole series. */
  function moved(item, start, end, allDay) {
    const ev = byId(item.id.split('@')[0]);
    if (!ev || !start) return;
    moveBlock(ev, item.start, item.end, start, end, allDay);
    if (ev.repeat !== 'none') { toast('Every repeat of this block moved.'); if (sel?.id === ev.id) sel = null; }
    else if (sel?.id === ev.id) sel.day = dayOf(start);
    changed();
  }

  // ---------- the side: one block's details, or tasks and the week ----------
  async function tag(ev, day, label) {
    const done = isDone(label), was = stateOf(ev, day).doneAt;
    setState(ev, day, { label: label ? { id: label.id, name: label.name, color: label.color } : null, doneAt: done ? was || Date.now() : null });
    play(done && !was ? 'complete' : 'select');
    if (done && stateOf(ev, day).runningSince) stopTimers(events);
    changed();
    if (!ev.ref || ev.repeat !== 'none') return;
    try { // a block made from a task labels the task as well
      const raw = await drive.readFile(ev.ref.wb), S = normalizeWorkbench(raw), item = S.groups.flatMap(g => g.items).find(i => i.id === ev.ref.id), id = label ? S.labels.status.find(l => l.id === label.id || l.name.toLowerCase() === label.name.toLowerCase())?.id : null;
      if (!item || id === undefined || item.status === id) return;
      item.status = id; item.updatedAt = new Date().toISOString(); item.doneAt = done ? item.updatedAt : null;
      await drive.writeFile(ev.ref.wb, S);
      host.dropView?.('workbench', ev.ref.wb);
      if (done) tasks = tasks.filter(t => t.id !== ev.ref.id);
      refresh();
      toast('The task is labelled in its list too.');
    } catch { toast('The block is labelled, but its task list couldn’t be updated.'); }
  }

  function labelField(ev, s) {
    const list = labels.byList.get(ev.ref?.wb) || (labels.all.length ? labels.all : defaultLabels().status);
    const now = s.label?.id || (s.doneAt ? list.find(isDone)?.id : null);
    return h('div.cal-field', h('span', 'Label'), h('div.cal-labels', list.filter(l => l.name).map(l => h('button.cal-label', { type: 'button', 'aria-pressed': String(now === l.id), style: { background: l.color, color: ink(l.color) }, on: { click: () => tag(ev, sel.day, now === l.id ? null : l) } }, l.name))));
  }
  // the swatch opens the app's colour picker under it
  function colourField(ev, set) {
    const same = hex => hex.toUpperCase() === String(ev.color).toUpperCase();
    return h('div.cal-field', h('span', 'Colour'),
      h('button.cal-swatch', { type: 'button', 'aria-label': 'Pick a colour', title: 'Pick a colour', 'aria-expanded': String(colouring), style: { background: ev.color }, on: { click: () => { colouring = !colouring; paintSide(); } } }),
      colouring ? colorPicker({ value: ev.color, presets: COLORS.filter(c => c !== '#3F6B0A'), onCommit: hex => { if (!same(hex)) set({ color: hex }); } }).el : null);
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
      cal.setDate(d);
    };
    return [
      h('div.cal-side-head', h('h2.cal-h', repeats ? `Block · ${new Date(`${sel.day}T00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}` : 'Block'), nav('Close', 'x', () => { sel = null; refresh(); })),
      field('Title', ev.title, v => set({ title: v.trim() }), { placeholder: 'What is this time for?' }),
      field(repeats ? 'First day' : 'Date', dayOf(start), redate),
      ev.allDay ? null : h('div.cal-two', field('Starts', clock(start), (v, i) => retime('start', v, i)), field('Ends', clock(end), (v, i) => retime('end', v, i))),
      h('div.cal-field', h('span', 'Repeats'), h('div.cal-seg', REPEATS.map(([id, label]) => h('button.btn.sm' + (ev.repeat === id ? '.on' : ''), { type: 'button', 'aria-pressed': String(ev.repeat === id), on: { click: () => { sel.key = id === 'none' ? ev.id : `${ev.id}@${sel.day}`; set({ repeat: id }); } } }, label)))),
      colourField(ev, set),
      field('Note', ev.note, v => set({ note: v }), { placeholder: 'Anything to remember' }),
      ev.allDay ? null : h('div.cal-timer',
        h('div', h('span', 'Planned'), h('b', duration((end - start) / 1000))),
        h('div', h('span', 'Spent'), h('b.cal-spent', duration(spentSeconds(s)))),
        h('button.btn.sm', { type: 'button', on: { click: () => { play(s.runningSince ? 'stop' : 'record'); s.runningSince ? stopTimers(events) : startTimer(events, ev, sel.day); changed(); } } }, s.runningSince ? 'Stop timer' : 'Start timer')),
      labelField(ev, s),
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
    const range = cal.range, monday = new Date(cal.view === 'month' ? Date.now() : range.from);
    monday.setHours(0, 0, 0, 0);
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
    if (!cal) return;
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
    const x0 = e.clientX, y0 = e.clientY;
    let ghost = null, at = null;
    const move = ev => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
        ghost = carry({ host: screen, pieces: [[row]], x: x0, y: y0 }); row.classList.add('is-placeholder'); play('lift');
      }
      ghost.move(ev.clientX, ev.clientY);
      at = cal.preview(ev.clientX, ev.clientY);
    };
    const end = drop => () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('keydown', esc);
      drag = null; cal.clearPreview();
      if (!ghost) return;
      play('drop');
      // nowhere to land: it goes back where it came from
      if (!drop || !at?.date) { BLEEPS.flyHome(); ghost.drop().then(() => row.classList.remove('is-placeholder')); return; }
      ghost.remove(); row.classList.remove('is-placeholder');
      const start = new Date(at.date); if (at.allDay) start.setHours(9, 0, 0, 0);
      fromTask(task, start);
    };
    const up = end(true), cancel = end(false), esc = ev => { if (ev.key === 'Escape') cancel(); };
    drag = cancel;
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('keydown', esc);
  }

  cal.paint();
  const asked = sessionStorage.getItem('benchroom.calPick');
  if (asked) { sessionStorage.removeItem('benchroom.calPick'); pick(asked); }
  openTasks().then(r => { if (!gone) { tasks = r.tasks; labels = r; refresh(); } }).catch(() => {});
  const tick = setInterval(() => { // the running timer and the "now" line
    const out = side.querySelector('.cal-spent'), ev = sel && byId(sel.id);
    if (out && ev && stateOf(ev, sel.day).runningSince) out.textContent = duration(spentSeconds(stateOf(ev, sel.day)));
  }, 10000);
  const onHide = () => flushCalendar();
  addEventListener('pagehide', onHide);
  const cleanup = () => { gone = true; drag?.(); cal.destroy(); clearInterval(tick); removeEventListener('pagehide', onHide); flushCalendar(); onCalendarState(() => {}); };
  cleanup.onPoll = watching(f => f.name === 'Calendar.calendar' || drive.kindOf(f.name) === 'workbench', async () => {
    if (drag) return false;
    await loadCalendar(); // merged into the same list
    const r = await openTasks();
    if (gone) return;
    tasks = r.tasks; labels = r; refresh(); paintSide();
  });
  return cleanup;
}
