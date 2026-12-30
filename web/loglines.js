// Loglines: the calendar's timeline view (after thesephist.com/posts/loglines). Time runs down, never wraps, and four
// columns side by side each show eight times as long as the one on their left, the left one's window marked on it.
// Nights, early and late light, weekends and seasons are tinted, so the cycles stay visible on a straight line.
// Part of the one calendar: calendar-view.js owns it, the screen keeps the data. Styles in calendar-view.css.
import { h } from './ui.js';
import { play } from './sound.js';
import { carry } from './carry.js';
import { BLEEPS } from './bleeps.js';
import { build } from './game.js';
import { COLUMNS, DAY, HOUR, spans, follow, busy } from './loglines-model.js';

const FIRST = 'benchroom.log.first', MIN_FIRST = 8 * HOUR, MAX_FIRST = 72 * HOUR;
const two = n => String(n).padStart(2, '0');
const clock = d => `${two(d.getHours())}:${two(d.getMinutes())}`;
const fmt = (d, o) => d.toLocaleDateString(undefined, o);
const startOfDay = t => new Date(t).setHours(0, 0, 0, 0);
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return +d; };
const monday = t => addDays(startOfDay(t), -((new Date(t).getDay() + 6) % 7));
const month = (t, n = 0) => { const d = new Date(t); return +new Date(d.getFullYear(), d.getMonth() + n, 1); };
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
// where a click or a new block lands, coarser the further out
const SNAPS = [t => Math.floor(t / (HOUR / 4)) * (HOUR / 4), t => Math.floor(t / HOUR) * HOUR, startOfDay, monday];
// what a hand in each column is exact to: moving or stretching a block, and drawing one
const MOVE = [HOUR / 4, HOUR], DRAW = [HOUR / 2, HOUR];
/** The nearest step of `by`, counted from that day's midnight. */
const near = (t, by) => startOfDay(t) + Math.round((t - startOfDay(t)) / by) * by;
const SEASON = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];

/** Every step of `next` from the one at or before `from` until `to`. */
function* steps(from, to, start, next) { for (let t = start(from); t < to; t = next(t)) yield [t, next(t)]; }

/**
 * o: { items(from, to), onPick(item), onCreate(start, end, allDay), onMove(item, start, end, allDay), canResize,
 *      gesture(move, end) (the calendar's: follows the pointer until it lets go or Esc), host (where a carried copy goes) }
 */
