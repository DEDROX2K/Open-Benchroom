// Zoom rectangles (motion bench F5, user 2026-12-30): three outlines chase each other from a big box onto the thing
// that was just made, in hard frames 30ms apart. The thing grows into its place while they are still flying, never
// after them (user, 2027-01-01).
import { still } from './game.js';

export function zoomRects(from, node) {
  if (!node || still()) return;
  const to = node.getBoundingClientRect();
  const lines = [0, 1, 2].map(() => { const e = document.createElement('i'); e.className = 'zoom-rect'; e.setAttribute('aria-hidden', 'true'); document.body.append(e); return e; });
  node.style.visibility = 'hidden';
  let i = 0;
  (function step() {
    lines.forEach((e, k) => {
      const p = (i - k) / 5, mix = (a, b) => a + (b - a) * p;
      e.style.visibility = p < 0 || p > 1 ? 'hidden' : 'visible';
      Object.assign(e.style, { left: `${mix(from.left, to.left)}px`, top: `${mix(from.top, to.top)}px`, width: `${mix(from.width, to.width)}px`, height: `${mix(from.height, to.height)}px` });
    });
    const q = Math.min(i / 5, 1); // how far the leading rectangle has got
    node.style.visibility = q < .4 ? 'hidden' : '';
    node.style.clipPath = q < 1 ? `inset(${(1 - q) * 50}% ${(1 - q) * 30}% round 4px)` : '';
    if (++i < 8) return void setTimeout(step, 30);
    lines.forEach(e => e.remove());
  })();
}
