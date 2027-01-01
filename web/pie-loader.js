// The loading pie (user's drawing, 2027-01-01): a line turns clockwise through the middle and lays orange down behind
// its upper end, from six o'clock round to the full circle, then turns on and takes it up again. Whole frames, no
// tweening. `pieLoader(size)` returns the element; it runs while it is on the page. The line is the text's colour.
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches; // asked here, so the frames can be tested without a page

const FRAME = 160, STEP = 30, PER_TURN = 360 / STEP;
const R = 50, REACH = 64; // the circle, and how far the line runs past the middle each way
const at = (deg, r) => [Math.sin(deg * Math.PI / 180) * r, -Math.cos(deg * Math.PI / 180) * r].map(n => +n.toFixed(2)); // clock degrees
const wedge = (from, sweep) => {
  if (sweep <= 0) return '';
  if (sweep >= 360) return `M${-R} 0A${R} ${R} 0 1 1 ${R} 0A${R} ${R} 0 1 1 ${-R} 0Z`;
  return `M0 0L${at(from, R)}A${R} ${R} 0 ${sweep > 180 ? 1 : 0} 1 ${at(from + sweep, R)}Z`;
};

/** Frame `i` of the two turns: the orange, and the line. */
export function pieFrame(i) {
  const n = i % (PER_TURN * 2), turned = (n % PER_TURN) * STEP, head = 180 + turned;
  return {
    fill: n < PER_TURN ? wedge(180, turned) : wedge(head, 360 - turned),
    line: `M${at(head, REACH)}L${at(head + 180, REACH)}`,
  };
}

export function pieLoader(size = 64, label = 'Loading') {
  const box = document.createElement('span');
  box.className = 'pie-loader';
  box.setAttribute('role', 'img'); box.setAttribute('aria-label', label);
  box.style.cssText = `display:inline-block;width:${size}px;height:${size}px;line-height:0`;
  box.innerHTML = `<svg viewBox="-68 -68 136 136" width="${size}" height="${size}" aria-hidden="true"><path fill="#EA6100"/><path fill="none" stroke="currentColor" stroke-width="${size < 40 ? 8 : 5}" stroke-linecap="round"/></svg>`;
  const [fill, line] = box.querySelectorAll('path');
  const paint = i => { const f = pieFrame(i); fill.setAttribute('d', f.fill); line.setAttribute('d', f.line); };
  // standing still, it shows a third filled
  let i = still() ? 4 : 0, seen = false;
  paint(i);
  if (!still()) {
    const tick = setInterval(() => {
      if (!box.isConnected) { if (seen) clearInterval(tick); return; }
      seen = true; paint(++i);
    }, FRAME);
  }
  return box;
}
