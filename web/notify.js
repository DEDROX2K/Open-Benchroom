// Reminders and the notifications panel. A small digest of every workbench's dated, unfinished tasks is kept in
// localStorage (updated whenever a workbench is opened or saved, and re-read from Drive every 30 minutes), so the
// bell can show what is overdue without opening each file. Desktop notifications are opt-in (Settings > Reminders).
import { play } from './sound.js';
import * as drive from './drive.js';
import { normalizeWorkbench, doneId } from './workbench-model.js';
import { digestOf, dueItems, localDay } from './due.js';

const DUE_KEY = 'benchroom.due', ON_KEY = 'benchroom.reminders', SENT_KEY = 'benchroom.reminded', SCAN_KEY = 'benchroom.dueScan';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const subs = new Set();
export const onNotify = fn => { subs.add(fn); return () => subs.delete(fn); };
const changed = () => subs.forEach(f => f());

// ---------- the digest ----------
const digests = () => read(DUE_KEY, {});
export const allDigests = digests;
export const dueNow = () => dueItems(digests());
// "Clear all" hides what is listed now, on this device, until tomorrow; the tasks themselves are untouched. What is
// cleared leaves the counts too: the number on the bell is only ever what its panel still lists.
const CLEARED = 'benchroom.cleared', keyOf = i => `${i.wb}/${i.name}/${i.date}`;
export const cleared = () => { const c = read(CLEARED, null), today = c?.day === localDay(); return { at: today ? c.at : 0, ids: new Set(today ? c.ids : []) }; };
export const dueShown = () => { const d = dueNow(), { ids } = cleared(), keep = l => l.filter(i => !ids.has(keyOf(i))); return { overdue: keep(d.overdue), today: keep(d.today) }; };
export function clearNotices() {
  const d = dueNow(), ids = [...d.overdue, ...d.today].map(keyOf).concat(extraNotices().map(x => x.id));
  localStorage.setItem(CLEARED, JSON.stringify({ day: localDay(), at: Date.now(), ids })); changed();
}
export const dueCount = () => { const d = dueShown(); return d.overdue.length + d.today.length; };
export function noteWorkbench(id, S) {
  const all = digests(); all[id] = { title: S.title || 'Untitled tasks', items: digestOf(S, doneId(S)) };
  localStorage.setItem(DUE_KEY, JSON.stringify(all)); changed();
}
export function forgetWorkbench(id) { const all = digests(); delete all[id]; localStorage.setItem(DUE_KEY, JSON.stringify(all)); changed(); }
/** Re-read every workbench from Drive (at most 25) unless that was done in the last 30 minutes. */
export async function scanAll(force = false) {
  if (!force && Date.now() - read(SCAN_KEY, 0) < 30 * 60 * 1000) return;
  const files = (await drive.listFiles()).filter(f => drive.kindOf(f.name) === 'workbench').slice(0, 25);
  const next = {};
  for (const f of files) {
    try { const S = normalizeWorkbench(await drive.readFile(f.id)); next[f.id] = { title: drive.titleOf(f.name), items: digestOf(S, doneId(S)) }; } catch { /* skip an unreadable file */ }
  }
  localStorage.setItem(DUE_KEY, JSON.stringify(next)); localStorage.setItem(SCAN_KEY, JSON.stringify(Date.now())); changed();
}

// ---------- things that happened this session (shown under the due tasks) ----------
const notices = [];
export const recentNotices = () => notices;
export function addNotice(text, href = '') { notices.unshift({ at: Date.now(), text, href }); notices.length = Math.min(notices.length, 15); changed(); }

// ---------- other things waiting (Blindspot's check-in) ----------
const sources = new Set();
/** A source returns [{ id, title, meta, run }]; it shows in the same panel and makes the bell blink. */
export const addNoticeSource = fn => { sources.add(fn); changed(); };
export const extraNotices = () => [...sources].flatMap(f => f());
export const pokeNotify = () => changed();

// ---------- desktop reminders ----------
export const remindersOn = () => read(ON_KEY, false) && typeof Notification !== 'undefined' && Notification.permission === 'granted';
/** Turn reminders on (asks the browser for permission; must run from a click) or off. Resolves with whether they are on. */
export async function setReminders(on) {
  if (!on) { localStorage.setItem(ON_KEY, 'false'); return false; }
  if (typeof Notification === 'undefined') return false;
  const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  localStorage.setItem(ON_KEY, JSON.stringify(p === 'granted'));
  return p === 'granted';
}
/** One desktop notification a day (per set of overdue tasks), when reminders are on. */
export function checkReminders() {
  if (!remindersOn()) return;
  const d = dueNow(), n = d.overdue.length + d.today.length;
  if (!n) return;
  const sig = `${localDay()}:${d.overdue.length}:${d.today.length}`;
  if (read(SENT_KEY, '') === sig) return;
  localStorage.setItem(SENT_KEY, JSON.stringify(sig));
  const names = [...d.overdue, ...d.today].slice(0, 3).map(i => i.name).join(', ');
  const body = `${d.overdue.length ? `${d.overdue.length} overdue` : ''}${d.overdue.length && d.today.length ? ', ' : ''}${d.today.length ? `${d.today.length} due today` : ''}: ${names}`;
  play('notify');
  try { new Notification('Benchroom tasks', { body, tag: 'benchroom-due' }); } catch { /* the browser may refuse */ }
}

export function installNotifications(host) {
  const tick = () => scanAll().then(checkReminders).catch(() => {});
  setTimeout(tick, 2500);
  setInterval(() => { scanAll().then(checkReminders).catch(() => {}); }, 10 * 60 * 1000);
  host.on('run.finished', p => addNotice(p?.status === 'error' ? 'A reply failed.' : 'A reply is ready.', p?.canvasId ? `#/canvas/${encodeURIComponent(p.canvasId)}` : ''));
}
