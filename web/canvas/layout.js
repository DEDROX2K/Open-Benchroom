// Where new nodes go on a canvas: in rings around the chat box (the "hub" at the origin) and around the node being
// answered, so a conversation grows outward in every direction instead of down a page. Shared by the browser (the
// prompt you write) and the server (the reply the pipeline adds). Pure functions: no DOM, no Node APIs.

/** The chat box, in canvas coordinates. Its height is measured on screen, so callers may pass their own. */
export const HUB = { x: -290, y: -100, w: 580, h: 200 };

const GOLDEN = 2.399963229728653;   // radians: successive root thoughts fan out evenly around the hub
const SPREAD = 0.72;                // radians between siblings around the outward direction (about 41 degrees)
const GAP = 28;                     // empty space kept between boxes
const STEP = 80;                    // each failed ring moves the candidate this much further out

const centre = b => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
// 0, +1, -1, +2, -2 … : the first child goes straight out, the next ones to either side.
const fan = k => (k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2));

/**
 * A free top-left corner for a new box of w x h.
 *  nodes, edges: the canvas; parent: the node being answered, or null for a new thought from the hub.
 *  heightOf(n): drawn height of a node (defaults to n.h); hub: the hub box (defaults to HUB).
 */
export function radialSpot({ nodes, edges, parent = null, w = 380, h = 160, hub = HUB, heightOf = n => n.h || 120 }) {
  const box = n => ({ x: n.x, y: n.y, w: n.w || 320, h: heightOf(n) });
  const boxes = [hub, ...nodes.map(box)];
  const hits = p => boxes.some(b => p.x < b.x + b.w + GAP && p.x + w + GAP > b.x && p.y < b.y + b.h + GAP && p.y + h + GAP > b.y);

  const from = parent ? box(parent) : hub;
  const c = centre(from);
  let base, k;
  if (parent) {
    const gpId = edges.find(e => e.to === parent.id)?.from;
    const gp = gpId ? nodes.find(n => n.id === gpId) : null;
    const gc = centre(gp ? box(gp) : hub);
    base = Math.atan2(c.y - gc.y, c.x - gc.x);
    if (c.x === gc.x && c.y === gc.y) base = -Math.PI / 2;
    k = edges.filter(e => e.from === parent.id).length;
  } else {
    const roots = nodes.filter(n => !edges.some(e => e.to === n.id)).length;
    base = -Math.PI / 2 + roots * GOLDEN; k = 0;
  }
  const r0 = Math.hypot(from.w, from.h) / 2 + Math.hypot(w, h) / 2 + 60;
  for (let ring = 0; ring < 16; ring++) {
    const r = r0 + ring * STEP;
    for (let i = 0; i < 9; i++) {
      const a = base + fan(k + i) * SPREAD;
      const p = { x: Math.round(c.x + Math.cos(a) * r - w / 2), y: Math.round(c.y + Math.sin(a) * r - h / 2) };
      if (!hits(p)) return p;
    }
  }
  return { x: Math.round(c.x + Math.cos(base) * (r0 + 16 * STEP) - w / 2), y: Math.round(c.y + Math.sin(base) * (r0 + 16 * STEP) - h / 2) };
}

/** Where the straight line between two boxes' centres leaves box `a`, and where it enters box `b`. For edges. */
export function linkPoints(a, b) {
  const ca = centre(a), cb = centre(b);
  const edge = (box, from, to) => {
    const dx = to.x - from.x, dy = to.y - from.y;
    if (!dx && !dy) return { ...from };
    const t = Math.min(dx ? (box.w / 2) / Math.abs(dx) : Infinity, dy ? (box.h / 2) / Math.abs(dy) : Infinity);
    return { x: from.x + dx * t, y: from.y + dy * t };
  };
  return [edge(a, ca, cb), edge(b, cb, ca)];
}
