// Energy Ledger: what drained you and what restored you, a day at a time. No score and no verdict: the two sides stand
// beside each other, and what keeps coming back is counted. Pure, no DOM: tested in test/energy.test.js.
//
// Saved as a list of { id, day: 'YYYY-MM-DD', side: 'drain' | 'restore', text, size: 0..3, at }. A removed entry stays as
// { id, gone, at } so that an older copy elsewhere can't bring it back.

export const SIDES = [
  { id: 'drain', head: 'Drained', ask: 'What drained you?', example: 'e.g. A meeting with no end' },
  { id: 'restore', head: 'Restored', ask: 'What restored you?', example: 'e.g. A walk without the phone' },
];
export const SIZES = ['A little', 'A good part of it', 'Nearly all of it'];
/** How far back "Comes back" and the quick picks look. */
export const RECENT = 30;

const said = t => !!String(t ?? '').trim();
/** Two entries are the same thing if they read the same, whatever the capitals, spaces or final full stop. */
export const sameAs = t => String(t ?? '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/[.!?…]+$/, '').trim();
/** One not rated still counts, as the smallest. */
export const weight = e => Math.min(3, Math.max(1, Number(e.size) || 1));

const pad = n => String(n).padStart(2, '0');
export const shiftDay = (day, n) => {
  const [y, m, d] = day.split('-').map(Number), x = new Date(y, m - 1, d + n);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
};

export const written = list => (list || []).filter(e => !e.gone && said(e.text));
export const entriesOn = (list, day, side) => written(list).filter(e => e.day === day && e.side === side);

/** The `n` days ending on `last`, oldest first, each with how much drained and restored it holds. */
export function daysUpTo(list, last, n) {
  const all = written(list);
  return Array.from({ length: n }, (_, i) => {
    const day = shiftDay(last, i - n + 1), here = all.filter(e => e.day === day);
    const sum = side => here.filter(e => e.side === side).reduce((t, e) => t + weight(e), 0);
    return { day, drain: sum('drain'), restore: sum('restore') };
  });
}

/** Everything written on one side in the last `RECENT` days up to `today`, one line each, the most days first. */
function gathered(list, side, today) {
  const from = shiftDay(today, 1 - RECENT), by = new Map();
  for (const e of written(list)) {
    if (e.side !== side || e.day < from || e.day > today) continue;
    const key = sameAs(e.text);
    const g = by.get(key) || { key, text: e.text.trim(), size: e.size || 0, days: new Set(), last: '' };
    g.days.add(e.day);
    if (e.day >= g.last) Object.assign(g, { last: e.day, text: e.text.trim(), size: e.size || 0 }); // as it was written last
    by.set(key, g);
  }
  return [...by.values()].map(g => ({ ...g, days: g.days.size })).sort((a, b) => b.days - a.days || b.last.localeCompare(a.last));
}
/** What has been written on two days or more. */
export const comesBack = (list, side, today, max = 3) => gathered(list, side, today).filter(g => g.days > 1).slice(0, max);
/** Things written before and not yet on `day`, offered to be pressed in place of typing them again. */
export function picks(list, side, day, today, max = 5) {
  const have = new Set(entriesOn(list, day, side).map(e => sameAs(e.text)));
  return gathered(list, side, today).filter(g => !have.has(g.key)).slice(0, max);
}
