// The node component: a wire between two boxes, as Throughline draws it (rule, user 2026-12-30: anywhere two things are
// joined, it is this). A 4px line routed by wireRoutes() (notes-model.js, which quick notes' wires take too: corners cut
// at 45 degrees, upright runs in lanes of their own), a 12px square at each end just outside its box, and a block that
// walks the wire a whole step at a time. The screen says which boxes are joined; this only draws.
import { wireRoutes } from './notes-model.js';
import { still } from './game.js';

const NS = 'http://www.w3.org/2000/svg', FRAME = 160;
const svg = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const hashOf = s => [...String(s)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * createWires() -> { el, draw(joined, gap), destroy() }. `el` is an SVG to lay over the whole of what holds the boxes.
 * joined: [{ id, a, b, colour, lit?, gutter? }], a and b as { x, y, w, h } in that space; `gutter` is where the upright
 * run goes, when the space between the boxes isn't right beside `a`. Cheap to call every frame: it redraws on change.
 */
export function createWires({ thin = false } = {}) {
  const el = svg('svg', { class: thin ? 'wires thin' : 'wires', 'aria-hidden': 'true' }), end = thin ? 10 : 12;
  let drawn = '';
  function draw(joined, gap) {
    const now = JSON.stringify([joined, gap]);
    if (now === drawn) return;
    drawn = now; el.replaceChildren();
    wireRoutes(joined, gap).forEach((points, i) => {
      const { id, colour, lit } = joined[i], d = `M${points.map(p => p.join(',')).join('L')}`;
      const wire = svg('g', { 'data-id': id, ...(lit ? { class: 'lit' } : {}) });
      wire.style.setProperty('--wire', colour);
      wire.append(svg('path', { d }));
      for (const [[x, y], [nx]] of [[points[0], points[1]], [points.at(-1), points.at(-2)]]) wire.append(svg('rect', { x: nx >= x ? x - 2 : x - end + 2, y: y - end / 2, width: end, height: end })); // 2px into its box, so no gap shows
      el.append(wire);
      if (still()) return;
      const pulse = svg('path', { d, class: 'pulse' });
      wire.append(pulse);
      const long = Math.ceil(points.slice(1).reduce((n, [x, y], p) => n + Math.hypot(x - points[p][0], y - points[p][1]), 0));
      const steps = Math.max(6, Math.round(long / 32));
      pulse.style.strokeDasharray = `16 ${long + 16}`;
      // timed from the clock, so a redraw carries on from where the block was
      pulse.animate([{ strokeDashoffset: 16 }, { strokeDashoffset: -long }], { duration: steps * FRAME, easing: `steps(${steps}, end)`, iterations: Infinity, delay: -((Math.floor(performance.now() / FRAME) + hashOf(id)) % steps) * FRAME });
    });
  }
  return { el, draw, destroy: () => el.remove() };
}
