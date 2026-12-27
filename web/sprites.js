// Little pixel pieces let loose (user, 2026-12-27): tap the pattern square and a handful like it pop up at the corners,
// hop to somewhere, and go. Styles in opening.css. They never take a press.
import { h } from './ui.js';
import { still } from './game.js';
import { play } from './sound.js';

const HOP = 120;
// each is a 3x3 picture, a colour, and whether it is an outlined square or a solid one
const KINDS = [
  ['101010001', '#14D3A8', 'line'], ['010111010', '#55CDDA', 'line'], ['101000101', '#FFAC2F', 'line'],
  ['111101111', '#D98BC9', 'solid'], ['100010001', '#57DB87', 'solid'], ['010101010', '#14D3A8', 'bare'],
];
const between = (a, b) => a + Math.random() * (b - a);

export function burst(many = 10) {
  if (still()) return;
  play('expand');
  const w = innerWidth, t = innerHeight;
  for (let n = 0; n < many; n++) {
    const [bits, colour, kind] = KINDS[n % KINDS.length];
    const el = h(`span.sp.${kind}`, { 'aria-hidden': 'true', style: `--c:${colour}` }, [...bits].map(on => h('i' + (on === '1' ? '.on' : ''))));
    // from a corner, a little way in, to somewhere across the screen
    const right = Math.random() < .5, low = Math.random() < .5;
    const from = [right ? w - between(24, 96) : between(8, 80), low ? t - between(24, 96) : between(8, 80)];
    const to = [between(w * .15, w * .85), between(t * .15, t * .85)];
    const hops = 5 + Math.floor(between(0, 4));
    let step = 0;
    const move = () => {
      const k = Math.min(1, step / hops);
      // across first, then up or down, the way a cursor walked in an old system
      const x = from[0] + (to[0] - from[0]) * Math.min(1, k * 1.6), y = from[1] + (to[1] - from[1]) * Math.max(0, k * 1.6 - .6);
      el.style.translate = `${Math.round(x / 8) * 8}px ${Math.round(y / 8) * 8}px`;
      el.dataset.f = step === 0 || step === hops + 2 ? 'small' : step === hops + 1 ? 'blink' : '';
      if (step++ > hops + 2) { el.remove(); return; }
      setTimeout(move, HOP);
    };
    setTimeout(() => { document.body.append(el); move(); }, n * 80);
  }
}
