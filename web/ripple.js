// The pixel ripple between Home and a board (user, 2026-12-30: like two phones coming close, but in square pixels).
// A ring of squares flows from the middle of the top edge in whole 80ms frames. It is drawn over the screen that has
// just arrived and takes no presses, so nothing underneath waits for it.
import { BEAT, still } from './game.js';
import { play } from './sound.js';
import { FRAMES, squares } from './ripple-model.js';

export { rippleWay } from './ripple-model.js';

// the tail, the body, the crest: see-through, so the page keeps its own colour and nothing flashes. The same in light
// and dark, as colours stay themselves there.
const INK = ['rgba(143, 187, 255, .26)', 'rgba(143, 187, 255, .36)', 'rgba(217, 139, 201, .42)'];

let now = null; // one at a time
const stop = () => { if (!now) return; clearTimeout(now.timer); now.el.remove(); now = null; };

export function ripple(way) {
  stop();
  play('swipe');
  if (still()) return;
  const el = document.createElement('canvas');
  el.className = 'px-ripple';
  el.setAttribute('aria-hidden', 'true');
  document.body.append(el);
  const { width, height } = el.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  const pen = el.getContext('2d');
  if (!pen || !width || !height) return el.remove();
  el.width = Math.round(width * dpr); el.height = Math.round(height * dpr);
  pen.scale(dpr, dpr);
  const cell = width <= 700 ? 12 : 16;
  const mine = now = { el, timer: 0 };
  const draw = frame => {
    if (frame === FRAMES) return stop();
    pen.clearRect(0, 0, width, height);
    for (const [x, y, side, level] of squares(way, frame, width, height, cell)) {
      pen.fillStyle = INK[level];
      pen.fillRect(x, y, side, side);
    }
    mine.timer = setTimeout(draw, BEAT, frame + 1);
  };
  draw(0);
}
