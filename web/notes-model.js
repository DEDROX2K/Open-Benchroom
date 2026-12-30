// Quick notes, the parts with no page in them: merging two copies, how the cards stack in endless columns, and the lens
// that turns the flat wall into a ball (the same formula the shader in notes-globe.js draws with).

/** Both copies' notes, the later change of each winning; a deleted one stays as a marker so it can't come back. */
export function mergeNotes(mine = [], theirs = []) {
  const by = new Map();
  for (const n of [...theirs, ...mine]) if (!by.has(n.id) || n.updated >= by.get(n.id).updated) by.set(n.id, n);
  return [...by.values()].sort((a, b) => b.created - a.created);
}

/** The address, if that is all there is in this Markdown (as typed, <wrapped> or as [words](same)), else ''. */
export function loneLink(md) {
  const chip = /[\u2063\u2064]/.test(md || ''); // the writing box's own mark on a link it has named itself
  let s = String(md || '').replace(/[\u2063\u2064\u200B]/g, '').trim();
  const wrapped = /^\[([^\]]*)\]\(<?([^()\s>]+)>?\)$/.exec(s);
  if (wrapped) { if (!chip && !/^(https?:\/\/|www\.)/i.test(wrapped[1].replace(/\\/g, ''))) return ''; s = wrapped[2]; }
  s = s.replace(/^<|>$/g, '').replace(/\\([_*~.()\-#!&=?])/g, '$1');
  if (/^www\./i.test(s)) s = `https://${s}`;
  if (!/^https?:\/\/[^\s<>"'`]+$/i.test(s)) return '';
  try { return new URL(s).hostname.includes('.') ? s : ''; } catch { return ''; }
}

export const siteOf = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

export const GAP = 12, WIDE = 240;
const ENDLESS = 8; // fewer notes than this are shown once each: repeated, they would only look like copies

/** Columns of cards, each card going to the shortest one. `period` is how far down a column goes before it repeats. */
export function stack(heights, gap = GAP) {
  const n = heights.length, endless = n >= ENDLESS;
  const count = !n ? 0 : endless ? Math.max(3, Math.round(Math.sqrt(n))) : Math.min(n, 3);
  const cols = Array.from({ length: count }, () => ({ items: [], period: 0 }));
  heights.forEach((h, i) => {
    const col = cols.reduce((a, b) => (b.period < a.period ? b : a));
    col.items.push({ i, y: col.period, h }); col.period += h + gap;
  });
  const w = Math.max(0, count * (WIDE + gap) - gap), h = Math.max(0, ...cols.map(c => c.period - gap));
  return { cols, w, h, endless, gap };
}

/** Every card to draw: { i, x, y, w, h } in screen pixels from the middle, flat, out to `reachX` and `reachY`. */
export function tiles(wall, panX, panY, zoom, reachX, reachY) {
  const out = [], step = (WIDE + wall.gap) * zoom, across = wall.cols.length * step, w = WIDE * zoom;
  if (!across) return out;
  const left = panX - (wall.w * zoom) / 2;
  wall.cols.forEach((col, c) => {
    const x0 = left + c * step, turn = col.period * zoom, top = panY - (wall.endless ? turn : wall.h * zoom) / 2;
    const xs = wall.endless ? copies(x0, across, -reachX - w, reachX) : [x0];
    for (const it of col.items) {
      const h = it.h * zoom, y0 = top + it.y * zoom;
      for (const y of wall.endless ? copies(y0, turn, -reachY - h, reachY) : [y0]) for (const x of xs) out.push({ i: it.i, x, y, w, h });
    }
  });
  return out;
}
const SPREAD = [0, 1, -1, 2, -2];
/**
 * The corners of each wire between two cards, wired as Throughline's are (user, 2026-12-30): every wire on a side of a
 * card has its own place down that side, so no two ends meet; upright runs that would lie on one another take lanes of
 * their own in the space between the columns; corners are cut at 45 degrees. `pairs` are [{ a, b }], both
 * { x, y, w, h }, the same object for the same card; `gap` is between the columns, `scale` the zoom. Returns, for each
 * pair, its points: the first on a, the last on b.
 */
export function wireRoutes(pairs, gap, scale = 1) {
  const sides = pairs.map(({ a, b }) => (b.x > a.x + 1 ? [1, -1] : b.x < a.x - 1 ? [-1, 1] : [1, 1])); // -1 left, 1 right
  const on = new Map(), ends = pairs.map(() => [0, 0]);
  pairs.forEach(({ a, b }, i) => [a, b].forEach((card, end) => {
    const both = on.get(card) || on.set(card, { [-1]: [], 1: [] }).get(card);
    both[sides[i][end]].push({ i, end, far: end ? a : b });
  }));
  for (const [card, both] of on) for (const list of [both[-1], both[1]]) {
    list.sort((m, n) => m.far.y - n.far.y || m.far.x - n.far.x);
    const step = Math.min(20 * scale, (card.h - 56 * scale) / Math.max(1, list.length - 1));
    list.forEach((p, n) => { ends[p.i][p.end] = (n - (list.length - 1) / 2) * step; });
  }
  const runs = pairs.map(({ a, b }, i) => {
    const [sa] = sides[i], y1 = a.y + a.h / 2 + ends[i][0], y2 = b.y + b.h / 2 + ends[i][1];
    return { i, y1, y2, x1: sa > 0 ? a.x + a.w : a.x, x2: sides[i][1] > 0 ? b.x + b.w : b.x, gutter: pairs[i].gutter ?? (sa > 0 ? a.x + a.w : a.x) + sa * gap / 2 };
  });
  const taken = new Map(), lane = new Map(); // gutter -> for each lane, how far down it is used
  for (const r of [...runs].sort((m, n) => Math.min(m.y1, m.y2) - Math.min(n.y1, n.y2))) {
    if (Math.abs(r.y2 - r.y1) < 1) continue;
    const key = Math.round(r.gutter), used = taken.get(key) || [];
    let l = used.findIndex(end => end < Math.min(r.y1, r.y2));
    if (l < 0) l = used.length;
    used[l] = Math.max(r.y1, r.y2); taken.set(key, used); lane.set(r.i, l);
  }
  return runs.map(({ i, x1, x2, y1, y2, gutter }) => {
    if (Math.abs(y2 - y1) < 1 && x1 !== x2) return [[x1, y1], [x2, y2]];
    const x = gutter + SPREAD[(lane.get(i) || 0) % SPREAD.length] * gap / 8;
    const c = Math.min(8 * scale, Math.abs(y2 - y1) / 2, gap / 4), down = Math.sign(y2 - y1) || 1, [sa, sb] = sides[i];
    return [[x1, y1], [x - sa * c, y1], [x, y1 + down * c], [x, y2 - down * c], [x - sb * c, y2], [x2, y2]];
  });
}

/** Black or white, whichever reads on a card of this colour. */
export const inkOn = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.55 ? '#0F0F0A' : '#FFFFFF';
};
export const isColour = c => /^#[0-9a-f]{6}$/i.test(c || '');

function copies(at, every, from, to) {
  const out = [];
  for (let v = at + Math.ceil((from - at) / every) * every; v <= to; v += every) out.push(v);
  return out;
}

/** How hard the lens pulls at roundness k (0 flat, 1 a ball): the middle grows by `a`, the far parts are pulled in by `b`. */
export const lensOf = k => ({ a: 1 + 0.2 * k, b: 0.52 * k });

/** Where a flat point (from the middle of the screen) is drawn; R is half the screen's diagonal. */
export function lens(x, y, R, k) {
  const { a, b } = lensOf(k), r = Math.hypot(x, y) / R, held = b ? Math.min(r, 1 / Math.sqrt(b)) : r;
  const f = (r ? held / r : 1) * a / (1 + b * held * held);
  return [x * f, y * f];
}

/** The flat point behind a point on the screen, or null where the ball doesn't reach. */
export function unlens(x, y, R, k) {
  const { a, b } = lensOf(k), to = Math.hypot(x, y) / R;
  if (!to) return [0, 0];
  if (!b) return [x / a, y / a];
  const under = a * a - 4 * b * to * to;
  if (under < 0) return null;
  const f = (a - Math.sqrt(under)) / (2 * b * to) / to;
  return [x * f, y * f];
}

/** How big the ball is: half the screen's diagonal on a phone, and up to half as big again on a wider screen, where the
 *  same ball bends too much to read (user, 2026-12-29). */
export const ballFor = (halfW, halfH) => Math.hypot(halfW, halfH) * Math.max(1, Math.min(1.5, (halfW * 2) / 480));
