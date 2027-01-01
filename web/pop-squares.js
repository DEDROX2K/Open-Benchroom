// A star taken or given back (motion bench S4, user 2027-01-01): eight little squares pop off it in hard frames, and
// fall back in when it is taken off. Drawn over the app, so nothing moves and a redraw underneath can't cut it short.
import { BEAT, still } from './game.js';
import { play } from './sound.js';

const FAR = [20, 30, 38, 42, 0]; // how far out each frame is; 0 is gone

export function popSquares(el, on) {
  play(on ? 'like' : 'drop');
  if (still()) return;
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2 - 3, y = r.top + r.height / 2 - 3;
  const bits = Array.from({ length: 8 }, () => {
    const e = document.createElement('i');
    e.setAttribute('aria-hidden', 'true');
    e.style.cssText = 'position:fixed;z-index:9000;width:6px;height:6px;background:#FFAC2F;pointer-events:none';
    document.body.append(e);
    return e;
  });
  let i = 0;
  (function step() {
    const far = FAR[on ? i : 4 - i];
    bits.forEach((e, k) => {
      const a = k * Math.PI / 4;
      e.style.visibility = i === 4 || !far ? 'hidden' : 'visible';
      e.style.left = `${x + Math.cos(a) * far}px`; e.style.top = `${y + Math.sin(a) * far}px`;
    });
    if (++i < 5) setTimeout(step, BEAT); else bits.forEach(e => e.remove());
  })();
}
