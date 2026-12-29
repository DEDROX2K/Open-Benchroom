// How a window or panel arrives (the Boot Sequence): it expands into place from its middle in its own colour, and leaves
// the same way, in whole 80ms frames. Nothing is drawn over it: the rows of upright rectangles and the crossing lines
// with squares were both removed (user, 2026-12-28: they flash in people's eyes) and are not to come back.
import { BEAT, OPEN, SHUT, still } from './game.js';

const running = new WeakMap();

function play(target, frames, fill) {
  running.get(target)?.cancel();
  if (still() || !target.isConnected) return Promise.resolve();
  const a = target.animate(frames, { duration: BEAT * 3, fill });
  running.set(target, a);
  return a.finished.then(() => { if (fill === 'forwards') setTimeout(() => a.cancel()); }, () => {}); // cancelled: a newer one took over
}

/** Resolves when it is all there. */
export const bootIn = target => play(target, OPEN, 'backwards');
/** The same, backwards. Hide the thing as soon as it resolves. */
export const bootOut = target => play(target, SHUT, 'forwards');
