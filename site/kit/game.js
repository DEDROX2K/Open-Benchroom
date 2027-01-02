// The game-feel kit (docs/GAME-FEEL.md): one thing at a time, nothing pops in, words form one by one, rows of squares that
// fill and blink. Used by the sign-in page and the way into Blindspot. Styles in game.css.
import { h, icon } from './ui.js';
import { moveIcon } from './icon-life.js';

export const BEAT = 80;      // a frame of something arriving or leaving: hard and quick (drawn icons and blinking squares stay slower)
const PITCH = 30;            // a square (23px) and its gap, as in game.css
const ROWS = 5, COLS = 120;  // beside the card; wide enough for any window, what doesn't fit is cut off
const TALL = 48;             // on a phone the squares rise above the card instead: more rows than any phone shows
const TICK = 700;            // how often filled squares blink
const BLINK = 0.05;          // how many of them go dark on a tick
const GLYPH = ['11011', '10101', '01010', '10101', '11011']; // the little pattern, one string per row
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Keeps its place while hidden, so nothing shifts when it appears. */
export const late = el => { el.classList.add('gm-later'); return el; };
export const show = el => el.classList.remove('gm-later');

// the reach past the box keeps what hangs outside it (the colour bar, the star) from being cut off
// a surface arrives as a dot, then a line, then the whole of it; each frame is held, none is tweened
const frame = clipPath => ({ clipPath, easing: 'step-end' });
const DOT = 'inset(50% 50% 50% 50% round 4px)', LINE = 'inset(46% -200px 46% -200px round 4px)', FULL = 'inset(-200px -200px -200px -200px round 4px)';
export const OPEN = [frame(DOT), frame(LINE), frame(FULL), frame(FULL)];
export const SHUT = [frame(FULL), frame(LINE), frame(DOT), frame(DOT)];
const AWAY = {
  wipe: SHUT,
  roll: SHUT,
  shrink: [{ transform: 'none' }, { transform: 'scale(0)' }],
};

/** Build a screen that has no sequence of its own, one element after another, in the order given. */
export function build(els, wait = 0, beat = BEAT) {
  if (still()) return;
  [...els].slice(0, 6).forEach((_, i) => setTimeout(() => dispatchEvent(new CustomEvent('ob-sound', { detail: 'born' })), wait + beat * i));
  [...els].forEach((el, i) => el.animate(OPEN, { duration: beat * 3, delay: wait + beat * Math.min(i, 24), fill: 'backwards' }));
}

/**
 * Leaving is arriving played backwards. `groups` are [how, elements] in the order they arrived: the last to come goes
 * first, a group a beat. Resolves, when all are gone, to a function that puts them back (for whatever stays).
 */
export function away(groups, beat = BEAT) {
  if (still()) return Promise.resolve(() => {});
  const running = [...groups].reverse().flatMap(([how, parts], i) => [parts].flat().filter(el => el && !el.classList.contains('gm-later'))
    .map(el => el.animate(AWAY[how], { duration: beat * 3, delay: beat * i, easing: how === 'shrink' ? 'steps(3, end)' : 'linear', fill: 'forwards' })));
  const ms = beat * (groups.length + 2);
  return new Promise(done => setTimeout(() => done(() => running.forEach(a => a.cancel())), ms));
}

/**
 * One screen of the game. `alive()` turns false after `destroy()`, so a sequence stops where it is.
 * Returns beat, say, button, the squares and `every` (an interval that ends with the screen).
 */
