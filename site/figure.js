// The figure from the app's Blindspot home, at the top of the website too: the title wired into its head, coming through
// a cover of squares, waking and blinking. Press it and it looks at you. The drawing and its numbers are the app's
// (web/compass/body-map.js); site/img/figure.png is a copy of web/compass/figure.png.
import { h } from './kit/ui.js';
import { late, show, still, BEAT } from './kit/game.js';
import { BLEEPS } from './kit/bleeps.js';
import { heard } from './appear.js';

// each figure masks with its own name: with a shared one, a hidden figure's mask is the one found, and the lids spill out
let eyes = 0;
const eye = () => { const id = `site-socket-${++eyes}`; return `<svg class="cmb-eye" viewBox="0 0 1158 1158" aria-hidden="true"><clipPath id="${id}"><circle cx="626.5" cy="81" r="29"/></clipPath><g clip-path="url(#${id})"><g transform="rotate(-4 626.5 81)"><rect class="cmb-lid top" x="580" y="1" width="94" height="80"/><rect class="cmb-lid low" x="580" y="81" width="94" height="80"/></g></g></svg>`; };
const STEM = `<svg class="fig-stem" viewBox="785 237 431 595" aria-hidden="true"><path d="M1011 275V414" fill="none" stroke="currentColor" stroke-width="3"/>${[282, 343, 354, 387].map(v => `<rect x="1005.5" y="${v}" width="11" height="6" fill="var(--fig-ground)" stroke="currentColor" stroke-width="2.5"/>`).join('')}</svg>`;
const SIDE = 18; // squares across the cover

/** `bare`: the drawing alone, without the title wired into its head. */
export function figure({ bare = false } = {}) {
  const body = h('div.cmb-figure', { role: 'button', tabindex: 0, 'aria-label': 'Look at me' },
    h('img', { src: 'img/figure.png', alt: '', width: 1158, height: 1158 }), h('span', { html: eye() }));
  const el = late(bare ? h('div.si-fig.bare', body) : h('div.si-fig', h('span', { html: STEM }), h('h2.fig-title', 'Open Your Brain'), body));
  const look = () => {
    if (!el.classList.contains('awake')) return;
    el.classList.remove('seen'); body.getBoundingClientRect(); el.classList.add('seen'); // from the start every time
    BLEEPS.eye();
  };
  body.addEventListener('click', look);
  body.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); look(); } });
  /** `covered` false: it is already there (the way in brought it), so it only wakes. */
  async function arrive(covered = true) {
    show(el);
    if (still() || !covered) return el.classList.add('awake');
    const cover = h('div.cmb-pixels', { 'aria-hidden': 'true' });
    let last = 0;
    for (let row = 0; row < SIDE; row++) for (let col = 0; col < SIDE; col++) {
      const ring = Math.floor(Math.hypot(col - (SIDE - 1) / 2, row - (SIDE - 1) / 2));
      const cell = h('i', { style: `left:${(col / SIDE) * 100}%;top:${(row / SIDE) * 100}%` });
      cover.append(cell);
      last = Math.max(last, ring);
      cell.animate([{ transform: 'scale(1)' }, { transform: 'scale(0)' }], { duration: BEAT * 3, delay: BEAT * ring, easing: 'steps(3, end)', fill: 'both' });
    }
    body.append(cover);
    setTimeout(() => { cover.remove(); el.classList.add('awake'); if (heard()) BLEEPS.eye(); }, BEAT * (last + 4));
  }
  return { el, arrive };
}