export function createLoglines(o) {
  let span = spans(clamp(Number(localStorage.getItem(FIRST)) || 24 * HOUR, MIN_FIRST, MAX_FIRST));
  let centres = Array(COLUMNS).fill(Date.now() + 3 * HOUR);
  let find = '', frame = 0, shown = false;
  // the hand's state: where a block would land, which one is in the air, and when a drag last ended (not a press)
  let gap = null, held = null, letGo = 0;
  const cols = Array.from({ length: COLUMNS }, (_, i) => h(`div.log-col.c${i}`, { 'data-col': i, tabindex: '0', role: 'group' }));
  const sheet = h('div.log-cols', cols);
  const search = h('input.log-find', { type: 'search', placeholder: 'Find in the timeline', 'aria-label': 'Find in the timeline', on: { input: e => { find = e.target.value.trim().toLowerCase(); later(); } } });
  const el = h('div.log', search, sheet);

  const later = () => { frame ||= requestAnimationFrame(draw); };
  const top = i => centres[i] - span[i] / 2;
  const timeAt = (i, y) => { const r = cols[i].getBoundingClientRect(); return top(i) + ((y - r.top) / r.height) * span[i]; };
  function move(i, to) { centres[i] = to; centres = follow(centres, span, i); later(); }
  /** Every column to the same moment. */
  function goto(date) { centres = Array(COLUMNS).fill(+date); later(); }

  // a band from `from` to `to`, placed as shares of the column, so a resize needs no redraw
  const band = (i, cls, from, to, ...kids) => {
    const n = h(`i.${cls}`, ...kids);
    n.style.top = `${((from - top(i)) / span[i]) * 100}%`;
    if (to != null) n.style.height = `${((to - from) / span[i]) * 100}%`;
    return n;
  };

  function tints(i, from, to) {
    const out = [];
    if (i < 2) {
      for (const [d] of steps(addDays(from, -1), to, startOfDay, t => addDays(t, 1))) {
        out.push(band(i, 'log-night', d + 20 * HOUR, addDays(d, 1) + 6 * HOUR), band(i, 'log-gold', d + 6 * HOUR, d + 7.5 * HOUR), band(i, 'log-gold', d + 18.5 * HOUR, d + 20 * HOUR));
      }
    }
    if (i === 1 || i === 2) for (const [d, next] of steps(from, to, startOfDay, t => addDays(t, 1))) if (!(new Date(d).getDay() % 6)) out.push(band(i, 'log-weekend', d, next));
    if (i === 3) for (const [m, next] of steps(from, to, month, t => month(t, 1))) out.push(band(i, `log-season.${SEASON[new Date(m).getMonth()]}`, m, next));
    return out;
  }

  function marks(i, from, to, px) {
    const line = (t, text, major) => band(i, 'log-mark' + (major ? '.major' : ''), t, null, h('span', text));
    if (i === 0) {
      const every = px >= 24 ? 1 : px >= 10 ? 2 : 4; // hours between marks
      return [...steps(from, to, startOfDay, t => t + every * HOUR)].map(([t]) => { const d = new Date(t); return d.getHours() ? line(t, clock(d)) : line(t, fmt(d, { weekday: 'short', day: 'numeric', month: 'short' }), true); });
    }
    if (i === 1) return [...steps(from, to, startOfDay, t => addDays(t, 1))].map(([t]) => line(t, fmt(new Date(t), { weekday: 'short', day: 'numeric' }), new Date(t).getDay() === 1));
    if (i === 2) return [...steps(from, to, monday, t => addDays(t, 7))].map(([t]) => line(t, fmt(new Date(t), { day: 'numeric', month: 'short' }), new Date(t).getDate() <= 7));
    return [...steps(from, to, month, t => month(t, 1))].map(([t]) => { const d = new Date(t); return d.getMonth() ? line(t, fmt(d, { month: 'short' })) : line(t, String(d.getFullYear()), true); });
  }

  /** A block to press: near in, it says what it is. */
  function block(i, item, lane, lanes) {
    const n = band(i, 'log-ev' + (item.done ? '.is-done' : '') + (item.picked ? '.is-picked' : '') + (item.id === held ? '.is-held' : ''), +item.start, +item.end, h('span', item.title));
    n.setAttribute('role', 'button'); n.setAttribute('tabindex', '0'); n.title = `${clock(item.start)} – ${clock(item.end)} ${item.title}`;
    if (item.color && !item.done) n.style.background = item.color;
    n.style.left = `calc(${(lane / lanes) * 100}% + 2px)`; n.style.width = `calc(${100 / lanes}% - 4px)`;
    n.addEventListener('click', e => { e.stopPropagation(); if (Date.now() - letGo > 250) o.onPick?.(item); });
    n.addEventListener('pointerdown', e => take(e, i, n, item));
    if (o.canResize && o.onMove && !item.fixed) n.append(h('i.log-size', { 'aria-hidden': 'true', on: { pointerdown: e => stretch(e, i, item) } }));
    n.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); o.onPick?.(item); } });
    return n;
  }

  function events(i, list, from, to) {
    const out = [];
    if (i < 2) { // each block, overlapping ones side by side
      const timed = list.filter(x => !x.allDay && !x.due).sort((a, b) => a.start - b.start);
      const ends = [], placed = timed.map(item => { let lane = ends.findIndex(e => e <= item.start); if (lane < 0) lane = ends.length; ends[lane] = item.end; return [item, lane]; });
      out.push(...placed.map(([item, lane]) => block(i, item, lane, ends.length)));
      out.push(...list.filter(x => x.allDay && !x.due).map(x => band(i, 'log-allday', +x.start, addDays(startOfDay(x.end - 1), 1), h('span', x.title))));
    } else { // further out, only how full each day or week is
      const [start, next] = i === 2 ? [startOfDay, t => addDays(t, 1)] : [monday, t => addDays(t, 7)];
      for (const [a, b] of steps(from, to, start, next)) {
        const share = busy(list, a, b);
        if (!share) continue;
        const bar = band(i, 'log-busy', a, b);
        bar.style.width = `${Math.max(8, Math.min(100, share * (i === 2 ? 200 : 250)))}%`; // half a day fills a day's bar
        out.push(bar);
      }
    }
    // deadlines are bookmarks: they stay at every distance
    out.push(...list.filter(x => x.due).map(x => { const n = band(i, 'log-due', +x.start, null, i ? null : h('span', x.title)); n.title = x.title; n.addEventListener('click', e => { e.stopPropagation(); o.onPick?.(x); }); return n; }));
    return out;
  }

  function draw() {
    frame = 0;
    if (!el.isConnected) return;
    const all = o.items(new Date(top(COLUMNS - 1)), new Date(top(COLUMNS - 1) + span[COLUMNS - 1]));
    const list = find ? all.filter(x => x.title.toLowerCase().includes(find)) : all;
    cols.forEach((col, i) => {
      const from = top(i), to = from + span[i], px = (col.clientHeight || 600) / (span[i] / HOUR); // pixels to an hour
      const near = list.filter(x => +x.end > from && +x.start < to);
      const window_ = i ? band(i, 'log-window', top(i - 1), top(i - 1) + span[i - 1]) : null;
      const slot = gap?.i === i ? band(i, 'log-slot', gap.from, gap.to, h('span', gap.text)) : null;
      col.replaceChildren(...tints(i, from, to), ...marks(i, from, to, px), ...events(i, near, from, to), ...[window_, band(i, 'log-now', Date.now(), null), slot].filter(Boolean));
      col.setAttribute('aria-label', `${fmt(new Date(from), { day: 'numeric', month: 'short' })} to ${fmt(new Date(to), { day: 'numeric', month: 'short', year: 'numeric' })}`);
    });
    if (!shown) { shown = true; build(cols); }
  }

  /** Pinched: every column stretches, and the moment under the pointer stays where it is. */
  function zoom(factor, i, y) {
    const first = clamp(span[0] * factor, MIN_FIRST, MAX_FIRST);
    if (first === span[0]) return;
    const at = timeAt(i, y), by = first / span[0];
    span = spans(first);
    localStorage.setItem(FIRST, String(Math.round(first)));
    move(i, at + (centres[i] - at) * by);
  }

  // ---------- carrying, stretching and drawing blocks ----------
  const colAt = (x, y) => cols.findIndex(c => { const r = c.getBoundingClientRect(); return r.width && x >= r.left && x < r.right && y >= r.top && y < r.bottom; });
  /** Show (or take away) the gap a block would fill. */
  function mark(i, from, to) {
    const text = i == null ? '' : i < 2 ? `${clock(new Date(from))} – ${clock(new Date(to))}` : fmt(new Date(from), { day: 'numeric', month: 'short' });
    if (i != null && (gap?.text !== text || gap.i !== i)) BLEEPS.slot();
    gap = i == null ? null : { i, from, to, text };
    later();
  }
  /** One drag: a column moves on by itself while the pointer waits at its top or bottom. */
  function hand(move_, end) {
    let last = null;
    const creep = setInterval(() => {
      const i = last ? colAt(last.clientX, last.clientY) : -1;
      if (i < 0) return;
      const r = cols[i].getBoundingClientRect(), by = last.clientY < r.top + 32 ? -1 : last.clientY > r.bottom - 32 ? 1 : 0;
      if (by) { move(i, centres[i] + by * span[i] / 48); move_(last); }
    }, 80);
    o.gesture(e => { last = e; move_(e); }, commit => { clearInterval(creep); held = null; mark(null); end(commit); });
  }

  // a block is picked up: it lifts, a gap shows where it will land, and it flies home if there is nowhere
  function take(e, i, node, item) {
    if (e.button !== 0 || item.fixed || !o.onMove || e.target.closest('.log-size')) return;
    e.preventDefault(); e.stopPropagation();
    const sx = e.clientX, sy = e.clientY, length = item.end - item.start, grab = timeAt(i, sy) - item.start;
    let ghost = null, start = null;
    hand(ev => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
        ghost = carry({ host: o.host, pieces: [[node]], x: sx, y: sy }); held = item.id; play('lift');
      }
      ghost.move(ev.clientX, ev.clientY);
      const at = colAt(ev.clientX, ev.clientY);
      if (at < 0) { start = null; return mark(null); }
      if (at < 2) start = near(timeAt(at, ev.clientY) - (at === i ? grab : 0), MOVE[at]);
      else { // far out only the day can be told: it keeps its time
        const was = new Date(item.start);
        start = new Date(timeAt(at, ev.clientY)).setHours(was.getHours(), was.getMinutes(), 0, 0);
      }
      mark(at, start, start + length);
    }, commit => {
      if (!ghost) return;
      letGo = Date.now();
      if (!commit || start == null) { BLEEPS.flyHome(); return void ghost.drop().then(later); }
      play('drop'); ghost.remove();
      o.onMove(item, new Date(start), new Date(start + length), false);
    });
  }

  // the bottom edge of a block is dragged to make it longer or shorter
  function stretch(e, i, item) {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    BLEEPS.resize();
    let to = null;
    hand(ev => {
      to = Math.max(+item.start + HOUR / 4, near(timeAt(i, ev.clientY), MOVE[i]));
      mark(i, +item.start, to);
    }, commit => {
      letGo = Date.now();
      if (commit && to != null) o.onMove(item, item.start, new Date(to), false);
    });
  }

  // drag over empty time to mark it out; a plain click marks one hour
  function sketch(e, i) {
    e.preventDefault();
    const by = DRAW[i], sy = e.clientY, at = y => startOfDay(timeAt(i, y)) + Math.floor((timeAt(i, y) - startOfDay(timeAt(i, y))) / by) * by;
    const a = at(sy);
    let b = a, moved = false;
    const marks = () => (moved ? [Math.min(a, b), Math.max(a, b) + by] : [a, a + HOUR]);
    hand(ev => {
      moved ||= Math.abs(ev.clientY - sy) > 4;
      b = at(ev.clientY);
      if (moved) mark(i, ...marks());
    }, commit => {
      letGo = Date.now();
      if (commit) o.onCreate(...marks().map(t => new Date(t)), false);
    });
  }

  // ---------- the hand: wheel and drag scroll a column, pinch stretches, a press goes there ----------
  const colOf = e => Number(e.target.closest?.('.log-col')?.dataset.col ?? -1);
  sheet.addEventListener('wheel', e => {
    const i = colOf(e);
    if (i < 0) return;
    e.preventDefault();
    if (e.ctrlKey) zoom(Math.exp(clamp(e.deltaY, -40, 40) / 100), i, e.clientY);
    else move(i, centres[i] + (e.deltaY / cols[i].clientHeight) * span[i]);
  }, { passive: false });

  const fingers = new Map();
  let drag = null, apart = 0;
  sheet.addEventListener('pointerdown', e => {
    const i = colOf(e);
    if (i < 0 || e.button || e.target.closest('.log-ev, .log-due')) return;
    // a mouse draws in the two near columns (the wheel moves them); a finger, and the far columns, pan
    if (i < 2 && e.pointerType === 'mouse' && o.onCreate) return sketch(e, i);
    cols[i].setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, e.clientY);
    if (fingers.size === 2) { const [a, b] = [...fingers.values()]; apart = Math.max(24, Math.abs(a - b)); drag = null; return; }
    drag = { i, y: e.clientY, at: centres[i], went: false };
  });
  sheet.addEventListener('pointermove', e => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, e.clientY);
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()], now = Math.max(24, Math.abs(a - b)), i = colOf(e);
      if (i >= 0) zoom(apart / now, i, (a + b) / 2);
      apart = now;
      return;
    }
    if (!drag) return;
    const by = e.clientY - drag.y;
    if (Math.abs(by) > 4) drag.went = true;
    if (drag.went) move(drag.i, drag.at - (by / cols[drag.i].clientHeight) * span[drag.i]);
  });
  const up = e => {
    fingers.delete(e.pointerId);
    const d = drag;
    drag = null;
    if (!d || d.went || e.type === 'pointercancel') return;
    const t = SNAPS[d.i](timeAt(d.i, e.clientY));
    // the nearest column: a press on empty time marks an hour; further out it brings the nearer columns there
    if (!d.i) return o.onCreate?.(new Date(t), new Date(t + HOUR), false);
    play('select');
    for (let i = d.i - 1; i >= 0; i--) centres[i] = t;
    centres = follow(centres, span, d.i);
    later();
  };
  sheet.addEventListener('pointerup', up);
  sheet.addEventListener('pointercancel', up);
  sheet.addEventListener('keydown', e => {
    const i = colOf(e), by = { ArrowUp: -.125, ArrowDown: .125, PageUp: -.75, PageDown: .75 }[e.key];
    if (i < 0 || !by) return;
    e.preventDefault();
    move(i, centres[i] + by * span[i]);
  });
  new ResizeObserver(later).observe(sheet);
  const tick = setInterval(later, 60000);

  return {
    el, goto, draw: later,
    step: n => move(0, centres[0] + n * span[0]),
    /** Where something carried in from outside would land: in the nearest column. */
    slotAt(x, y) {
      const r = cols[0].getBoundingClientRect();
      if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) return null;
      return { date: new Date(SNAPS[0](timeAt(0, y))), allDay: false, min: null, cell: cols[0] };
    },
    destroy() { clearInterval(tick); cancelAnimationFrame(frame); },
  };
}
