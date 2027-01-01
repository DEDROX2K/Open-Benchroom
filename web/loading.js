// The loading screen (user's pictures, 2026-12-25): light (dark comes with dark mode), a traffic cone, eight dots that fill, a mark
// that flickers beside LOADING and a
// band of stripes. It wears the name of whatever is loading. The app is quick, so it shows only when there is a real wait
// (or, going from Blindspot back to Benchroom, briefly over the switch).
import { h, icon } from './ui.js';
import { play as sound } from './sound.js';
import { game, late, show, away, still, BEAT } from './game.js';
import { LOOPS } from './bleeps.js';
import { loaderHead } from './logo-anim.js';

const PIXELS = '1101111010101101010100101010110111011110'; // the little pattern beside the bar, 8 across
const DOTS = 8, NOISE = '!^*{}%"#&/<>?';
const WORDS = '// Loading // Loading // Loading';
const CONE = 'M55 9Q57 0 66 0H74Q83 0 85 9L106 129Q109 140 121 140H132Q136 140 136 144T132 148H4Q0 148 0 144T4 140H18Q30 140 33 129Z';
export const cone = `<svg viewBox="0 0 136 148" width="136" height="148"><defs><clipPath id="ld-cone"><path d="${CONE}"/></clipPath></defs>
<path d="${CONE}" fill="#FF3B00"/><g clip-path="url(#ld-cone)" class="ld-band" stroke-width="8">${[31, 58, 85, 112].map(y => `<path d="M20 ${y + 17.5}L120 ${y - 17.5}"/>`).join('')}</g></svg>`;
const noise = n => Array.from({ length: n }, () => NOISE[Math.floor(Math.random() * NOISE.length)]).join('');

const sleep = ms => new Promise(done => setTimeout(done, ms));
let up = false; // one at a time

/**
 * The small one, for moving between files (user, 2026-12-28, their picture): the head, the cone, three dots, "Loading"
 * and a bar, in the middle of the page. The bar across the top stays where it is. There is only ever one: it goes when
 * everyone who asked for it has let it go.
 */
let lite = null;
function cover(root) {
  if (!lite) {
    const el = h('div.ld-lite', { role: 'status', 'aria-label': 'Loading' },
      h('div.ld-lite-art', { 'aria-hidden': 'true' }, h('span', { html: loaderHead(92) }), h('span', { html: cone.replaceAll('ld-cone', 'ld-lite-cone') }), h('b', h('i'), h('i'), h('i'))),
      h('p', 'Loading'), h('i.ld-lite-bar'));
    root.append(el);
    sound('progress');
    lite = { el, since: performance.now(), holds: 0 };
  }
  const mine = lite;
  mine.holds++;
  return async (least = 480) => {
    await sleep(Math.max(0, least - (performance.now() - mine.since)));
    if (--mine.holds) return;
    if (lite === mine) lite = null;
    mine.el.classList.add('out');
    sleep(240).then(() => mine.el.remove());
  };
}

/** Covers `root` while `work` runs. */
export async function passing(root, work, { least = 480 } = {}) {
  const done = cover(root);
  try { return await work(); }
  finally { await done(least); }
}

// Making a file (user, 2026-12-29: the loading screen hits at the press, not once Drive has answered). The screen goes up
// at once and stays until the router says the new file has arrived.
let coming = null;
export function opening(root) {
  arrivedAt();
  const done = coming = cover(root);
  return () => { if (coming === done) arrivedAt(); }; // it could not be made: take the screen down
}
export function arrivedAt() { const done = coming; coming = null; done?.(); }

/**
 * Wait for `work` (a promise, or a function to run once the screen is covered) behind the loading screen, under `name`.
 * It only appears if the work takes longer than `after` ms (0: at once), and stays at least `least` ms once it has.
 * `back` gives it a way out. Resolves when the work is done and the screen has rolled away.
 */
export async function waiting(name, work, { after = 400, least = 900, back = null, unless = null } = {}) {
  let settled = false, running = null;
  const run = () => (running = Promise.resolve(typeof work === 'function' ? work() : work).finally(() => { settled = true; }));
  if (after) {
    run();
    await Promise.race([running.catch(() => {}), sleep(after)]);
  }
  if (up || (after && settled) || unless?.()) return running || run();
  up = true;
  const hush = LOOPS.waiting(); // slow ticks for as long as the screen is up

  const g = game(), { alive, every } = g;
  const cover = document.querySelector('.ld-first'); // already on screen from the page itself: carry on from it
  const home = late(back ? h('button.ld-home', { type: 'button', 'aria-label': 'Back', html: icon('chevron-left', 16), on: { click: () => { leave(); back(); } } }) : h('i.ld-home'));
  const title = late(h('p.ld-title', h('span.ld-face', { 'aria-hidden': 'true', html: icon('benchroom-face', 28) }), 'Loading'));
  const bar = late(h('p.ld-bar', WORDS));
  const pixels = h('div.ld-pixels', { 'aria-hidden': 'true' }, Array.from({ length: 40 }, (_, i) => h('i' + (PIXELS[i] === '1' ? '' : '.no'), { style: `animation-delay:${(i * 7 % 13) * 230}ms` })));
  const corner = late(h('p.ld-note.ld-corner', WORDS));
  const picture = h('div.ld-cone', { html: cone });
  if (!cover) late(picture);
  const dots = Array.from({ length: DOTS }, () => h('i'));
  const meter = late(h('div.ld-dots', { role: 'progressbar', 'aria-label': `Loading ${name}`, 'aria-valuemin': 0, 'aria-valuemax': DOTS, 'aria-valuenow': 0 }, dots));
  const word = late(h('p.ld-word', { 'aria-hidden': 'true' }, '*LOADING'));
  const breath = late(h('p.ld-note.ld-breath', 'Take a deep breath'));
  const again = late(h('p.ld-note.ld-code', '-022-567'));
  const stripes = late(h('div.ld-stripes', { 'aria-hidden': 'true' }));
  const el = h('div.ld', h('div.ld-drag'), corner, h('header.ld-top', home, title, bar, pixels),
    h('div.ld-mid', picture, meter), word, breath, again, stripes);
  if (cover) for (const part of [el, el.querySelector('.ld-mid')]) part.style.animation = 'none';
  document.body.append(el);
  cover?.remove();
  document.documentElement.classList.remove('ld-boot');

  let gone = null;
  function leave() {
    return (gone ||= (async () => {
      await away([['roll', el]]);
      g.destroy(); el.remove(); up = false; hush();
    })());
  }

  sound('progress');
  if (!still()) every(240, () => { word.textContent = `${noise(1)}LOADING`; });
  (async () => {
    for (const parts of [[home, title, bar, corner], [picture, meter, word], [breath, again, stripes]]) { await sleep(BEAT); if (!alive()) return; parts.forEach(show); }
  })();

  // the dots climb while the work goes on, and the last one waits for it
  let filled = 0;
  const fill = n => { for (; filled < n; filled++) dots[filled].classList.add('on'); meter.setAttribute('aria-valuenow', filled); };
  const since = performance.now();
  if (!after) { await sleep(BEAT * 3); run(); } // cover first, then do the work behind
  while (!gone && !(settled && performance.now() - since >= least)) { await sleep(BEAT); fill(Math.min(DOTS - 1, filled + 2)); }
  if (!gone) { fill(DOTS); await sleep(BEAT * 2); }
  await leave();
  return running;
}
