// The calendar is one file in Drive (Calendar.calendar). A copy stays on this computer so it opens at once and so
// reminders work from any screen. Saving reads Drive first and merges, so two devices don't overwrite each other.
import { play } from './sound.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import { mergeEvents, occurrences, dayOf } from './calendar-model.js';
import { remindersOn } from './notify.js';

const FILE = 'Calendar.calendar', CACHE = 'benchroom.calendar', SENT = 'benchroom.calendarReminded';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const owner = () => auth.getProfile()?.email || auth.getProfile()?.name || '';

let events = null, fileId = null, timer = 0, writing = Promise.resolve(), dirty = false, state = () => {};
const keep = () => { try { localStorage.setItem(CACHE, JSON.stringify({ owner: owner(), dirty, events })); } catch { /* storage is full: Drive still has it */ } };
const cached = () => { const c = read(CACHE, null); return c && c.owner === owner() ? c : null; };
export const onCalendarState = fn => { state = fn; };

const remote = async () => {
  fileId ||= (await drive.listFiles()).find(f => f.name === FILE)?.id || null;
  return fileId ? (await drive.readFile(fileId)).events || [] : [];
};

/** All blocks, deletion markers included. The array is the live one: change it, then call saveCalendar(). */
export async function loadCalendar() {
  const c = cached();
  events ||= c?.events || [];
  dirty ||= !!c?.dirty;
  try {
    const theirs = await remote();
    events.splice(0, events.length, ...mergeEvents(events, theirs));
    keep();
    if (dirty) saveCalendar();
  } catch (e) { if (e instanceof auth.AuthError || !events.length) throw e; state('Offline: showing the copy on this computer'); }
  return events;
}

export function saveCalendar() {
  dirty = true; keep(); state('Saving…');
  clearTimeout(timer);
  timer = setTimeout(flushCalendar, 600);
}
export function flushCalendar() {
  clearTimeout(timer);
  if (!dirty) return writing;
  return (writing = writing.then(async () => {
    if (!dirty) return;
    dirty = false;
    try {
      events.splice(0, events.length, ...mergeEvents(events, await remote()));
      const body = { kind: 'benchroom-calendar', version: 1, events };
      if (fileId) await drive.writeFile(fileId, body); else fileId = (await drive.createFile(FILE, body)).id;
      keep(); state(dirty ? 'Saving…' : 'Saved');
    } catch (e) {
      dirty = true; keep(); state('Not saved. It is kept on this computer.');
      clearTimeout(timer); timer = setTimeout(flushCalendar, 15000);
    }
  }));
}

/** A desktop notification five minutes before a block, while the app is open and reminders are on. */
function remind() {
  if (!remindersOn()) return;
  const list = events || cached()?.events || [], now = new Date(), sent = read(SENT, []);
  for (const o of occurrences(list, now, new Date(now.getTime() + 5 * 60000))) {
    const tag = `${o.key}:${o.start.getTime()}`;
    if (o.ev.allDay || o.state.doneAt || o.start < now - 60000 || sent.includes(tag)) continue;
    sent.push(tag);
    const when = o.start.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    play('notify');
    try { new Notification(o.ev.title || 'Time block', { body: `Starts at ${when}`, tag }); } catch { /* the browser may refuse */ }
  }
  try { localStorage.setItem(SENT, JSON.stringify(sent.slice(-50))); } catch { /* nothing to remember */ }
}

export function installCalendarReminders() {
  setTimeout(() => loadCalendar().catch(() => {}), 4000);
  setInterval(remind, 30000);
}
export const today = () => dayOf(new Date());
