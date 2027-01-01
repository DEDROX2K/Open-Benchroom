// The calendar's rules, no DOM and no Drive: time blocks, repeats, the timer, what was done, and merging two copies.
// Times are local "YYYY-MM-DDTHH:mm". Tested in test/calendar-model.test.js.
export const REPEATS = [['none', 'Once'], ['daily', 'Daily'], ['weekdays', 'Weekdays'], ['weekly', 'Weekly']];
export const COLORS = ['#AEF25F', '#3F6B0A', '#B26A00', '#C4262E', '#5B5C66'];
const pad = n => String(n).padStart(2, '0');
export const dayOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const stampOf = d => `${dayOf(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const at = s => new Date(s.length > 10 ? s : `${s}T00:00`);
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());

export function newEvent({ title = '', start, end, allDay = false, ref = null }, now = Date.now()) {
  return { id: crypto.randomUUID(), title, start: stampOf(start), end: stampOf(end), allDay, color: COLORS[0], repeat: 'none', note: '', ...(ref ? { ref } : {}), u: now };
}

const happens = (ev, d) => {
  if (ev.repeat === 'daily') return true;
  if (ev.repeat === 'weekdays') return d.getDay() > 0 && d.getDay() < 6;
  return d.getDay() === at(ev.start).getDay();
};

/** What is on between `from` and `to`: one entry per block, and one per day for a repeating block. */
export function occurrences(events, from, to) {
  const out = [];
  for (const ev of events) {
    if (ev.deleted) continue;
    const start = at(ev.start), end = at(ev.end), length = end - start;
    if (ev.repeat === 'none' || !ev.repeat) {
      if (start < to && (end > from || start >= from)) out.push({ key: ev.id, id: ev.id, day: dayOf(start), ev, start, end, state: ev });
      continue;
    }
    let d = start;
    if (d < from) { d = new Date(from.getFullYear(), from.getMonth(), from.getDate() - 1, start.getHours(), start.getMinutes()); if (d < start) d = start; }
    for (; d < to; d = addDays(d, 1)) {
      const day = dayOf(d), last = new Date(d.getTime() + length);
      if (!happens(ev, d) || ev.skip?.includes(day) || last <= from) continue;
      out.push({ key: `${ev.id}@${day}`, id: ev.id, day, ev, start: d, end: last, state: ev.log?.[day] || {} });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** A block was carried or stretched: from (oldStart, oldEnd) to (start, end). A repeating one moves as a whole series. */
export function moveBlock(ev, oldStart, oldEnd, start, end, allDay, now = Date.now()) {
  const shift = start - oldStart, grow = (end - start) - (oldEnd - oldStart), from = at(ev.start), to = at(ev.end);
  Object.assign(ev, { start: stampOf(new Date(+from + shift)), end: stampOf(new Date(+to + shift + grow)), allDay: !!allDay, u: now });
}

/** Change what happened (done, time spent) for one block, or for one day of a repeating one. */
export function setState(ev, day, patch, now = Date.now()) {
  if (!ev.repeat || ev.repeat === 'none') Object.assign(ev, patch);
  else ev.log = { ...ev.log, [day]: { ...ev.log?.[day], ...patch } };
  ev.u = now;
}
export const stateOf = (ev, day) => (!ev.repeat || ev.repeat === 'none' ? ev : ev.log?.[day] || {});
export const spentSeconds = (state, now = Date.now()) => (state.spent || 0) + (state.runningSince ? Math.max(0, (now - state.runningSince) / 1000) : 0);

/** Only one timer runs at a time: stop whatever is running and keep its seconds. */
export function stopTimers(events, now = Date.now()) {
  for (const ev of events) {
    if (ev.runningSince) Object.assign(ev, { spent: spentSeconds(ev, now), runningSince: null, u: now });
    for (const [day, s] of Object.entries(ev.log || {})) if (s.runningSince) setState(ev, day, { spent: spentSeconds(s, now), runningSince: null }, now);
  }
}
export function startTimer(events, ev, day, now = Date.now()) {
  stopTimers(events, now);
  setState(ev, day, { runningSince: now }, now);
}

/** Planned against tracked for the timed blocks between two dates, with a row per day. */
export function summary(events, from, to, now = Date.now()) {
  const days = [];
  for (let d = from; d < to; d = addDays(d, 1)) days.push({ day: dayOf(d), planned: 0, tracked: 0 });
  const total = { planned: 0, tracked: 0, done: 0, blocks: 0, days };
  for (const o of occurrences(events, from, to)) {
    if (o.ev.allDay) continue;
    const planned = (o.end - o.start) / 1000, tracked = spentSeconds(o.state, now), row = days.find(r => r.day === o.day);
    total.planned += planned; total.tracked += tracked; total.blocks++; if (o.state.doneAt) total.done++;
    if (row) { row.planned += planned; row.tracked += tracked; }
  }
  return total;
}

/** Two copies of the calendar (this computer's and Drive's): for each block the latest change wins. Deletions are kept as markers. */
export function mergeEvents(a, b) {
  const by = new Map();
  for (const ev of [...(a || []), ...(b || [])]) { const have = by.get(ev?.id); if (ev?.id && (!have || (ev.u || 0) > (have.u || 0))) by.set(ev.id, ev); }
  return [...by.values()].sort((x, y) => x.id.localeCompare(y.id));
}

/** "9", "930", "9:30", "9.30pm", "21:15" -> minutes after midnight, or null. */
export function parseTime(text) {
  const m = /^\s*(\d{1,2})(?:[:.]?(\d{2}))?\s*(a|p)?\.?m?\.?\s*$/i.exec(String(text || ''));
  if (!m) return null;
  let h = Number(m[1]); const min = Number(m[2] || 0), half = m[3]?.toLowerCase();
  if (half) { if (h < 1 || h > 12) return null; h = (h % 12) + (half === 'p' ? 12 : 0); }
  return h < 24 && min < 60 ? h * 60 + min : null;
}

export function duration(seconds) {
  const m = Math.round(seconds / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`;
}
