// The link line (the user's component, 2026-12-29, from Throughline's wires): a right-angled line from one thing to
// another, a square at each end and a small block walking it from a to b in whole frames. Styles in link-line.css.
import { still } from './game.js';

const FRAME = 160, NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs) => { const el = document.createElementNS(NS, tag); for (const k in attrs) el.setAttribute(k, attrs[k]); return el; };

/** points: [[x, y], …] in the box of whatever it is added to (which must be positioned). Remove it to unlink. */
export function linkLine(points, colour) {
  const d = points.map(([x, y], i) => `${i ? 'L' : 'M'}${Math.round(x)} ${Math.round(y)}`).join(' ');
  const el = svg('svg', { class: 'link-line', 'aria-hidden': 'true', width: 1, height: 1 });
  el.style.setProperty('--ll', colour);
  const line = svg('path', { d, pathLength: 1, class: 'll-line' });
  const ends = [points[0], points.at(-1)].map(([x, y]) => svg('rect', { x: Math.round(x) - 4, y: Math.round(y) - 4, width: 8, height: 8 }));
  el.append(line, ...ends);
  if (!still()) {
    const block = svg('path', { d, class: 'll-block' });
    el.append(block);
    requestAnimationFrame(() => { // its length is only known once it is on the page
      if (!block.isConnected) return;
      const long = Math.ceil(block.getTotalLength()), steps = Math.max(4, Math.round(long / 24));
      block.style.strokeDasharray = `10 ${long + 10}`;
      block.animate([{ strokeDashoffset: 10 }, { strokeDashoffset: -long }], { duration: steps * FRAME, easing: `steps(${steps}, end)`, iterations: Infinity });
    });
  }
  return el;
}
