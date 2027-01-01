// Blindspot's dates, weeks and documents. Pure, no DOM: tested in test/compass.test.js.
import { emptyCalibration } from './traits.js';
import { emptySectors } from './sectors-data.js';
import { emptyTimeline, mergeTimeline } from './life-data.js';
import { emptyCompare, mergeCompare } from './compare-data.js';
import { emptyRehearse, mergeRehearse } from './rehearse-data.js';
import { emptyMap, mergeMap, mergeFlows } from './map-data.js';

export const FILE_KIND = 'benchroom-compass';
const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromYmd = (s, time = '00:00') => { const [y, m, d] = s.split('-').map(Number), [h, mi] = time.split(':').map(Number); return new Date(y, m - 1, d, h, mi); };
export const addDays = (s, n) => { const d = fromYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
/** The same day `n` months on; the 31st becomes the month's last day. */
export function addMonths(s, n) {
  const [y, m, d] = s.split('-').map(Number), last = new Date(y, m - 1 + n + 1, 0).getDate();
  return ymd(new Date(y, m - 1 + n, Math.min(d, last)));
}
export const cycleEnd = c => addDays(addMonths(c.start, Math.max(1, c.months)), -1);
export const nextStartOf = c => (c.nextStart && c.nextStart > cycleEnd(c) ? c.nextStart : addDays(cycleEnd(c), 1));
export function phaseOf(c, now = new Date()) { const t = ymd(now); return t < c.start ? 'upcoming' : t > cycleEnd(c) ? 'ended' : 'active'; }

export const emptyData = () => ({ kind: FILE_KIND, version: 1, checkinDay: 0, checkinTime: '18:00', paused: false, settingsAt: 0, cycles: [], own: [], loops: [], calibration: emptyCalibration(), sectors: emptySectors(), timeline: emptyTimeline(), fears: [], feelings: [], ladders: [], sides: [], energy: [], compare: emptyCompare(), rehearse: emptyRehearse(), map: emptyMap(), flows: [] });
export const newCycle = (start, months, n) => ({
  id: `c${n}-${Math.random().toString(36).slice(2, 7)}`, n, start, months: Math.max(1, months), nextStart: '',
  stages: { past: {}, present: {}, future: {} }, cards: {}, weeks: {}, docs: {}, headings: {}, updatedAt: Date.now(),
});
export const currentCycle = data => data.cycles[data.cycles.length - 1] || null;

const mondayOf = d => addDays(ymd(d), -((d.getDay() + 6) % 7));
/** One check-in for every chosen weekday inside the cycle. Weeks are keyed by their Monday, so a new day or time keeps the answers. */
export function checkins(c, data) {
  const out = [], end = cycleEnd(c);
  let day = c.start;
  while (fromYmd(day).getDay() !== data.checkinDay) day = addDays(day, 1);
  for (; day <= end; day = addDays(day, 7)) { const at = fromYmd(day, data.checkinTime); out.push({ key: mondayOf(at), at, n: out.length + 1 }); }
  return out;
}
/** done, skipped, due (the latest one that has passed and isn't answered), unfilled, or upcoming. */
export function weekStates(c, data, now = new Date()) {
  const list = checkins(c, data), passed = list.filter(w => w.at <= now), last = passed[passed.length - 1];
  return list.map(w => {
    const s = c.weeks[w.key]?.status;
    return { ...w, state: s || (w.at > now ? 'upcoming' : w === last ? 'due' : 'unfilled') };
  });
}
/** The check-in to alert about now, or null. */
export function dueCheckin(data, now = new Date()) {
  const c = currentCycle(data);
  if (!c || data.paused) return null;
  const w = weekStates(c, data, now).find(x => x.state === 'due');
  if (!w || (c.weeks[w.key]?.snoozeUntil || 0) > now.getTime()) return null;
  return { cycle: c, week: w };
}
export const nextCheckin = (data, now = new Date()) => { const c = currentCycle(data); return c ? checkins(c, data).find(w => w.at > now) || null : null; };

export const wordCount = t => (String(t ?? '').match(/[\p{L}\p{N}]+(['’-][\p{L}\p{N}]+)*/gu) || []).length;

// The Habit loop: one row is { id, habit, lie, why, solution, level, pos, at } (older rows also hold a `trigger`, kept). A removed row stays as { id, gone, at } so that an older
// copy elsewhere can't bring it back.
export const liveLoops = data => (data.loops || []).filter(r => !r.gone).sort((a, b) => a.pos - b.pos);
const newest = (a = [], b = []) => { const map = new Map(a.map(r => [r.id, r])); for (const r of b) if (!map.has(r.id) || r.at > map.get(r.id).at) map.set(r.id, r); return [...map.values()]; };

/** Two copies of the data (this computer and Drive): the newer one of each cycle and loop wins; settings likewise. */
export function mergeData(a, b) {
  const s = (b.settingsAt || 0) > (a.settingsAt || 0) ? b : a;
  const map = new Map(a.cycles.map(c => [c.id, c]));
  for (const c of b.cycles) if (!map.has(c.id) || (c.updatedAt || 0) > (map.get(c.id).updatedAt || 0)) map.set(c.id, c);
  const calibration = (b.calibration?.at || 0) > (a.calibration?.at || 0) ? b.calibration : a.calibration || emptyCalibration();
  const sectors = (b.sectors?.at || 0) > (a.sectors?.at || 0) ? b.sectors : a.sectors || emptySectors();
  return { ...emptyData(), map: mergeMap(a.map, b.map), flows: mergeFlows(a.flows, b.flows), compare: mergeCompare(a.compare, b.compare), rehearse: mergeRehearse(a.rehearse, b.rehearse), timeline: mergeTimeline(a.timeline, b.timeline), sectors, calibration, loops: newest(a.loops, b.loops), fears: newest(a.fears, b.fears), feelings: newest(a.feelings, b.feelings), ladders: newest(a.ladders, b.ladders), sides: newest(a.sides, b.sides), energy: newest(a.energy, b.energy), checkinDay: s.checkinDay, checkinTime: s.checkinTime, paused: s.paused, settingsAt: s.settingsAt || 0, own: [...new Map([...(a.own || []), ...(b.own || [])].map(q => [q.id, q])).values()], cycles: [...map.values()].sort((x, y) => x.n - y.n || x.start.localeCompare(y.start)) };
}

// ---------- the documents: plain Markdown, one "## question" per answer, readable and editable in Pages ----------
const COMMENT = /\n*<!--benchmate:[\s\S]*-->\s*$/;
const norm = h => String(h).replace(/\\(.)/g, '$1').trim();
/** Split a document into what comes before the first question and one part per known heading. Unknown headings stay with the answer above. */
export function parseDoc(text, headings) {
  const all = String(text ?? '').replace(/\r\n/g, '\n');
  const tail = COMMENT.exec(all)?.[0].trim() || '';
  const known = new Set([...headings].map(norm));
  const pre = [], parts = [];
  for (const line of all.replace(COMMENT, '').split('\n')) {
    const m = /^##\s+(.*)$/.exec(line);
    if (m && known.has(norm(m[1]))) parts.push({ heading: norm(m[1]), lines: [] });
    else (parts.length ? parts[parts.length - 1].lines : pre).push(line);
  }
  const body = lines => lines.join('\n').replace(/^\n+|\s+$/g, '');
  return { pre: body(pre), parts: parts.map(p => ({ heading: p.heading, text: body(p.lines) })), tail };
}
export const readAnswer = (doc, heading) => doc.parts.find(p => p.heading === norm(heading))?.text || '';
export function setAnswer(doc, heading, text) {
  const p = doc.parts.find(x => x.heading === norm(heading));
  if (p) p.text = text; else if (text) doc.parts.push({ heading: norm(heading), text });
}
export const writeDoc = doc => [doc.pre, ...doc.parts.map(p => `## ${p.heading}\n\n${p.text}`.trimEnd()), doc.tail].filter(Boolean).join('\n\n') + '\n';
