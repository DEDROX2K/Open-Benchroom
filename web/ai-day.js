// "Plan my day" and "how is my week": worked out from the tasks and calendar by the app itself, so nothing is missed or
// made up. No model, no DOM; tested in node.
import { localDay, addDays } from './due.js';

const OPEN = 9 * 60, SHUT = 18 * 60, LONG = 60, MOST = 5;
const pad = n => String(n).padStart(2, '0');
const hm = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const mins = s => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const RANK = { Critical: 0, Urgent: 0, High: 1, Medium: 2, Low: 3 };
const named = (day, now) => (day === localDay(now) ? 'Today' : day === addDays(now, 1) ? 'Tomorrow' : new Date(`${day}T00:00`).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'short' }));
const timeOf = e => (e.allDay ? 'all day' : e.start.slice(11));
const list = (head, rows) => (rows.length ? [`**${head}**`, ...rows.map(r => `- ${r}`), ''] : []);

/** tasks: open tasks ({ task, due, time, priority, list }); events: { title, start, end, allDay } from today on. */
export function planDay(tasks, events, now = new Date()) {
  const late = now.getHours() * 60 + now.getMinutes() >= SHUT - 30;
  const day = late ? addDays(now, 1) : localDay(now), today = localDay(now);
  const overdue = tasks.filter(t => t.due && t.due < day), due = tasks.filter(t => t.due === day);
  const on = events.filter(e => e.start.slice(0, 10) === day);
  const rank = t => RANK[t.priority] ?? 4;
  let want = [...overdue, ...due];
  const spare = !want.length;
  if (spare) want = tasks.filter(t => !t.due || t.due > day).sort((a, b) => rank(a) - rank(b) || String(a.due || '9').localeCompare(String(b.due || '9'))).slice(0, 3);
  const planned = new Set(on.map(e => e.title.toLowerCase()));
  want = want.filter(t => !planned.has(t.task.toLowerCase())).slice(0, MOST);

  const busy = on.filter(e => !e.allDay).map(e => [mins(e.start.slice(11)), e.end.slice(0, 10) === day ? mins(e.end.slice(11)) : 24 * 60]);
  const blocks = [];
  let at = late ? OPEN : Math.max(OPEN, Math.ceil((now.getHours() * 60 + now.getMinutes() + 5) / 30) * 30);
  const free = (from, to) => !busy.some(([a, b]) => from < b && to > a);
  for (const t of want) {
    let start = t.time && free(mins(t.time), mins(t.time) + LONG) ? mins(t.time) : null;
    if (start == null) {
      for (let m = at; m + LONG <= SHUT; m += 30) if (free(m, m + LONG)) { start = m; break; }
      if (start == null) continue;
      at = start + LONG;
    }
    busy.push([start, start + LONG]);
    blocks.push({ title: t.task, start: hm(start), end: hm(Math.min(start + LONG, 24 * 60 - 1)), on: true });
  }
  blocks.sort((a, b) => a.start.localeCompare(b.start));

  const text = [
    ...list('Overdue', overdue.map(t => `${t.task} (due ${t.due === today ? 'today' : t.due === addDays(now, -1) ? 'yesterday' : named(t.due, now)})`)),
    ...list(`Due ${named(day, now).toLowerCase()}`, due.map(t => t.task)),
    ...list(`On your calendar ${named(day, now).toLowerCase()}`, on.map(e => `${timeOf(e)} ${e.title}`)),
  ];
  if (!text.length) text.push(`Nothing is due and your calendar is clear ${named(day, now).toLowerCase()}.`, '');
  if (blocks.length) text.push(spare ? 'Nothing is due, so here are a few open tasks you could take on:' : `Here is a plan for ${named(day, now).toLowerCase()}. Turn off what you don’t want:`);
  else if (want.length) text.push('There is no free hour left between your meetings.');
  return { text: text.join('\n').trim(), date: day, blocks };
}

export function weekAhead(tasks, events, now = new Date()) {
  const today = localDay(now), end = addDays(now, 7);
  const text = [...list('Overdue', tasks.filter(t => t.due && t.due < today).map(t => t.task))];
  for (let n = 0; n < 7; n++) {
    const day = addDays(now, n);
    text.push(...list(named(day, now), [
      ...events.filter(e => e.start.slice(0, 10) === day).map(e => `${timeOf(e)} ${e.title}`),
      ...tasks.filter(t => t.due === day && day < end).map(t => `Due: ${t.task}`),
    ]));
  }
  return text.join('\n').trim() || 'Nothing is due and your calendar is clear for the next week.';
}
