// Zoom rectangles (motion bench F5, user 2026-12-30): three outlines chase each other from a big box onto the thing
// that was just made, in hard frames 30ms apart, and it is there when they land.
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
    if (++i < 8) return void setTimeout(step, 30);
    lines.forEach(e => e.remove()); node.style.visibility = '';
  })();
}
