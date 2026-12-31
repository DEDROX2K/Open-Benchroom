// A plan: a few days off and what goes on each of them ("Long weekend.plan"). Its tasks are a task list of its own, kept
// inside the file (`book`, the same shape as a Tasks file), so they never show in Today, the reminders or the calendar.
// A task sits on the plan's calendar by its deadline and time. The checklist is plain ticks. Tested in test/plan.test.js.
import { normalizeWorkbench, newGroup, doneId } from './workbench-model.js';

export const MAX_DAYS = 31;
export const BLOCK = 60; // minutes a task takes on the calendar

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const uid = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const emptyPlan = (title = 'Untitled') => ({ kind: 'benchroom-plan', version: 1, title, start: null, days: [], book: null, checklist: [] });
export const emptyDay = () => ({ name: '' });
const minute = v => Number.isInteger(v) && v >= 0 && v <= 1440;
/** When that day starts and ends, in minutes, if it was moved (the calendar's orbs). */
const restOf = d => ({ ...(minute(d?.wake) && { wake: d.wake }), ...(minute(d?.sleep) && { sleep: d.sleep }), ...(minute(d?.lunch) && { lunch: d.lunch }) });
export const newCheck = (text, day = null) => ({ id: uid(), text: str(text, 300).trim(), done: false, day }); // day: 0 for the first, null for none
export const newBook = () => normalizeWorkbench({ title: 'Tasks', colOrder: ['name', 'priority', 'status', 'date', 'time'], groups: [{ ...newGroup(0), name: 'Tasks' }] });

/** Whatever was in the file, made safe to draw. A plan with no days has not been set up yet. */
export function normalizePlan(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const start = DAY.test(r.start) ? r.start : null;
  const days = start && Array.isArray(r.days) ? r.days.slice(0, MAX_DAYS).map(d => ({ name: str(d?.name, 80), ...restOf(d) })) : [];
  const checklist = (Array.isArray(r.checklist) ? r.checklist : []).map(t => ({ id: str(t?.id, 40) || uid(), text: str(t?.text, 300), done: !!t?.done, day: Number.isInteger(t?.day) && t.day >= 0 && t.day < days.length ? t.day : null }));
  return { ...emptyPlan(str(r.title, 120) || 'Untitled'), start, days, book: start ? (r.book ? normalizeWorkbench(r.book) : newBook()) : null, checklist };
}

export const setUp = (plan, start, count) => Object.assign(plan, { start, book: plan.book || newBook(), days: Array.from({ length: Math.min(MAX_DAYS, Math.max(1, Math.round(count) || 1)) }, emptyDay) });

/** "2026-12-30" plus n days, in the same form. */
export function shiftDay(day, n) {
  const [y, m, d] = day.split('-').map(Number), x = new Date(Date.UTC(y, m - 1, d + n));
  return x.toISOString().slice(0, 10);
}
export const dateOf = (plan, i) => shiftDay(plan.start, i);
export const lastDay = plan => dateOf(plan, plan.days.length - 1);
/** Which day of the plan `today` is (0 for the first), or -1 outside it. */
export const dayIndex = (plan, today) => plan.days.findIndex((_, i) => dateOf(plan, i) === today);
/** Still worth a place at the top of Home: not set up yet, under way, or still to come. */
export const isAhead = (plan, today) => !plan.days.length || lastDay(plan) >= today;

export const minutesOf = time => (time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) : null);
export const timeOf = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const tasksOn = (plan, i) => (plan.book?.groups || []).flatMap(g => g.items).filter(t => t.date === dateOf(plan, i));
export const openOn = (plan, i) => { const done = plan.book && doneId(plan.book); return tasksOn(plan, i).filter(t => t.status !== done); };

/** Nothing sits on a day without a time: each such task takes the next free hour from waking. True if any did. */
export function settle(plan) {
  let did = false;
  plan.days.forEach((day, i) => {
    const all = tasksOn(plan, i), taken = all.filter(t => t.time).map(t => minutesOf(t.time));
    for (const t of all.filter(x => !x.time)) {
      const wake = day.wake ?? 360, lunch = day.lunch ?? 720;
      let at = Math.ceil(wake / BLOCK) * BLOCK;
      while (at < 1440 - BLOCK && (Math.abs(lunch - at) < BLOCK || taken.some(m => Math.abs(m - at) < BLOCK))) at += BLOCK;
      t.time = timeOf(at); taken.push(at); did = true;
    }
  });
  return did;
}

/** Side by side where blocks overlap: each gets `col` of `cols`. Takes [{ start }] in minutes, returns them in order. */
export function layout(blocks) {
  const sorted = [...blocks].sort((a, b) => a.start - b.start), out = [];
  let cluster = [], ends = [];
  const close = () => { cluster.forEach(b => { b.cols = ends.length; out.push(b); }); cluster = []; ends = []; };
  for (const b of sorted) {
    if (ends.length && b.start >= Math.max(...ends)) close();
    let col = ends.findIndex(e => e <= b.start);
    if (col < 0) col = ends.length;
    ends[col] = b.start + BLOCK;
    cluster.push({ ...b, col });
  }
  close();
  return out;
}

export const prettyDay = (day, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(`${day}T00:00`).toLocaleDateString(undefined, opts);
export const spanLabel = plan => (plan.days.length > 1 ? `${prettyDay(plan.start)} to ${prettyDay(lastDay(plan))}` : prettyDay(plan.start));
