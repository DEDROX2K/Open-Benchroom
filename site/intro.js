// The way in (user, 2026-12-29, after Bungie's Marathon): black, a blue block map growing from the middle, green frames
// opening one inside the next, the head snapping together out of slices, the name decoding, and small readings that
// keep moving. No Skip button: a press anywhere (or about five seconds) sends it on, the middle frame opening onto the
// page. Whole frames, never a glide. Styles in intro.css.
import { h } from './kit/ui.js';
import { late, still, BEAT } from './kit/game.js';
import { arrive as sing } from './kit/sound.js';
import { BLEEPS } from './kit/bleeps.js';
import { logoSvg } from './kit/logo-anim.js';
import { arrive } from './motion.js';

const NAME = 'BENCHROOM';
const LINES = ['A THINKING BENCH  |  FREE FOREVER', 'THE AI RUNS ON YOUR OWN PC'];
const GLYPHS = '#%&/<>*+=?0123456789';
const BLUE = '#0217FF';
const STAY = 5600;     // then it goes on by itself
const SLICES = 6;

const glyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
const two = n => String(n).padStart(2, '0');
const noise = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

/** The blue map: cells inside a ragged oval, shown from the middle outwards as `reach` goes from 0 to 1. */
function map(canvas) {
  const ink = canvas.getContext('2d');
  let cells = [], size = 24, reach = 0;
  function lay() {
    const w = innerWidth, ht = document.documentElement.clientHeight, dpr = devicePixelRatio || 1;
    canvas.width = w * dpr; canvas.height = ht * dpr;
    ink.setTransform(dpr, 0, 0, dpr, 0, 0);
    size = Math.round(Math.max(14, Math.min(w, ht) / 34));
    const cols = Math.ceil(w / size), rows = Math.ceil(ht / size);
    cells = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const dx = (x + .5 - cols / 2) / (cols * .43), dy = (y + .5 - rows / 2) / (rows * .5);
      // rough in big lumps at the edge, fine grain on top, and a few holes inside
      const d = Math.hypot(dx, dy) + (noise(x >> 2, y >> 2) - .5) * .5 + (noise(x, y) - .5) * .12;
      if (d < 1 && !(noise((x >> 1) + 9, (y >> 1) + 4) < .09)) cells.push({ x, y, d, on: true });
    }
    draw(reach);
  }
  function draw(to) {
    reach = to;
    ink.clearRect(0, 0, canvas.width, canvas.height);
    ink.fillStyle = BLUE;
    for (const c of cells) if (c.on && c.d <= reach) ink.fillRect(c.x * size, c.y * size, size, size);
  }
  /** A few cells at the edge blink out or back, so the map is never quite still. */
  function stir() {
    const edge = cells.filter(c => c.d > .7);
    for (let i = 0; i < 6 && edge.length; i++) { const c = edge[Math.floor(Math.random() * edge.length)]; c.on = !c.on; }
    draw(reach);
  }
  return { lay, draw, stir };
}

/**
 * Plays the way in over the page. `land()` builds the page under it as the middle opens. Resolves when the page is
 * the only thing left.
 */
