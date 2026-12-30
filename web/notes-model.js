// Quick notes, the parts with no page in them: merging two copies, how the cards stack in endless columns, and the lens
// that turns the flat wall into a ball (the same formula the shader in notes-globe.js draws with).

/** Both copies' notes, the later change of each winning; a deleted one stays as a marker so it can't come back. */
export function mergeNotes(mine = [], theirs = []) {
  const by = new Map();
  for (const n of [...theirs, ...mine]) if (!by.has(n.id) || n.updated >= by.get(n.id).updated) by.set(n.id, n);
  return [...by.values()].sort((a, b) => b.created - a.created);
}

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
/** The corners of the wire from card a to card b (both { x, y, w, h }), with `gap` between columns: right angles, out of
 *  one side, along the space between the columns, into the other. The first point is on a, the last on b. */
export function wireRoute(a, b, gap) {
  const ay = a.y + a.h / 2, by = b.y + b.h / 2;
  if (b.x > a.x + 1) { const mid = b.x - gap / 2; return [[a.x + a.w, ay], [mid, ay], [mid, by], [b.x, by]]; }
  if (b.x < a.x - 1) { const mid = b.x + b.w + gap / 2; return [[a.x, ay], [mid, ay], [mid, by], [b.x + b.w, by]]; }
  const mid = a.x + a.w + gap / 2;
  return [[a.x + a.w, ay], [mid, ay], [mid, by], [b.x + b.w, by]];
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
