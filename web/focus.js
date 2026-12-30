// The focus marks (motion bench F1, F2, F5, F6): "look here", drawn over the app in whole 80ms frames. They take no
// presses and are never part of what they mark, so nothing shifts. Faint brackets answer the pointer;
// spotlight() points at a place. Styles in focus.css.
import { h } from './ui.js';
import { BEAT, still } from './game.js';

const FRAME = BEAT;
const layer = cls => { const el = h(`div.fx.${cls}`, { 'aria-hidden': 'true' }); document.body.append(el); return el; };
const put = (el, x, y, w, ht) => Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${ht}px` });
/** The box round an element, with anything of its own that hangs below it (a card's line of words). */
export function box(el) {
  const r = el.getBoundingClientRect();
  let { left, top, right, bottom } = r;
  for (const kid of el.querySelectorAll(':scope > small')) {
    if (getComputedStyle(kid).visibility === 'hidden') continue;
    const k = kid.getBoundingClientRect();
    left = Math.min(left, k.left); top = Math.min(top, k.top); right = Math.max(right, k.right); bottom = Math.max(bottom, k.bottom);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}
const grow = (r, by) => [r.x - by, r.y - by, r.w + 2 * by, r.h + 2 * by];

function frames(n, draw) {
  let i = 0, timer = 0;
  const step = () => { draw(i); if (++i < n) timer = setTimeout(step, FRAME); };
  if (still()) draw(n - 1); else step();
  return () => clearTimeout(timer);
}

const brackets = cls => { const el = layer(`fx-brackets.${cls}`); el.append(h('i'), h('i'), h('i'), h('i')); return el; };
/** Closing in from further out. */
const close = (el, target) => frames(3, i => put(el, ...grow(box(target), [14, 2, 5][i])));

/** Faint brackets take hold of whatever matching `selector` inside `root` is under the pointer or the keyboard. */
export function hoverBrackets(root, selector) {
  let held = null, mark = null, stop = null;
  const off = () => { stop?.(); mark?.remove(); held = mark = stop = null; };
  const on = el => {
    if (el === held) return;
    off();
    if (!el) return;
    held = el; mark = brackets('fx-faint'); stop = close(mark, el);
  };
  root.addEventListener('pointerover', e => { if (e.pointerType !== 'touch') on(e.target.closest?.(selector)); });
  root.addEventListener('focusin', e => { if (document.documentElement.hasAttribute('data-keys')) on(e.target.closest?.(selector)); });
  for (const t of ['pointerleave', 'focusout']) root.addEventListener(t, off);
  for (const t of ['pointerdown', 'wheel', 'scroll']) root.addEventListener(t, off, { capture: true, passive: true });
  addEventListener('hashchange', off);
}

/**
 * Point at `target` until the returned function is called. 'brackets' close on it, 'ants' walk once round it, 'arrow'
 * knocks beside it, 'zoom' sends rectangles to it from `from` (the guide's box) and leaves brackets.
 */
export function spotlight(target, kind = 'brackets', from = null) {
  const marks = [], stops = [];
  const add = el => (marks.push(el), el);
  const hold = () => {
    const mark = add(brackets('fx-strong'));
    stops.push(close(mark, target));
    return () => put(mark, ...grow(box(target), 5));
  };
  let follow = null;
  if (kind === 'ants') {
    const el = add(layer('fx-ants'));
    stops.push(frames(16, i => { put(el, ...grow(box(target), 4)); el.dataset.f = i % 4; }));
    follow = () => put(el, ...grow(box(target), 4));
  } else if (kind === 'arrow') {
    const el = add(layer('fx-arrow'));
    el.innerHTML = '<svg width="32" height="28" viewBox="0 0 8 7" shape-rendering="crispEdges" fill="currentColor"><path d="M5 0H4v2H0v3h4v2h1V6h1V5h1V4h1V3H7V2H6V1H5z"/></svg>';
    const at = gap => { const r = box(target), room = r.x > 56; el.classList.toggle('flip', !room); put(el, room ? r.x - 32 - gap : r.x + r.w + gap, r.y + r.h / 2 - 14, 32, 28); };
    stops.push(frames(7, i => at([44, 28, 8, 18, 8, 18, 10][i])));
    follow = () => at(10);
  } else if (kind === 'zoom' && from) {
    const rects = [0, 1, 2].map(() => add(layer('fx-rect')));
    const a = box(from);
    stops.push(frames(8, i => {
      const b = box(target);
      rects.forEach((el, k) => {
        const p = (i - k) / 5;
        el.hidden = p < 0 || p > 1 || i === 7;
        const mix = (m, n) => m + (n - m) * p;
        put(el, mix(a.x, b.x), mix(a.y, b.y), mix(a.w, b.w), mix(a.h, b.h));
      });
      if (i === 7 && !follow) follow = hold();
    }));
  } else follow = hold();
  const keep = setInterval(() => follow?.(), 250); // the page may scroll or move under it
  return () => { clearInterval(keep); stops.forEach(s => s()); marks.forEach(m => m.remove()); };
}
