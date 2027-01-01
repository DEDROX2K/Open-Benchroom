// Blindspot Review: the dated snapshots, and what the Review screen reads out of them. Pure, no DOM, no AI: tested in
// test/review.test.js. Blindspot overwrites its values, so this list is the only history. It is only ever added to.
//
// A snapshot is { id, key, at, v, base? }. `key` says what it is of; `v` is how it stood at `at`:
//   fear/<id>          { heat, state }                     rating 1 to 5 (0: not rated) and place on the board
//   habit/<id>         { level }                           strength 1 to 5
//   sector/<id>        { nr, ir }                          as it is, as wanted, 1 to 10
//   self/<trait>       { v }                               your own rating in Comparison Trace, 1 to 10
//   week/<cycle>/<key> { weekAt, status, did, avoided }    one weekly check-in, in the user's words
//   cycle/<cycle>      { n, start, end, words: [{ stage, q, text }] }   what was written, as the cycle ended
// `base` marks a value that was already there when its history began.
import { liveFears, stateOf } from './fear-data.js';
import { liveLoops, cycleEnd, checkins } from './model.js';
import { hasCrisis } from './safety.js';

export const HISTORY_KIND = 'benchroom-compass-history';
export const emptyHistory = () => ({ kind: HISTORY_KIND, version: 1, from: 0, items: [] });

/** Two copies (this computer and Drive): every snapshot of both is kept, and the earlier start. */
export function mergeHistory(a, b) {
  const map = new Map([...(a?.items || []), ...(b?.items || [])].map(x => [x.id, x]));
  const from = [a?.from, b?.from].filter(Boolean);
  return { ...emptyHistory(), from: from.length ? Math.min(...from) : 0, items: [...map.values()].sort((x, y) => x.at - y.at) };
}

const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const latestByKey = history => {
  const map = new Map();
  for (const x of history.items) if (!map.has(x.key) || x.at >= map.get(x.key).at) map.set(x.key, x);
  return map;
};

/** Add one snapshot, unless it says what the last one of its key says. `same` compares only what matters. */
export function keep(history, key, v, now = Date.now(), { base = false, same = x => x, last = latestByKey(history).get(key) } = {}) {
  if (last && JSON.stringify(same(last.v)) === JSON.stringify(same(v))) return false;
  history.items.push({ id: newId(), key, at: now, v, ...(base && !last ? { base: true } : null) });
  return true;
}

/** How every rated thing stands now. */
export function values(data) {
  return [
    ...liveFears(data.fears).map(f => [`fear/${f.id}`, { heat: f.heat || 0, state: stateOf(f) }]),
    ...liveLoops(data).filter(r => r.level > 0).map(r => [`habit/${r.id}`, { level: r.level }]),
    ...Object.entries(data.sectors?.rows || {}).filter(([, r]) => r.nr || r.ir).map(([id, r]) => [`sector/${id}`, { nr: r.nr || 0, ir: r.ir || 0 }]),
    ...Object.entries(data.compare?.mine || {}).filter(([, r]) => r.v).map(([id, r]) => [`self/${id}`, { v: r.v }]),
  ];
}

/** Snapshot whatever has changed since its last one. `base`: this is the first look, not a change the user just made. */
export function record(history, data, now = Date.now(), base = false) {
  history.from ||= now;
  const last = latestByKey(history);
  return values(data).filter(([key, v]) => keep(history, key, v, now, { base, last: last.get(key) })).length;
}

const SETTLE = 10 * 60e3; // clicking 1, 2, 3 on the way to 4 is one change
/** The dated points of one key, oldest first: passing clicks and repeats left out. */
export function series(history, key) {
  const list = history.items.filter(x => x.key === key).sort((a, b) => a.at - b.at);
  const settled = list.filter((x, i) => x.base || !list[i + 1] || list[i + 1].at - x.at >= SETTLE);
  return settled.filter((x, i) => !i || JSON.stringify(x.v) !== JSON.stringify(settled[i - 1].v));
}

/** The newest snapshot of each key that starts with `prefix`. */
export const latest = (history, prefix) => [...latestByKey(history).values()].filter(x => x.key.startsWith(prefix));

/** The saved cycles, first to last. */
export const cycles = history => latest(history, 'cycle/').sort((a, b) => a.v.start.localeCompare(b.v.start) || a.v.n - b.v.n);

/** Keep a cycle's words once it has ended. Kept again only if its end date moved. Empty ones are not kept. */
export function keepCycle(history, c, words, now = Date.now()) {
  if (!words.length) return false;
  return keep(history, `cycle/${c.id}`, { n: c.n, start: c.start, end: cycleEnd(c), words }, now, { same: v => v.end });
}
export const hasCycle = (history, c) => latest(history, `cycle/${c.id}`).some(x => x.v.end === cycleEnd(c));

/** The passed check-ins of a cycle, with what was recorded about each. */
export const passedWeeks = (c, data, now = Date.now()) => checkins(c, data).filter(w => w.at.getTime() <= now)
  .map(w => ({ ...w, status: c.weeks[w.key]?.status || '' }));

/** Keep one weekly check-in: answered or skipped, or written in and then left behind. */
export function keepWeek(history, c, w, { did = '', avoided = '' }, now = Date.now(), open = false) {
  if (!w.status && (open || !(did.trim() || avoided.trim()))) return false;
  return keep(history, `week/${c.id}/${w.key}`, { weekAt: w.at.getTime(), status: w.status, did, avoided }, now, { same: v => [v.status, v.did, v.avoided] });
}

const DAY = 864e5;
/** Over the last `n` weeks: how many check-ins have writing under each of the two questions. Nothing reads the words. */
export function weekCounts(history, n, now = Date.now()) {
  const list = latest(history, 'week/').filter(x => x.v.weekAt <= now && x.v.weekAt > now - n * 7 * DAY);
  return { did: list.filter(x => x.v.did?.trim()).length, avoided: list.filter(x => x.v.avoided?.trim()).length, checkins: list.length };
}

/** How far apart "as it is" and "as wanted" are at each dated point, for parts rated on both sides. */
export const gapSeries = (history, id) => series(history, `sector/${id}`).filter(x => x.v.nr && x.v.ir).map(x => ({ at: x.at, nr: x.v.nr, ir: x.v.ir, gap: Math.abs(x.v.ir - x.v.nr) }));

/** Two saved cycles' words, question by question, in the order of the first and then what is only in the second. */
export function thenAndNow(a, b) {
  const rows = new Map();
  for (const [side, cycle] of [['then', a], ['now', b]]) for (const w of cycle.v.words) {
    const key = `${w.stage}\n${w.q}`;
    if (!rows.has(key)) rows.set(key, { stage: w.stage, q: w.q, then: '', now: '' });
    rows.get(key)[side] = w.text;
  }
  const order = ['past', 'present', 'future'];
  return [...rows.values()].sort((x, y) => order.indexOf(x.stage) - order.indexOf(y.stage));
}

/** A fear any part of which has words on the safety list is not shown on Review. */
export const unsafeFear = f => [f.title, f.where, f.story, f.after, ...(f.weaker || []), ...(f.stronger || []), ...(f.chain || [])].some(hasCrisis);
