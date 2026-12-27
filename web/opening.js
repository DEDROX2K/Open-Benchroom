// The Boot Sequence's opening (user, 2026-12-27: "elements cross up, rectangles scale vertically, a few steps, then the
// UI"). Over whatever is opening: two lines cross it with a square riding each, a row of upright rectangles grows from
// the middle until it is covered, and they shrink away with the screen underneath. Whole frames, 80ms, nothing flashes.
// Styles in opening.css. Use it for any window or panel that opens.
import { h } from './ui.js';
import { BEAT, still } from './game.js';

const wait = () => new Promise(done => setTimeout(done, BEAT));
const running = new WeakMap();

async function play(target, frames, { hideAt, showAt }) {
  if (still() || !target.isConnected) return;
  const mine = {}; running.set(target, mine);
  target.querySelector(':scope > .bt')?.remove();
  if (getComputedStyle(target).position === 'static') target.classList.add('bt-rel');
  const over = h('div.bt', { 'aria-hidden': 'true' }, h('i.bt-v'), h('i.bt-h'), h('i.bt-a'), h('i.bt-b'), h('span.bt-cols', Array.from({ length: 8 }, () => h('i'))));
  target.append(over);
  if (showAt) target.classList.add('bt-wait');
  for (const f of frames) {
    over.dataset.f = f;
    if (f === showAt) target.classList.remove('bt-wait');
    if (f === hideAt) target.classList.add('bt-wait');
    await wait();
    if (running.get(target) !== mine) return;
  }
  over.remove();
  target.classList.remove('bt-wait', 'bt-rel');
}

/** Resolves when it is all there. */
export const bootIn = target => play(target, [1, 2, 3, 4, 5, 6, 7, 8, 9], { showAt: 7 });
/** The same, backwards and shorter. Hide the thing as soon as it resolves. */
export const bootOut = target => play(target, [8, 7, 6, 5, 4, 2], { hideAt: 6 });
