// The way in (user's frames, 2026-12-28): a blue picture, all there at once and held for three seconds; it draws back to
// a tile at the top, in one quick move, while the figure comes up from below under "Welcome to Benchroom". Then the sheet
// goes and that same figure draws back into its place on the page. Whole frames, never a glide. Styles in intro.css.
import { h } from './kit/ui.js';
import { late, show, still, BEAT } from './kit/game.js';
import { play } from './kit/sound.js';
import { arrive, leave, words, type } from './motion.js';

// the picture, on the frame's own 2000 by 1036
const W = 2000, H = 1036;
const LIME = '#AAFF62';
const square = (x, y) => `<rect x="${x}" y="${y}" width="39" height="39"/>`;
const dot = (x, y) => `<circle cx="${x}" cy="${y}" r="8.5"/>`;
const stripe = points => `<polygon fill="${LIME}" points="${points}"/>`;
const ART = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
  <g fill="${LIME}">${[[43, 43], [122, 43], [82, 82], [43, 122], [122, 122]].map(p => square(...p)).join('')}</g>
  <path fill="#000" fill-rule="evenodd" d="M324 901V437C324 270 430 142 645 142C940 142 1035.5 300 1035.5 537V567H920.5V756H645V901ZM800.5 252.5a145 145 0 1 0 .1 0Z"/>
  <g fill="#000"><path d="M1011 183C1010 160 1025 146 1044 146C1064 146 1078 159 1078 177C1078 200 1056 203 1055 215V224H1040V214C1040 195 1062 193 1062 176C1062 166 1055 159 1044 159C1033 159 1026 168 1026 183Z"/><rect x="1039" y="234" width="19" height="18"/></g>
  <path fill="#FF3700" d="M1071 879a21 21 0 0 1 21-21H1153C1190 858 1220 835 1228 800L1333 188Q1342 146 1383 146H1434Q1475 146 1484 188L1587 800C1595 835 1620 858 1655 858H1705a21 21 0 0 1 0 42H1092a21 21 0 0 1-21-21Z"/>
  ${stripe('1238,758 1560,641 1567,684 1230,806')}${stripe('1263,610 1538,511 1545,553 1255,659')}${stripe('1288,463 1516,381 1523,423 1279,511')}${stripe('1312,316 1494,250 1501,293 1304,364')}
  <g fill="${LIME}">${[[1738, 84], [1789, 84], [1755, 101], [1772, 101], [1738, 118], [1790, 118]].map(p => dot(...p)).join('')}</g>
  ${[1566, 1628, 1690].map(x => `<circle cx="${x}" cy="1002" r="22" fill="none" stroke="${LIME}" stroke-width="9"/>`).join('')}
  ${[1752, 1814].map(x => `<circle cx="${x}" cy="1002" r="27" fill="${LIME}"/>`).join('')}
</svg>`;

const HOLD = 3000;      // the blue picture, still
const WELCOME = 1500;   // the welcome, read
const SHRINK = 400;     // the picture to its tile (intro.css says the same)

/**
 * Plays the whole way in over the page. `land()` puts the page under it and returns the figure's picture on that page,
 * which the figure here draws back into. Resolves when the page is the only thing left.
 */
export function intro(land) {
  if (still()) return Promise.resolve();
  const greens = [0, 1, 2, 3].map(i => late(h(`i.in-green.c${i}`, { 'aria-hidden': 'true' })));
  const card = h('div.in-card', { html: ART });
  const hello = h('span', 'Welcome to Benchroom');
  const label = late(h('p.in-label', hello, [0, 1, 2, 3].map(i => h(`i.c${i}`, { 'aria-hidden': 'true' }))));
  const hellos = words(hello);
  const figure = late(h('img.in-figure', { src: 'img/figure.png', alt: '', width: 1158, height: 1158 }));
  const panel = late(h('div.in-panel', label, figure));
  const skip = h('button.in-skip', { type: 'button' }, 'Skip');
  const el = h('div.in', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Welcome to Benchroom' }, panel, greens, card, skip);

  // the whole window, then a tile above the sheet
  let small = false;
  function place() {
    const w = innerWidth, ht = document.documentElement.clientHeight;
    const width = small ? Math.round(Math.max(96, Math.min(w * .087, 174))) : w;
    const height = small ? Math.round(width * H / W) : ht;
    Object.assign(card.style, { width: `${width}px`, height: `${height}px`, left: `${Math.round((w - width) / 2)}px`, top: `${small ? Math.max(0, Math.round(ht * .086) - height) : 0}px` });
  }

  const root = document.documentElement, behind = [...document.body.children].filter(n => !n.matches('script'));
  document.body.append(el);
  behind.forEach(n => { n.inert = true; });
  root.style.overflow = 'hidden';
  root.classList.remove('intro-boot');
  place();
  addEventListener('resize', place);

  return new Promise(done => {
    let over = false;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    function finish() {
      if (over) return;
      over = true;
      removeEventListener('resize', place);
      removeEventListener('keydown', esc);
      el.remove();
      behind.forEach(n => { n.inert = false; });
      root.style.overflow = '';
      done();
    }
    const esc = e => { if (e.key === 'Escape') finish(); };
    addEventListener('keydown', esc);
    skip.addEventListener('click', finish);
    skip.focus({ preventScroll: true });

    (async () => {
      await wait(HOLD); if (over) return;
      // back to a tile in one move; the figure comes up under it at the same time
      el.classList.add('sheet');
      show(panel);
      greens.forEach(show);
      card.classList.add('moving'); small = true; place(); play('expand');
      show(figure);
      figure.animate([{ transform: 'translate(-50%, 100%)' }, { transform: 'translate(-50%, 0)' }], { duration: SHRINK + BEAT, easing: 'steps(6, end)' });
      await wait(SHRINK / 2); if (over) return;
      arrive(label); await type(hellos);
      await wait(WELCOME); if (over) return;

      // the sheet goes; the figure stays, over the page, and draws back into its place there
      const from = figure.getBoundingClientRect();
      Object.assign(figure.style, { position: 'fixed', left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, transform: 'none' });
      el.append(figure);
      leave(label); greens.forEach(g => leave(g, 'grow')); leave(card);
      behind.forEach(n => { n.inert = false; });
      root.style.overflow = '';
      const target = land();
      await wait(BEAT); if (over) return;
      leave(panel); el.classList.add('clear'); skip.remove();
      const to = target.getBoundingClientRect(), at = r => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px` });
      play('expand');
      await figure.animate([at(from), at(to)], { duration: BEAT * 6, easing: 'steps(6, end)', fill: 'forwards' }).finished;
      finish();
    })();
  });
}