export function intro(land) {
  if (still()) return Promise.resolve();

  const canvas = h('canvas.in-map', { 'aria-hidden': 'true' });
  const frames = [0, 1, 2, 3, 4].map(i => late(h(`i.in-frame.f${i}`, { 'aria-hidden': 'true' })));
  const slices = Array.from({ length: SLICES }, (_, i) => h('span', {
    html: logoSvg({ height: 72 }),
    style: `clip-path: inset(${i * 100 / SLICES}% 0 ${100 - (i + 1) * 100 / SLICES}% 0); --from: ${(i % 2 ? 1 : -1) * (24 + i * 8)}px`,
  }));
  const head = late(h('div.in-head', slices));
  const name = h('h1.in-name', { 'aria-label': NAME });
  const lines = LINES.map(() => h('p.in-line'));
  const middle = h('div.in-middle', head, name, lines);

  const clock = late(h('p.in-clock'));
  const tell = () => { const d = new Date(), hour = d.getHours(); clock.replaceChildren(h('span', hour < 12 ? 'AM' : 'PM'), h('span', two(hour % 12 || 12) + two(d.getMinutes()))); };
  tell();
  const bars = late(h('div.in-bars', { 'aria-hidden': 'true' }, Array.from({ length: 6 }, () => h('i'))));
  const dots = [0, 1].map(i => late(h(`div.in-dots.d${i}`, { 'aria-hidden': 'true' }, Array.from({ length: 16 }, (_, n) => h('i', { style: `animation-delay: ${(n * 5 % 16) * 160}ms` })))));
  const tags = [0, 1, 2].map(i => late(h(`div.in-tag.t${i}`, { 'aria-hidden': 'true' }, h('b', '×'), h('span', h('i'), h('i')), h('em', 'ENTER'))));
  const arrows = [0, 1, 2].map(i => late(h(`i.in-arrow.a${i}`, { 'aria-hidden': 'true' })));
  const count = h('span', 'x0000');
  const code = late(h('p.in-code', { 'aria-hidden': 'true' }, h('span', 'BR'), count, h('span', '29')));
  const press = late(h('p.in-press', 'PRESS ANYWHERE'));

  const el = h('div.in', { role: 'button', tabindex: 0, 'aria-label': 'Benchroom. Press anywhere to go in' },
    canvas, frames, middle, clock, bars, dots, tags, arrows, code, press);
  const ring = h('i.in-ring', { 'aria-hidden': 'true' });
  const blue = map(canvas);

  const root = document.documentElement, behind = [...document.body.children].filter(n => !n.matches('script'));
  document.body.append(el);
  behind.forEach(n => { n.inert = true; });
  root.style.overflow = 'hidden';
  root.classList.remove('intro-boot');
  blue.lay();
  addEventListener('resize', blue.lay);
  el.focus({ preventScroll: true });

  return new Promise(done => {
    let leaving = false, ticks = 0;
    const timers = [];
    const wait = ms => new Promise(r => timers.push(setTimeout(r, ms)));
    const every = (ms, work) => timers.push(setInterval(work, ms));

    async function go() {
      if (leaving) return;
      leaving = true;
      timers.forEach(t => { clearTimeout(t); clearInterval(t); });
      removeEventListener('keydown', key);
      removeEventListener('resize', blue.lay);
      root.style.overflow = '';
      behind.forEach(n => { n.inert = false; });
      land();
      sing(); // coming in, like arriving at Home
      el.classList.add('out');
      document.body.append(ring);
      // the middle frame opens onto the page, a frame at a time, its green edge leading
      for (const open of [.12, .3, .55, .8, 1]) {
        const a = (1 - open) * 50, b = 100 - a;
        el.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${a}% ${a}%, ${b}% ${a}%, ${b}% ${b}%, ${a}% ${b}%, ${a}% ${a}%)`;
        ring.style.inset = `${a}%`;
        await new Promise(r => setTimeout(r, BEAT));
      }
      el.remove(); ring.remove();
      done();
    }
    const key = e => { if (!['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) { e.preventDefault(); go(); } };
    addEventListener('keydown', key);
    el.addEventListener('click', go);
    el.addEventListener('wheel', go, { passive: true });

    /** Letters form from left to right out of noise, one more settled each frame. */
    async function decode(node, text, per) {
      for (let n = 0; n <= text.length && !leaving; n += per) {
        node.textContent = text.slice(0, n) + [...text.slice(n, n + 3)].map(c => (c === ' ' ? ' ' : glyph())).join('');
        await wait(BEAT);
      }
      node.textContent = text;
    }

    (async () => {
      await wait(240);
      for (let step = 1; step <= 10; step++) { blue.draw(step * .13); await wait(BEAT); }
      every(320, blue.stir);
      for (const frame of [...frames].reverse()) { arrive(frame); BLEEPS.born(); await wait(BEAT); }
      arrive(head);
      await wait(BEAT * 2);
      head.classList.add('set');
      wait(320).then(() => head.classList.add('whole'));   // one drawing again, so no seams between the slices
      arrive(clock); arrive(bars, 'grow'); arrive(press);
      await decode(name, NAME, 1);
      for (const set of [[...dots, code], tags, arrows]) { set.forEach(part => arrive(part, 'grow')); await wait(BEAT * 2); }
      for (let i = 0; i < LINES.length; i++) await decode(lines[i], LINES[i], 6);
    })();
    every(160, () => { count.textContent = 'x' + String(++ticks % 10000).padStart(4, '0'); });
    every(1000, tell);
    timers.push(setTimeout(go, STAY));
  });
}
