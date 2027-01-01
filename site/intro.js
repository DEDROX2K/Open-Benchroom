// The way in (user's four frames, 2027-01-01): a blue picture of the head and a traffic cone fills the screen, shrinks
// into the middle with a black square in each corner, goes up into a grey band while lime blocks slide in round
// "Welcome to Benchroom", and leaves what Benchroom is with Enter under it. Enter goes to the site behind the same
// welcome cut the app uses between its two sides. A press before the last screen skips to it. Whole frames, never a
// glide. Styles in intro.css.
import { h } from './kit/ui.js';
import { late, still, BEAT } from './kit/game.js';
import { arrive as sing } from './kit/sound.js';
import { BLEEPS } from './kit/bleeps.js';
import { ARROW } from './kit/target.js';
import { welcomeCut, welcomeStage } from './kit/welcome-cut.js';
import { arrive } from './motion.js';

const WHAT = 'Benchroom is a thinking bench with two sides: one for getting things done, and one, called Blindspot, for working out what is worth doing. Link them to your Local AI model and it’s free';

// the picture, on the frame's own numbers: 912 across, 471 down
const RATIO = 912 / 471;
const HEAD = 'M0 22.3455V58H25.9638V45.5H48.2052V32.6751H58.0006C58.0006 19.2745 59.5486 0 28.0012 0C7.15572 0 0 11.4574 0 22.3455ZM37.6 9.7C31.19 9.7 26 14.89 26 21.3C26 27.71 31.19 32.9 37.6 32.9C44.01 32.9 49.2 27.71 49.2 21.3C49.2 14.89 44.01 9.7 37.6 9.7Z';
const CONE = 'M55 9Q57 0 66 0H74Q83 0 85 9L106 129Q109 140 121 140H132Q136 140 136 144T132 148H4Q0 148 0 144T4 140H18Q30 140 33 129Z';
const ART = `<svg viewBox="0 0 912 471" aria-hidden="true">
<g class="ia-deco" fill="#AEF25F">${[[0, 0], [36, 0], [18, 18], [0, 36], [36, 36]].map(([x, y]) => `<rect x="${20 + x}" y="${20 + y}" width="18" height="18"/>`).join('')}
${[[793, 38], [816, 38], [800, 46], [809, 46], [793, 53], [816, 53]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4"/>`).join('')}
${[714, 742, 770].map(x => `<circle cx="${x}" cy="457" r="9.5" fill="none" stroke="#AEF25F" stroke-width="4"/>`).join('')}<circle cx="799" cy="457" r="11.5"/><circle cx="827" cy="457" r="11.5"/></g>
<g class="ia-head"><path transform="translate(148 65) scale(5.58 5.97)" fill-rule="evenodd" d="${HEAD}"/><text x="460" y="114" font-size="66" font-weight="500">?</text></g>
<g transform="translate(488 66) scale(2.2 2.33)"><clipPath id="ia-cone"><path d="${CONE}"/></clipPath><path d="${CONE}" fill="#FF3A00"/>
<path clip-path="url(#ia-cone)" stroke="#AAFF62" stroke-width="8.5" d="${[31, 57, 83, 109].map(y => `M20 ${y + 18}L120 ${y - 18}`).join('')}"/></g></svg>`;
const STAR = '<svg viewBox="-12 -12 24 24" width="28" height="28" aria-hidden="true"><path fill="#FF3A00" d="M0-12L3-5L9.4-7.5L6.8-1.5L11.7 2.7L5.4 3.6L5.2 10.8L0 6.5L-5.2 10.8L-5.4 3.6L-11.7 2.7L-6.8-1.5L-9.4-7.5L-3-5Z"/></svg>';

/**
 * Plays the way in over the page. `land()` builds the page under it. Resolves when the page is the only thing left.
 */
export function intro(land) {
  const art = h('div.in-art', { html: ART });
  const stage = welcomeStage('Welcome to Benchroom');
  const bands = [h('i.in-band.t'), h('i.in-band.b')].map(late);
  const marks = [0, 1, 2, 3].map(i => late(h(`i.in-mark.m${i}`)));
  const captions = late(h('p.in-caps', h('span', '1// FREE AND COMPLETELY PRIVATE'), h('span', '7// EVERYTHING SAVED IN YOUR DRIVE')));
  const card = late(h('div.in-card', h('p', WHAT)));
  const squares = late(h('i.in-squares', { 'aria-hidden': 'true' }));
  let blinking = 0;
  const edge = late(h('i.in-edge', { 'aria-hidden': 'true' }));
  const star = late(h('span.in-star', { 'aria-hidden': 'true', html: STAR }));
  const back = late(h('button.in-back', { type: 'button', disabled: true, 'aria-label': 'Back', html: ARROW }));
  const enter = late(h('button.in-enter', { type: 'button' }, h('span', 'Enter'), h('span.in-arrow', { html: ARROW })));
  const strip = late(h('i.in-strip', { 'aria-hidden': 'true' }));
  const say = h('div.in-say', captions, h('div.in-row', edge, card, squares), h('div.in-under', star, h('div.in-go', back, enter)));

  const el = h('div.in', { role: 'dialog', 'aria-label': 'Welcome to Benchroom', tabindex: -1 },
    h('h1.vh', 'Benchroom'), bands, stage.el, art, marks, say, strip);

  const root = document.documentElement, behind = [...document.body.children].filter(n => !n.matches('script'));
  document.body.append(el);
  behind.forEach(n => { n.inert = true; });
  root.style.overflow = 'hidden';
  root.style.scrollbarGutter = 'auto'; // the way in runs to the edges
  root.classList.remove('intro-boot');
  el.focus({ preventScroll: true });

  return new Promise(done => {
    let at = 'full', said = false, leaving = false;
    const timers = [];
    const wait = ms => new Promise(r => timers.push(setTimeout(r, ms)));

    // where the picture is: the whole screen, a card in the middle, or small in the top band
    const box = where => {
      const W = el.clientWidth, H = el.clientHeight;
      if (where === 'full') return [0, 0, W, H];
      if (where === 'mid') { const w = Math.min(W * .6, H * .6 * RATIO), ht = w / RATIO; return [(W - w) / 2, (H - ht) / 2, w, ht]; }
      const ht = bands[0].offsetHeight, w = ht * RATIO;
      return [(W - w) / 2, 0, w, ht];
    };
    const place = ([x, y, w, ht]) => Object.assign(art.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${ht}px` });
    /** The picture goes to `to` in three frames. */
    async function move(to) {
      const a = box(at), b = box(to);
      at = to;
      for (const p of [.34, .68, 1]) {
        if (said) return;
        place(a.map((v, i) => v + (b[i] - v) * p));
        await wait(BEAT);
      }
    }
    const layout = () => place(box(at));
    place(box('full'));
    addEventListener('resize', layout);

    /** The squares beside the words fill column by column, then some blink off now and then, as the game's do. */
    async function fill() {
      const pitch = 14, cols = Math.ceil(squares.clientWidth / pitch), rows = Math.floor((squares.clientHeight + 3) / pitch);
      const lines = Array.from({ length: cols }, () => Array.from({ length: rows }, () => late(h('i'))));
      squares.replaceChildren(...lines.map(line => h('b', line)));
      const step = Math.ceil(cols / 7);
      for (let i = 0; i < cols && el.isConnected; i += step) { lines.slice(i, i + step).flat().forEach(c => c.classList.remove('gm-later')); await new Promise(r => setTimeout(r, still() ? 0 : BEAT)); }
      if (still()) return;
      const cells = lines.flat();
      let dark = [];
      clearInterval(blinking);
      blinking = setInterval(() => {
        dark.forEach(c => c.classList.remove('gm-off'));
        dark = Array.from({ length: Math.ceil(cells.length * .05) }, () => cells[Math.floor(Math.random() * cells.length)]);
        dark.forEach(c => c.classList.add('gm-off'));
      }, 700);
    }

    /** The last screen: what it is, and Enter. */
    async function tell() {
      if (said) return;
      said = true;
      timers.splice(0).forEach(clearTimeout);
      at = 'band';
      el.classList.add('said', 'banded');
      bands.forEach(b => b.classList.remove('gm-later'));
      marks.forEach(m => m.classList.add('gm-later'));
      stage.slide(0);
      layout();
      for (const part of [captions, card, edge, squares, strip]) { arrive(part); await new Promise(r => setTimeout(r, still() ? 0 : BEAT)); }
      fill();
      for (const part of [star, back, enter]) arrive(part, 'grow');
      BLEEPS.born();
      enter.focus({ preventScroll: true });
    }

    function go() {
      if (leaving) return;
      leaving = true;
      removeEventListener('keydown', key);
      removeEventListener('resize', layout);
      clearInterval(blinking);
      sing(); // coming in, like arriving at Home
      welcomeCut(() => {
        el.remove();
        root.style.overflow = root.style.scrollbarGutter = '';
        behind.forEach(n => { n.inert = false; });
        land();
        done();
      }, { name: 'Welcome to Benchroom' });
    }

    const key = e => {
      if (['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      if (!said) { e.preventDefault(); tell(); } else if (['Enter', ' ', 'Escape'].includes(e.key)) { e.preventDefault(); go(); }
    };
    addEventListener('keydown', key);
    enter.addEventListener('click', e => { e.stopPropagation(); go(); });
    el.addEventListener('click', () => tell());
    el.addEventListener('wheel', () => tell(), { passive: true });

    (async () => {
      if (still()) return tell();
      await wait(1200);
      // into the middle, with a square in each corner
      marks.forEach(m => m.classList.remove('gm-later'));
      BLEEPS.born();
      await move('mid');
      await wait(480);
      if (said) return;
      // up into the band, and the blocks come in round the words
      bands.forEach(b => b.classList.remove('gm-later'));
      el.classList.add('banded');
      await move('band');
      for (const p of [.25, .65, 1]) {
        if (said) return;
        stage.slide(p);
        BLEEPS.born();
        await wait(BEAT);
      }
      await wait(1200);
      for (const p of [.65, .25, 0]) { if (said) return; stage.slide(p); await wait(BEAT); }
      tell();
    })();
  });
}
