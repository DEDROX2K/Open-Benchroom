// Choosing a plan's days (user's design, 2026-12-26): a strip of dates with a pair of brackets round the ones picked.
// Drag a bracket to make the plan longer or shorter, drag the picked days to move them, drag anywhere else to slide the
// strip along, or tap a date to reach to it. It starts on today; the past can't be planned.
import { h, icon } from './ui.js';
import { play } from './sound.js';
import { late, show, build, still, OPEN, BEAT } from './game.js';
import { MAX_DAYS, shiftDay, prettyDay } from './plan-model.js';

const PITCH = 88, TILE = 72, ROOM = 40; // a date and its gap; the date; the space a bracket takes beside the picked ones
const DAYS = 366, ARRIVING = 12;
// a short squash and back, in hard frames: how a date answers when it moves or is taken
const HOP = [{ transform: 'scaleY(.4)' }, { transform: 'none' }], HOPPING = { duration: BEAT * 3, easing: 'steps(3, end)' };
// the pixel bracket (user's drawing, 23 × 115), shown 86 high; this is the right one, the left is it mirrored
const BRACKET = '<svg viewBox="0 0 23 115" width="17" height="86" fill="currentColor" aria-hidden="true"><path d="M11 5H20V10H23V105H20V110H11V115H0V107H10V100H20V15H10V8H0V0H11V5Z"/></svg>';

