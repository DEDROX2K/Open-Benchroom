// The head of every screen on the way in: the title on its white bar, little squares building up on each side of it.
import { h } from '../ui.js';
import { late, show, still } from '../game.js';

const WING = ['010011010101', '101101011101', '010011110100'];

/** `title` is a node (usually g.say). Returns { el, box, open() }: show(box) first, then open() builds the wings. */
export function wingHead(g, title) {
  const wing = cls => h(`div.ob-wing.${cls}`, { 'aria-hidden': 'true' }, [...WING[0]].map((_, x) => h('div', WING.map(row => late(h(row[x] === '1' ? 'i' : 'i.no'))))));
  const left = wing('left'), right = wing('right'), box = late(h('div.ob-title', title));
  const el = h('div.ob-head', left, box, right);
  async function open() {
    const cols = [...left.children].reverse().map((c, i) => [c, right.children[i]]);
    for (const [a, b] of cols) { if (!g.alive()) return; [...a.children, ...b.children].forEach(show); await g.beat(); }
    if (still()) return;
    const cells = [...el.querySelectorAll('.ob-wing i:not(.no)')];
    let dark = [];
    g.every(700, () => { dark.forEach(c => c.classList.remove('gm-off')); dark = [0, 1, 2].map(() => cells[Math.floor(Math.random() * cells.length)]); dark.forEach(c => c.classList.add('gm-off')); });
  }
  return { el, box, open };
}
