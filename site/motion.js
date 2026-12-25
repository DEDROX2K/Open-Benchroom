// Element by element: every part of the page is built on its own, the way an old machine draws a window.
// A surface opens from its middle, a small thing grows, words are typed, a picture is uncovered square by square.
// Leaving is the same played backwards. All of it in hard, quick frames (docs/GAME-FEEL.md).
import { h } from './kit/ui.js';
import { still, show, late, OPEN, BEAT } from './kit/game.js';

export const beat = (n = 1) => new Promise(done => setTimeout(done, still() ? 0 : BEAT * n));
const STEP = { duration: BEAT * 3, easing: 'steps(3, end)' };
// OPEN holds its own frames, so nothing may step them a second time
const timing = kind => kind === 'open' ? { ...STEP, easing: 'linear' } : STEP;
// `open`: a dot, then a line, then the whole surface
const KINDS = {
  open: OPEN,
  grow: [{ transform: 'scale(0)' }, { transform: 'scale(1)' }],
  drop: [{ transform: 'translateY(-16px)', clipPath: 'inset(100% 0 0 0)' }, { transform: 'none', clipPath: 'inset(0 0 0 0)' }],
};

/** One element arrives. */
export function arrive(el, kind = 'open') {
  if (!el) return;
  show(el);
  if (!still()) el.animate(KINDS[kind], timing(kind));
}
/** One element goes, the way it came, and keeps its place. */
export async function leave(el, kind = 'open') {
  if (!el || el.classList.contains('gm-later')) return;
  if (!still()) {
    const a = el.animate([...KINDS[kind]].reverse(), { ...timing(kind), fill: 'forwards' });
    await beat(3);
    late(el); a.cancel();
  } else late(el);
}

/** Wrap every word under `el` in its own span, keeping links and bold as they are. Returns the spans, still hidden. */
export function words(el) {
  const out = [];
  const walk = node => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 1) { if (!child.classList.contains('gm-word')) walk(child); continue; }
      if (child.nodeType !== 3 || !child.textContent.trim()) continue;
      child.replaceWith(h('span.run', child.textContent.split(/(\s+)/).filter(Boolean).map(part => {
        if (!part.trim()) return document.createTextNode(part);
        const w = h('span.gm-word.gm-later', part);
        out.push(w);
        return w;
      })));
    }
  };
  walk(el);
  return out;
}
export async function type(list, perBeat = 1) {
  for (let i = 0; i < list.length; i += perBeat) { list.slice(i, i + perBeat).forEach(show); await beat(); }
}
export async function untype(list, perBeat = 3) {
  for (let i = list.length; i > 0; i -= perBeat) { list.slice(Math.max(0, i - perBeat), i).forEach(late); await beat(); }
}

// ---------- a picture behind squares ----------
const COLS = 8, ROWS = 5;
const made = new WeakMap();
/** The squares over `frame`'s picture, off it until asked. `lay()` puts them there at once; `cover()` and
 * `uncover()` lay and lift them corner to corner. One set per picture. */
export function tiles(frame) {
  if (made.has(frame)) return made.get(frame);
  const cells = Array.from({ length: COLS * ROWS }, () => h('i.gone'));
  const el = h('div.tiles', { 'aria-hidden': 'true' }, cells);
  frame.append(el);
  const waves = Array.from({ length: COLS + ROWS - 1 }, (_, d) => cells.filter((_, i) => (i % COLS) + Math.floor(i / COLS) === d));
  let run = 0;
  async function sweep(on) {
    const mine = ++run;
    if (still()) return cells.forEach(c => c.classList.toggle('gone', !on));
    // two diagonals a beat
    for (let d = 0; d < waves.length && mine === run; d += 2) {
      for (const c of [...waves[d], ...(waves[d + 1] || [])]) {
        c.classList.toggle('gone', !on);
        c.animate(on ? KINDS.grow : [...KINDS.grow].reverse(), STEP);
      }
      await beat();
    }
    await beat(2);
  }
  const set = { lay: () => cells.forEach(c => c.classList.remove('gone')), cover: () => sweep(true), uncover: () => sweep(false) };
  made.set(frame, set);
  return set;
}