/** `picked` is { start (days from today), count }; `changed()` after every change. Returns { el, arrive(beat), slide(n), stop() }. */
export function createStrip({ today, picked, changed }) {
  const x0 = () => band.clientWidth * .233; // where today sits
  let offset = 0;
  let reveal = Infinity, ready = false, gliding = null, goal = 0; // how far the picked days are drawn yet; a slide under way

  const tiles = Array.from({ length: DAYS }, (_, i) => {
    const day = shiftDay(today, i);
    return h('b.pl-day', { 'data-i': i, title: prettyDay(day) }, String(Number(day.slice(8))));
  });
  const mark = late(h('span.pl-today', { 'aria-hidden': 'true' }, h('i'), h('em', 'TODAY')));
  const edge = (side, label) => late(h(`button.pl-bracket.${side}`, { type: 'button', role: 'slider', 'aria-label': label, html: BRACKET, 'data-edge': side }));
  const first = edge('first', 'First day of the plan'), last = edge('last', 'Last day of the plan');
  const track = h('div.pl-track', tiles);
  const band = h('div.pl-band', track);
  const nub = (dir, label) => late(h(`button.pl-nub.${dir < 0 ? 'prev' : 'next'}`, { type: 'button', 'aria-label': label, title: label, on: { click: () => slide(dir * 5) } }));
  const prev = nub(-1, 'Earlier dates'), next = nub(1, 'Later dates');
  const el = h('div.pl-strip', late(band), mark, first, last, prev, next);

  const end = () => picked.start + picked.count - 1;
  const centre = i => x0() + i * PITCH - offset + (i > end() ? ROOM : i < picked.start ? -ROOM : 0);
  function paint() {
    const width = band.clientWidth;
    if (!width) return;
    tiles.forEach((tile, i) => {
      const x = centre(i), seen = x > -PITCH && x < width + PITCH;
      const born = ready && seen && tile.hidden;
      tile.hidden = !seen;
      if (!seen) return;
      if (born && !still()) tile.animate(OPEN, { duration: BEAT * 3 }); // a date coming in from an end opens as it arrives
      tile.style.left = `${x - TILE / 2}px`;
      tile.classList.toggle('on', i >= picked.start && i <= Math.min(end(), reveal));
      // the dates fade away towards the ends of the strip
      const share = x / width;
      tile.style.opacity = i >= picked.start && i <= end() ? 1 : Math.max(.15, Math.min(1, (share - .04) / .12, (.92 - share) / .28));
    });
    mark.style.left = `${centre(0)}px`;
    mark.hidden = centre(0) < 0 || centre(0) > width;
    first.style.left = `${centre(picked.start) - TILE / 2 - 44}px`; // each is 44 to touch, its drawing hard against the dates
    last.style.left = `${centre(Math.min(end(), reveal)) + TILE / 2}px`;
    for (const [node, i] of [[first, picked.start], [last, end()]]) {
      node.setAttribute('aria-valuenow', String(i));
      node.setAttribute('aria-valuetext', prettyDay(shiftDay(today, i)));
    }
  }
  function pan(to) {
    offset = Math.max(0, Math.min((DAYS - 4) * PITCH, to));
    paint();
  }
  const halt = () => { clearInterval(gliding); gliding = null; };
  /** The dates answer one after another, the way they are travelling. */
  function ripple(dir) {
    if (still()) return;
    const shown = tiles.filter(t => !t.hidden);
    if (dir < 0) shown.reverse();
    shown.forEach((t, i) => t.animate(HOP, { ...HOPPING, delay: i * 40, fill: 'backwards' }));
  }
  /** `n` dates along, in four hard frames. */
  function slide(n) {
    goal = Math.max(0, Math.min((DAYS - 4) * PITCH, (Math.round((gliding ? goal : offset) / PITCH) + n) * PITCH));
    halt();
    if (still() || goal === offset) return pan(goal);
    const from = offset;
    let f = 0;
    gliding = setInterval(() => {
      f++; pan(from + (goal - from) * f / 4);
      if (f === 4) { halt(); ripple(Math.sign(n)); }
    }, BEAT);
  }
  function pick(start, last_) {
    start = Math.max(0, Math.min(DAYS - 1, start));
    const count = Math.max(1, Math.min(MAX_DAYS, last_ - start + 1));
    if (start === picked.start && count === picked.count) return;
    picked.start = start; picked.count = count; reveal = Infinity;
    play('select'); paint(); changed();
  }
  /** The first or the last day, moved to `i`; the other stays where it is (never more than a month apart). */
  const reach = (side, i) => (side === 'first' ? pick(Math.max(end() - MAX_DAYS + 1, Math.min(i, end())), end()) : pick(picked.start, Math.max(i, picked.start)));
  /** Keeps a day that has just been chosen with the keys in sight. */
  function follow(i) {
    const x = centre(i), width = band.clientWidth;
    if (x > width - PITCH) slide(1); else if (x < PITCH && offset) slide(-1);
  }
  for (const node of [first, last]) node.addEventListener('keydown', e => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const side = node.dataset.edge, to = (side === 'first' ? picked.start : end()) + step;
    reach(side, to); follow(side === 'first' ? picked.start : end());
  });

  /** The date under a point across the screen. */
  function under(clientX) {
    const x = clientX - band.getBoundingClientRect().left;
    let i = Math.round((x - x0() + offset) / PITCH);
    if (i > end()) i = Math.max(end(), Math.round((x - x0() + offset - ROOM) / PITCH));
    else if (i < picked.start) i = Math.min(picked.start, Math.round((x - x0() + offset + ROOM) / PITCH));
    return Math.max(0, Math.min(DAYS - 1, i));
  }
  el.addEventListener('wheel', e => { e.preventDefault(); halt(); pan(offset + (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY)); }, { passive: false });
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('.pl-nub')) return;
    e.preventDefault();
    halt();
    const side = e.target.closest('.pl-bracket')?.dataset.edge, at = under(e.clientX);
    const what = side || (e.target.closest('.pl-day.on') ? 'range' : 'strip');
    const from = { x: e.clientX, offset, at, start: picked.start, count: picked.count };
    let moved = false, x = e.clientX, rolling = null;
    const apply = () => {
      if (what === 'range') { const start = Math.max(0, from.start + under(x) - from.at); pick(start, start + from.count - 1); }
      else reach(what, under(x));
    };
    // held near an end, the strip rolls along under the pointer
    const roll = () => {
      const r = band.getBoundingClientRect(), dir = x > r.right - 96 ? 1 : x < r.left + 96 ? -1 : 0;
      if (dir) { pan(offset + dir * PITCH); apply(); }
    };
    el.setPointerCapture(e.pointerId);
    const move = ev => {
      x = ev.clientX;
      if (!moved && Math.abs(x - from.x) < 5) return;
      if (!moved) { moved = true; el.classList.add('dragging'); if (what !== 'strip') { play('lift'); rolling = setInterval(roll, 160); } }
      if (what === 'strip') pan(from.offset - (x - from.x)); else apply();
    };
    const up = () => {
      clearInterval(rolling);
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.classList.remove('dragging');
      if (moved) { if (what !== 'strip') play('drop'); else ripple(offset > from.offset ? 1 : -1); return; }
      if (side) return;
      // a tap reaches to that date: before the days it starts there, otherwise it ends there
      if (at < picked.start) reach('first', at); else reach('last', at);
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });

  const watcher = new ResizeObserver(paint);
  watcher.observe(band);
  return {
    el, slide,
    /** The band opens, today is drawn down onto it, the dates come along one by one, and the brackets take their days. */
    async arrive(beat) {
      const parts = [first, last, mark, prev, next];
      if (still()) { show(band); parts.forEach(show); ready = true; return paint(); }
      tiles.slice(0, ARRIVING).forEach(late);
      reveal = picked.start - 1;
      show(band); build([band]); paint();
      await beat(3);
      show(mark); mark.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: BEAT * 3, easing: 'steps(3, end)' });
      await beat(3);
      for (let i = 0; i < ARRIVING; i++) { show(tiles[i]); build([tiles[i]]); await beat(); }
      show(first); build([first]);
      await beat();
      // the right bracket walks out from the left one, taking a day a step
      if (reveal !== Infinity) reveal = picked.start;
      show(last); paint(); build([last]);
      tiles[picked.start].animate(HOP, HOPPING);
      while (reveal < end()) { await beat(2); if (reveal >= end()) break; reveal++; paint(); tiles[reveal].animate(HOP, HOPPING); play('tick'); }
      reveal = Infinity; ready = true;
      for (const node of [prev, next]) { show(node); build([node]); }
      paint();
    },
    stop: () => { halt(); watcher.disconnect(); },
  };
}
