// The sums behind the pixel ripple (ripple.js): when it plays, and which squares are lit in each frame.
// No page needed, so it can be tested.

export const FRAMES = 9; // whole frames, one a beat: 720ms

const hashOf = url => { const i = String(url).indexOf('#'); return i < 0 ? '' : String(url).slice(i); };
const home = hash => /^#?\/?$/.test(hash);
const board = hash => /^#\/canvas\/[^/]/.test(hash);

/** 'in' going from Home into a board, 'out' coming back, null for every other move. */
export function rippleWay(from, to) {
  const a = hashOf(from), b = hashOf(to);
  return home(a) && board(b) ? 'in' : board(a) && home(b) ? 'out' : null;
}

// which squares of a 4 by 4 patch drop out first as the wave thins: the old machine's dither mask
const MASK = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/**
 * The lit squares of one frame: [x, y, side, level], level 2 the crest, 1 the body, 0 the tail. The wave is a ring round
 * the middle of the top edge. 'in' it travels down and out; 'out' is the same backwards, closing back into the top.
 */
export function squares(way, frame, width, height, cell) {
  const cx = width / 2, far = Math.hypot(cx, height), band = Math.max(cell * 8, far * 0.3);
  const step = way === 'in' ? frame + 1 : FRAMES - frame;
  const front = (far + band) * step / (FRAMES + 1);
  const out = [], half = Math.ceil(cx / cell); // columns are counted from the middle, so the two sides match
  for (let row = 0; row * cell < height; row++) {
    for (let col = -half; col < half; col++) {
      const x = cx + col * cell, y = row * cell;
      const d = Math.hypot(x + cell / 2 - cx, y + cell / 2);
      const behind = way === 'in' ? front - d : d - (front - band); // 0 at the leading edge
      if (behind < 0 || behind > band) continue;
      const strength = 1 - behind / band;
      if (strength < (MASK[(row & 3) * 4 + (col & 3)] + 0.5) / 16 * 0.75) continue;
      const level = strength > 0.66 ? 2 : strength > 0.33 ? 1 : 0;
      const side = level === 2 ? cell - 2 : level === 1 ? Math.round(cell * 0.5) : Math.round(cell * 0.25);
      const inset = Math.floor((cell - side) / 2);
      out.push([Math.round(x) + inset, y + inset, side, level]);
    }
  }
  return out;
}