export function game() {
  let alive = true;
  const timers = new Set(), cleanups = [];
  const beat = (n = 1) => new Promise(done => setTimeout(done, still() ? 0 : BEAT * n));
  const every = (ms, fn) => { const t = setInterval(fn, ms); timers.add(t); return () => { clearInterval(t); timers.delete(t); }; };

  /** Text that forms word by word. `el` holds its place; `el.enter()` plays it. */
  function say(tag, text) {
    const words = text.split(' ').map(w => h('span.gm-word.gm-later', w));
    const el = h(tag, { 'aria-label': text }, words.flatMap(w => [w, ' ']));
    el.enter = async () => { for (const w of words) { if (!alive) return; show(w); await beat(); } };
    return el;
  }

  /** A button: its icon(s), and its word, which forms after the button has grown. `el.enter()` plays it. */
  function button(tag, iconName, label, extra = {}, { lead, trail } = {}) {
    const word = h('span.gm-word.gm-later', label);
    const el = late(h(tag, { type: 'button', ...extra }, lead || h('span.gm-ic', { html: icon(iconName, 16) }), word, trail));
    el.enter = async () => { show(el); await beat(2); show(word); el.querySelectorAll('svg.ic').forEach(moveIcon); await beat(); };
    return el;
  }

  /**
   * The squares: a little pattern that can run on to fill its room, and blink once it has. With `width` they are a
   * centred band that wide, filling from the middle outwards; without, they sit beside the card (above it on a phone).
   */
  function squares({ width = 0 } = {}) {
    const phone = !width && matchMedia('(max-width: 640px)').matches;
    let cols = width ? Math.floor((width + 5) / PITCH) : phone ? Math.floor((innerWidth - 32 + 5) / PITCH) : COLS;
    if (width && cols % 2 === 0) cols--; // an odd number, so the 5-wide pattern is dead centre
    const rows = phone ? TALL : ROWS;
    const gx = width || phone ? Math.floor((cols - 5) / 2) : 0, gy = rows - ROWS;
    const columns = Array.from({ length: cols }, (_, x) => h('div.gm-col', Array.from({ length: rows }, (_, y) =>
      h('i' + (GLYPH[y - gy]?.[x - gx] === '1' ? '.g' : '') + '.gm-later'))));
    const el = h('div.gm-pixels', { 'aria-hidden': 'true' }, columns);
    let art = GLYPH;
    let stop = null, run = 0;

    return {
      el,
      /** Draw the little pattern, column by column; give other rows of 0s and 1s to draw a different one. */
      async pattern(next = art) {
        art = next;
        this.settle();
        for (const c of el.querySelectorAll('i')) { c.classList.remove('g'); c.classList.add('gm-later'); }
        const mine = run;
        for (let x = 0; alive && mine === run && x < 5; x++) {
          [...columns[gx + x].children].slice(gy).forEach((c, y) => { if (art[y][x] === '1') { c.classList.add('g'); show(c); } });
          await beat();
        }
        // then it lives, as the filled squares do: one of its own blinks off now and then
        if (!alive || mine !== run || still()) return;
        const lit = [...el.querySelectorAll('i.g')];
        let out = null;
        stop = every(TICK, () => { out?.classList.remove('gm-off'); out = lit[Math.floor(Math.random() * lit.length)]; out?.classList.add('gm-off'); });
      },
      // sideways, upwards on a phone, or outwards from the middle; a few lines a frame
      async fill() {
        const mine = ++run;
        stop?.(); stop = null;
        for (const c of el.querySelectorAll('i.gm-off')) c.classList.remove('gm-off');
        const mid = (cols - 1) / 2;
        const lines = width ? Array.from({ length: mid + 1 }, (_, i) => [...new Set([columns[mid - i], columns[mid + i]])].flatMap(c => [...c.children]))
          : phone ? Array.from({ length: rows }, (_, i) => columns.map(c => c.children[rows - 1 - i])) : columns.map(c => [...c.children]);
        const seen = width ? lines.length : Math.min(lines.length, Math.ceil((phone ? el.clientHeight : el.clientWidth) / PITCH) + 1), jump = Math.ceil(seen / 7);
        for (let i = 0; alive && mine === run && i < seen; i += jump) { lines.slice(i, i + jump).flat().forEach(show); await beat(); }
        if (!alive || mine !== run) return;
        lines.slice(seen).flat().forEach(show);
        if (still()) return;
        const cells = lines.slice(0, seen).flat();
        let dark = [];
        stop = every(TICK, () => {
          dark.forEach(c => c.classList.remove('gm-off'));
          dark = Array.from({ length: Math.ceil(cells.length * BLINK) }, () => cells[Math.floor(Math.random() * cells.length)]);
          dark.forEach(c => c.classList.add('gm-off'));
        });
      },
      /** Back to the little pattern. */
      settle() {
        run++; stop?.(); stop = null;
        for (const c of el.querySelectorAll('i')) { c.classList.remove('gm-off'); if (!c.classList.contains('g')) c.classList.add('gm-later'); }
      },
    };
  }

  return {
    beat, every, say, button, squares,
    alive: () => alive,
    /** Buttons under `el` move their icons once, as the screen arrives. After that only the pointer moves them. */
    showOff(el) { if (!still()) el.querySelectorAll('button svg.ic').forEach(moveIcon); },
    onEnd: fn => cleanups.push(fn),
    destroy() { alive = false; timers.forEach(clearInterval); cleanups.forEach(fn => fn()); },
  };
}

/** The head every remade screen wears, as in Blindspot: an end block, the title, a long white bar and the little squares. */
export function screenHead(title, ...bar) {
  const pattern = '110011001100001100110011';
  return h('header.gh', h('i.gh-end', { 'aria-hidden': 'true' }), h('h1.gh-title', title), h('div.gh-bar', bar),
    h('div.gh-pixels', { 'aria-hidden': 'true' }, [...pattern].map((on, i) => h('i' + (on === '1' ? '' : '.no'), { style: `animation-delay:${(i * 7 % 11) * 320}ms` }))));
}
/** What is on a screen widens into place as it opens, once: a later repaint doesn't play it again. */
export function arrive(el) {
  if (still()) return;
  el.classList.add('gm-arrive');
  setTimeout(() => el.classList.remove('gm-arrive'), 2400);
}
