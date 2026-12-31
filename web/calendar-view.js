// The one calendar (user, 2026-12-26): Home's day panel, the Calendar page, a task list's month and the days-off planner
// are all this, so they look and behave alike. It draws what it is given and reports what the hand did; the screen that
// owns it keeps the data. Views: 'day', 'week', 'month', 'list', or any days handed to setDays().
import { h, icon } from './ui.js';
import { carry } from './carry.js';
import { play } from './sound.js';
import { bootIn, bootOut } from './opening.js';
import { BLEEPS } from './bleeps.js';
import { BEAT, still } from './game.js';
import { createLoglines } from './loglines.js';
import { zoomRects } from './zoom-rects.js';

// the orbs' drawings, two frames each, turning all the time: the sun's rays stretch, the moon's stars change, lunch steams
const PIX = body => `<svg viewBox="0 0 14 14" width="14" height="14" fill="currentColor" aria-hidden="true" shape-rendering="crispEdges">${body}</svg>`;
const SUN = '<svg viewBox="0 0 18 18" width="18" height="18" fill="currentColor" aria-hidden="true" shape-rendering="crispEdges"><path d="M7 5h4v1h1v1h1v4h-1v1h-1v1H7v-1H6v-1H5V7h1V6h1z"/><path class="f0" d="M8 0h2v3H8zM8 15h2v3H8zM0 8h3v2H0zM15 8h3v2h-3zM3 3h2v2H3zM13 3h2v2h-2zM3 13h2v2H3zM13 13h2v2h-2z"/><path class="f1" d="M8 1h2v2H8zM8 15h2v2H8zM1 8h2v2H1zM15 8h2v2h-2zM1 1h2v2H1zM3 3h2v2H3zM15 1h2v2h-2zM13 3h2v2h-2zM1 15h2v2H1zM3 13h2v2H3zM15 15h2v2h-2zM13 13h2v2h-2z"/></svg>';
const MOON = PIX('<path d="M5 1h3v1H6v2H5v5h1v1h2v1h4v1h-1v1H9v1H5v-1H3v-1H2V9H1V5h1V3h1V2h2z"/><path class="f0" d="M10 1h2v2h-2z"/><path class="f1" d="M9 5h2v2H9zM12 0h2v2h-2z"/>');

const BOWL = PIX('<path d="M1 7h12v2h-1v2h-1v1H9v1H5v-1H3v-1H2V9H1z"/><path class="f0" d="M4 1h1v2h1v2H5V3H4zM8 1h1v2h1v2H9V3H8z"/><path class="f1" d="M5 1h1v2H5v2H4V3h1zM9 1h1v2H9v2H8V3h1z"/>');

const ZOOM = 'benchroom.kal.hour', MIN_HOUR = 16, MAX_HOUR = 160; // how far the hours can be pinched
const SNAP = 15, HALF = 30, DAY_MIN = 24 * 60;
// when the day starts and ends: a picture of sleep behind the hours, moved by its two orbs. It blocks nothing.
const REST = 'benchroom.kal.rest', WAKE = 6 * 60, SLEEP = 22 * 60;
const LUNCH = 12 * 60, MEAL = 60; // when lunch starts, and how long it is: its orb moves it like the other two
const rests = () => { try { return JSON.parse(localStorage.getItem(REST)) || {}; } catch { return {}; } };
const two = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
const atMin = (day, min) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, min);
const monday = d => addDays(dayStart(d), -((d.getDay() + 6) % 7));
const clock = d => `${two(d.getHours())}:${two(d.getMinutes())}`;
const fmt = (d, o) => d.toLocaleDateString(undefined, o);
const snap = (min, step) => Math.round(min / step) * step;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
/** Dark words on a light block, white on a deep one. */
const inkOn = c => {
  const m = /^#([0-9a-f]{6})$/i.exec(c || ''); if (!m) return '#0F0F0A';
  const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 130 ? '#0F0F0A' : '#FFFFFF';
};

// which blocks share the width: each run of overlapping blocks is split into as many lanes as it needs
function lanes(list) {
  const out = []; let run = [], ends = [], until = 0;
  const close = () => { for (const b of run) b.of = ends.length; run = []; ends = []; };
  for (const b of [...list].sort((a, z) => a.from - z.from || z.to - a.to)) {
    if (run.length && b.from >= until) close();
    let lane = ends.findIndex(e => e <= b.from);
    if (lane < 0) lane = ends.length;
    ends[lane] = b.to; b.lane = lane; until = Math.max(until, b.to);
    run.push(b); out.push(b);
  }
  close();
  return out;
}

/**
 * items(from, to): [{ id, title, start: Date, end: Date, allDay, color, done, running, picked, due, fixed }]
 * Callbacks, all optional: onPick(item), onCreate(start, end, allDay), onMove(item, start, end, allDay), onDay(date).
 * canResize, head (title and arrows), views [[id, label, icon?]] (with an icon the button is only that), title: false (no dates in the head), pickDays (Today
 * opens a little month: press a day, or drag over several, to see just those), extra (nodes for the head), dayHead(date, i) (what the date tag says),
 * onSelect(id | null) and onHover(id | null) (a chosen card wears marching ants),
 * rest(date) -> { wake, sleep, lunch } in minutes and onRest(date, rest) (else kept in this browser), action(item) (a
 * button on a block), shelf {label, empty, items()} (a place for things with no day),
 * pager (px a day is comfortable at): with days handed to setDays(), only whole days show, two at least, and a pair of
 * arrows in the corner moves along them. hour (the hour on top when it opens), min (the narrowest a day may get), Pinching (two fingers, or ctrl+wheel on a trackpad) stretches the hours.
 */
export function createCalendar(o = {}) {
  // how tall an hour is: the day panel on Home asks for shorter ones
  // one stretch for every calendar, kept; a screen that asks for its own height keeps its own
  let HOUR = o.hourHeight || clamp(Number(localStorage.getItem(ZOOM)) || 28, MIN_HOUR, MAX_HOUR);
  let wanted = HOUR; // the stretch asked for; a tall screen draws the hours taller, so the day fills it
  const tall = (hours, less = 0) => `calc(var(--kal-hour) * ${hours}${less ? ` - ${less}px` : ''})`; // follows the pinch by itself
  const grid = h('div.kal-scroll');
  /** Halves from 64 pixels an hour, quarters from 112: labels and fainter lines. */
  function ruled() {
    const step = HOUR >= 112 ? 15 : HOUR >= 64 ? 30 : 0;
    grid.style.setProperty('--kal-hour', `${HOUR}px`);
    grid.style.setProperty('--kal-minor', `${step ? (HOUR * step) / 60 : HOUR}px`);
    if (step) grid.dataset.step = step; else delete grid.dataset.step;
  }
  ruled();
  const title = h('h2.kal-title');
  const tabs = h('div.kal-tabs', { role: 'group', 'aria-label': 'View' });
  const nav = (label, pic, run, text) => h('button.kal-nav' + (pic ? '.ic' : ''), { type: 'button', title: label, 'aria-label': label, on: { click: run } }, pic ? h('span', { html: icon(pic, 14) }) : text);
  const head = o.head ? h('header.kal-head', o.title === false ? null : title, nav('Earlier', 'chevron-left', () => step(-1)), nav('Today', null, e => (o.pickDays ? pick(e.currentTarget) : setDate(new Date())), 'Today'), nav('Later', 'chevron-right', () => step(1)), h('span.kal-space', o.extra?.status || null), tabs, o.extra?.after || null) : null;
  const shelf = o.shelf ? h('div.kal-shelf') : null;
  const el = h('section.kal', head, grid, shelf);
  let view = o.view || 'week', date = new Date(), custom = null, days = [], opened = false, dragging = null, lastClick = 0;
  let leftmost = 0; // with a pager: which of the days is on the left
  let log = null; // the timeline view, made the first time it is asked for
  let chosen = null; // the card that is selected: it wears the marching ants (user, 2026-12-30)
  function select(id) {
    if (id === chosen) return;
    chosen = id;
    for (const [node, item] of mine) node.classList.toggle('march', item.id === id);
    o.onSelect?.(id);
  }
  const inLog = () => view === 'log' && !custom;

  // ---------- which days ----------
  const fits = () => clamp(Math.floor((grid.clientWidth - 56) / (o.pager + 8)), 2, Math.max(2, custom.length));
  const paged = () => !!(o.pager && custom);
  function reckon() {
    if (paged()) {
      const n = fits();
      leftmost = clamp(leftmost, 0, Math.max(0, custom.length - n));
      return custom.slice(leftmost, leftmost + n).map(dayStart);
    }
    if (custom) return custom.map(dayStart);
    if (view === 'day' || view === 'log') return [dayStart(date)];
    if (view === '3day') return Array.from({ length: 3 }, (_, i) => addDays(dayStart(date), i));
    if (view === 'week' || view === 'list') return Array.from({ length: 7 }, (_, i) => addDays(monday(date), i));
    const first = new Date(date.getFullYear(), date.getMonth(), 1), from = monday(first);
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    const n = Math.round((addDays(monday(last), 7) - from) / 86400000);
    return Array.from({ length: n }, (_, i) => addDays(from, i));
  }
  const range = () => ({ from: days[0], to: addDays(days.at(-1), 1) });
  function titleText() {
    if (view === 'month') return fmt(date, { month: 'long', year: 'numeric' });
    if (view === 'day') return fmt(days[0], { weekday: 'long', day: 'numeric', month: 'long' });
    const a = days[0], b = days.at(-1);
    const end = a.getMonth() === b.getMonth() ? String(b.getDate()) : fmt(b, { day: 'numeric', month: 'short' });
    return `${fmt(a, { day: 'numeric', month: 'short' })} – ${end}, ${b.getFullYear()}`;
  }
  function step(n) {
    if (inLog()) return log?.step(n);
    if (custom && o.pickDays) { custom = custom.map(d => addDays(d, n * custom.length)); date = custom[0]; }
    else date = view === 'month' ? new Date(date.getFullYear(), date.getMonth() + n, 1) : addDays(date, n * ({ day: 1, '3day': 3 }[view] || 7));
    paint();
  }
  function setDate(d) { date = new Date(d); if (o.pickDays) custom = null; paint(); if (inLog()) log.goto(date.getHours() || date.getMinutes() ? date : atMin(date, 12 * 60)); } // a bare day: its noon in the middle
  /** With a pager: brings day `i` of setDays() into view. */
  function show(i) { leftmost = i; paint(); }
  function arrow(by) {
    const open = by < 0 ? leftmost > 0 : leftmost + days.length < custom.length, name = by < 0 ? 'Earlier day' : 'Later day';
    return h(`button.kal-page.${by < 0 ? 'prev' : 'next'}`, { type: 'button', title: name, 'aria-label': name, disabled: !open, html: icon(by < 0 ? 'back' : 'right', 14), on: { click: () => { play('tick'); show(leftmost + by); } } });
  }
  function setView(v) { view = v; custom = null; opened = false; o.onView?.(v); paint(); }

  // ---------- drawing ----------
  const mine = new Map();   // block element -> its item
  function block(item, cls) {
    const node = h(`div.kal-ev${cls}`, { role: 'button', tabindex: '0', 'data-id': item.id, title: item.title });
    if (item.color && !item.done && !item.due) { node.style.background = item.color; node.style.color = inkOn(item.color); }
    if (item.color) node.style.setProperty('--c', item.color);
    for (const k of ['done', 'running', 'picked', 'due', 'fixed', 'late']) if (item[k]) node.classList.add(`is-${k}`);
    const act = o.action?.(item);
    if (act) node.append(act);
    if (item.id === chosen) node.classList.add('march');
    mine.set(node, item);
    node.addEventListener('pointerdown', e => take(e, node, item));
    node.addEventListener('click', e => { e.stopPropagation(); if (Date.now() - lastClick > 250) { select(item.id); o.onPick?.(item); } });
    node.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); select(item.id); o.onPick?.(item); } else if (e.key === 'Escape') select(null); });
    node.addEventListener('pointerenter', () => o.onHover?.(item.id));
    node.addEventListener('pointerleave', () => o.onHover?.(null));
    return node;
  }
  // cards carry their name only (user): where they sit says when
  const chip = item => { const c = block(item, '.chip'); c.prepend(h('span', item.title)); return c; };
  const on = (list, day) => { const next = addDays(day, 1); return list.filter(i => i.start < next && (i.end > day || i.start >= day)); };

  function paintGrid(list) {
    const today = dayKey(new Date());
    grid.style.setProperty('--days', days.length);
    grid.style.setProperty('--min', `${o.min || (days.length > 2 ? 96 : 64)}px`);
    // nothing is added to a day as a whole: the striped space only holds what already has a day and no time
    const heads = days.map((d, i) => h('div.kal-dayhead' + (dayKey(d) === today ? '.today' : ''), { 'data-day': i },
      h('div.kal-stripes', on(list, d).filter(x => x.allDay).map(chip)),
      o.dayHead ? h('div.kal-date', o.dayHead(d, i)) : h('button.kal-date', { type: 'button', on: { click: () => (o.onDay ? o.onDay(d) : o.views && (date = d, setView('day'))) } }, `${d.getDate()}-${fmt(d, { weekday: 'short' })}`)));
    // every quarter is written; which show depends on how far apart the hours are (ruled)
    const hours = h('div.kal-hours', Array.from({ length: 95 }, (_, i) => {
      const q = i + 1, m = (q % 4) * 15;
      return h(m ? `span.min${m === 30 ? '.half' : ''}` : 'span', { style: `top:${tall(q / 4)}` }, `${two(Math.floor(q / 4))}:${two(m)}`);
    }));
    const cols = days.map((d, i) => {
      const col = h('div.kal-col', { 'data-day': i, 'aria-label': fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }) });
      const timed = on(list, d).filter(x => !x.allDay).map(item => ({ item, from: Math.max(0, (item.start - d) / 60000), to: Math.min(DAY_MIN, (item.end - d) / 60000) }));
      for (const b of lanes(timed)) {
        const height = Math.max(24, ((b.to - b.from) / 60) * HOUR - 2);
        const node = block(b.item, height < 56 ? '.short' : '');
        node.prepend(h('span', b.item.title));
        node.style.top = tall(b.from / 60); node.style.height = `max(24px, ${tall((b.to - b.from) / 60, 2)})`;
        node.dataset.minutes = b.to - b.from;
        node.style.left = `calc(12px + (100% - 28px) * ${b.lane / b.of})`; node.style.width = `calc((100% - 28px) / ${b.of} - ${b.of > 1 ? 2 : 0}px)`;
        if (o.canResize && !b.item.fixed) for (const edge of ['top', 'bottom']) node.append(h(`i.kal-size.${edge}`, { 'aria-hidden': 'true', on: { pointerdown: e => size(e, node, b.item, edge) } }));
        col.append(node);
      }
      if (dayKey(d) === today) col.append(h('i.kal-now'));
      restful(col, d);
      col.addEventListener('pointerdown', e => draw(e, col, d));
      return col;
    });
    grid.replaceChildren(h('div.kal-inner', h('div.kal-corner', paged() && custom.length > days.length ? [arrow(-1), arrow(1)] : null), heads, hours, cols));
    now();
  }

  /** The night above and below the waking hours, the gap for lunch, the line down the side and the orbs that move them. */
  function restful(col, day) {
    const kept = o.rest?.(day) || rests()[dayKey(day)] || {};
    const rest = { wake: kept.wake ?? WAKE, sleep: kept.sleep ?? SLEEP };
    rest.lunch = clamp(kept.lunch ?? LUNCH, rest.wake + MEAL, rest.sleep - 2 * MEAL);
    const set = () => { for (const k of ['wake', 'sleep', 'lunch']) col.style.setProperty(`--${k}`, rest[k] / 60); };
    const orb = (which, label) => {
      const node = h(`button.kal-orb.${which}`, { type: 'button', role: 'slider', 'aria-label': label });
      const say = () => { const t = clock(atMin(day, rest[which])); node.title = `${label} ${t}`; node.setAttribute('aria-valuenow', rest[which]); node.setAttribute('aria-valuetext', t); };
      const move = to => {
        const [low, high] = { wake: [HALF, rest.lunch - MEAL], lunch: [rest.wake + MEAL, rest.sleep - 2 * MEAL], sleep: [rest.lunch + 2 * MEAL, DAY_MIN] }[which];
        const next = clamp(snap(to, SNAP), low, high);
        if (next === rest[which]) return false;
        rest[which] = next; set(); say(); BLEEPS.slot();
        return true;
      };
      const keep = () => {
        if (o.onRest) return o.onRest(day, { ...rest });
        localStorage.setItem(REST, JSON.stringify({ ...rests(), [dayKey(day)]: rest }));
      };
      node.addEventListener('keydown', e => {
        const by = e.key === 'ArrowDown' ? SNAP : e.key === 'ArrowUp' ? -SNAP : 0;
        if (!by) return;
        e.preventDefault(); e.stopPropagation();
        if (move(rest[which] + by)) keep();
      });
      node.addEventListener('pointerdown', e => {
        if (e.button !== 0 || dragging) return;
        e.preventDefault(); e.stopPropagation();
        const from = rest[which], y = e.clientY, top = grid.scrollTop;
        play('lift');
        gesture(ev => move(from + (((ev.clientY - y) / (grid.currentCSSZoom || 1) + grid.scrollTop - top) / HOUR) * 60), commit => {
          if (!commit) { rest[which] = from; set(); say(); return BLEEPS.flyHome(); }
          play('drop'); if (rest[which] !== from) keep();
        });
      });
      say();
      node.innerHTML = { wake: SUN, sleep: MOON, lunch: BOWL }[which];
      return node;
    };
    set();
    col.append(h('i.kal-rail'), h('i.kal-night.am'), h('i.kal-night.pm'), h('i.kal-awake'), h('i.kal-lunch', 'Lunch'), orb('wake', 'Wake up'), orb('lunch', 'Lunch'), orb('sleep', 'Sleep'));
  }

  function paintMonth(list) {
    const today = dayKey(new Date()), month = date.getMonth(), max = o.max ?? 3;
    grid.replaceChildren(h('div.kal-month',
      days.slice(0, 7).map((d, i) => h('span.kal-wd' + (i > 4 ? '.weekend' : ''), DAY_NAMES[i])),
      days.map(d => {
        const all = on(list, d), shown = all.slice(0, max);
        return h('div.kal-day' + (d.getMonth() !== month ? '.off' : '') + (dayKey(d) === today ? '.today' : '') + (d.getDay() % 6 ? '' : '.weekend'), { 'data-date': dayKey(d), on: { click: e => { if (e.target === e.currentTarget) o.onCreate?.(atMin(d, 9 * 60), atMin(d, 10 * 60), false); } } },
          h('span.kal-n', String(d.getDate())), shown.map(chip),
          all.length > shown.length ? h('button.kal-more', { type: 'button', on: { click: () => (o.onDay ? o.onDay(d) : (date = d, setView('day'))) } }, `+${all.length - shown.length} more`) : null);
      })));
  }

  function paintList(list) {
    const rows = days.flatMap(d => {
      const items = on(list, d).sort((a, b) => a.start - b.start);
      return items.length ? [h('h3.kal-ldate', fmt(d, { weekday: 'long', day: 'numeric', month: 'short' })), ...items.map(item => {
        const row = block(item, '.row');
        row.style.background = ''; row.style.color = '';
        row.prepend(h('b', item.allDay ? 'All day' : `${clock(item.start)} – ${clock(item.end)}`), h('span', item.title));
        return row;
      })] : [];
    });
    grid.replaceChildren(h('div.kal-list', rows.length ? rows : h('p.kal-empty', 'Nothing on the calendar this week.')));
  }

  function paintLog() {
    log ||= createLoglines({ items: (from, to) => o.items?.(from, to) || [], onPick: o.onPick, onCreate: o.onCreate, onMove: o.onMove, canResize: o.canResize, gesture, host: el });
    if (log.el.parentNode !== grid) grid.replaceChildren(log.el);
    log.draw();
  }

  function paintShelf() {
    if (!shelf) return;
    shelf.hidden = view !== 'month';
    const items = o.shelf.items();
    shelf.replaceChildren(h('span.kal-shelf-h', o.shelf.label), h('div', items.length ? items.map(i => { const c = block(i, '.chip'); c.prepend(h('span', i.title)); return c; }) : h('span.kal-empty', o.shelf.empty)));
  }

  function paint() {
    if (dragging) return;
    const x = grid.scrollLeft, y = grid.scrollTop;
    days = reckon();
    title.textContent = titleText();
    tabs.replaceChildren(...(o.views || []).map(([id, text, pic]) => {
      const sel = view === id && !(custom && o.pickDays);
      return h('button.kal-tab' + (sel ? '.on' : '') + (pic ? '.ic' : ''), { type: 'button', 'aria-pressed': String(sel), ...(pic ? { title: text, 'aria-label': text } : {}), on: { click: () => setView(id) } },
        pic ? h('span', { html: icon(pic, 14) }) : text);
    }));
    el.dataset.view = custom ? 'days' : view;
    mine.clear();
    const { from, to } = range(), list = o.items?.(from, to) || [];
    if (inLog()) paintLog();
    else if (view === 'month' && !custom) paintMonth(list);
    else if (view === 'list' && !custom) paintList(list);
    else paintGrid(list);
    paintShelf();
    fit();
    grid.scrollLeft = x; grid.scrollTop = y;
    if (!opened) requestAnimationFrame(() => { if (grid.clientHeight) { opened = true; grid.scrollTop = !custom && (view === 'month' || view === 'list') ? 0 : Math.max(0, (o.hour ?? 0) * HOUR - 12); } });
    o.onRange?.(from, to);
  }
  function now() {
    const d = new Date(), line = grid.querySelector('.kal-now');
    if (line) line.style.top = tall((d.getHours() * 60 + d.getMinutes()) / 60);
  }
  const timer = setInterval(now, 30000);
  const beat = still() ? 0 : setInterval(() => grid.toggleAttribute('data-beat'), 400);

  // ---------- a month to choose days from, under Today: press one, or drag over several ----------
  let pop = null;
  function closePick(now_) {
    if (!pop) return;
    const p = pop; pop = null;
    removeEventListener('keydown', p.key, true); document.removeEventListener('pointerdown', p.down, true); removeEventListener('hashchange', p.gone);
    if (now_ === true) p.el.remove(); else bootOut(p.el).then(() => p.el.remove());
  }
  function pick(anchor) {
    if (pop) return closePick();
    const choose = (a, b) => {
      const from = new Date(`${a}T00:00`), n = Math.min(31, Math.round((new Date(`${b}T00:00`) - from) / 86400000) + 1);
      closePick(); play('select');
      if (inLog()) return setDate(from); // the timeline goes there; it has no days to pick out
      date = from; custom = Array.from({ length: n }, (_, i) => addDays(from, i)); opened = false; paint();
    };
    const month = createMonth({
      month: view === 'month' && !custom ? date : days[0], // the month view starts on last month's Monday
      marks: () => (custom ? { from: dayKey(custom[0]), to: dayKey(custom.at(-1)), tag: dayKey(custom[0]) } : {}),
      onPick: d => choose(d, d), onSpan: choose,
    });
    const box = h('div.kal-pick', { role: 'dialog', 'aria-label': 'Choose days' }, month.el,
      h('button.kal-nav', { type: 'button', on: { click: () => { closePick(); setDate(new Date()); } } }, 'Today'));
    pop = {
      el: box,
      key: e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePick(); anchor.focus(); } },
      down: e => { const path = e.composedPath(); if (!path.includes(box) && !path.includes(anchor)) closePick(); },
      gone: () => closePick(true),
    };
    head.append(box);
    box.style.left = `${anchor.offsetLeft}px`; box.style.top = `${anchor.offsetTop + anchor.offsetHeight + 4}px`;
    addEventListener('keydown', pop.key, true); document.addEventListener('pointerdown', pop.down, true); addEventListener('hashchange', pop.gone);
    play('expand');
    bootIn(box);
  }

  // ---------- pinching the hours closer or further apart ----------
  /** The hours get `next` pixels each, and the time under `y` (a point on the screen) stays where it is. */
  function zoom(next, y) {
    const col = grid.querySelector('.kal-col');
    if (!col) return;
    const to = clamp(next, Math.max(MIN_HOUR, fill()), MAX_HOUR), at = (y - col.getBoundingClientRect().top) / onScreen();
    if (to === HOUR) return;
    const moved = at * (to - HOUR);
    stretch(to);
    wanted = to;
    grid.scrollTop += moved;
    if (!o.hourHeight) localStorage.setItem(ZOOM, String(Math.round(to)));
  }
  function stretch(to) {
    HOUR = to;
    ruled();
    for (const node of grid.querySelectorAll('.kal-col .kal-ev')) node.classList.toggle('short', (Number(node.dataset.minutes) / 60) * HOUR - 2 < 56);
  }
  /** The shortest an hour may be for the whole day to reach the bottom of the screen (user, 2026-12-31). */
  function fill() {
    const col = grid.querySelector('.kal-col');
    if (!col || o.hourHeight || !grid.clientHeight) return 0;
    return Math.min(MAX_HOUR, (grid.clientHeight - (col.parentNode.offsetHeight - col.offsetHeight)) / 24);
  }
  function fit() {
    if (o.hourHeight) return;
    const to = clamp(Math.max(wanted, fill()), MIN_HOUR, MAX_HOUR);
    if (Math.abs(to - HOUR) > .5) stretch(to);
  }
  const tallness = new ResizeObserver(fit);
  tallness.observe(grid);
  grid.addEventListener('wheel', e => { // a trackpad pinch arrives as ctrl+wheel; left alone it would zoom the whole app
    if (!e.ctrlKey || !grid.querySelector('.kal-col')) return;
    e.preventDefault();
    zoom(HOUR * Math.exp(-clamp(e.deltaY, -40, 40) / 100), e.clientY);
  }, { passive: false });
  let pinch = null;
  const apart = t => Math.max(24, Math.abs(t[0].clientY - t[1].clientY), Math.abs(t[0].clientX - t[1].clientX));
  grid.addEventListener('touchstart', e => {
    if (e.touches.length !== 2 || !grid.querySelector('.kal-col')) return;
    dragging?.();
    pinch = { from: apart(e.touches), hour: HOUR };
  }, { passive: true });
  grid.addEventListener('touchmove', e => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    zoom(pinch.hour * apart(e.touches) / pinch.from, (e.touches[0].clientY + e.touches[1].clientY) / 2);
  }, { passive: false });
  for (const type of ['touchend', 'touchcancel']) grid.addEventListener(type, e => { if (e.touches.length < 2) pinch = null; }, { passive: true });

  /** Days picked with setDays() arrive by rolling past the ones before them, so it is plain they can be swiped. */
  async function swipeIn() {
    const real = custom;
    if (!real || still()) return;
    let showing = real;
    for (const back of [12, 8, 5, 3, 2, 1, 0]) {
      if (custom !== showing) return; // something else was asked for meanwhile
      custom = showing = back ? real.map(d => addDays(d, -back)) : real;
      paint();
      if (back) { play('tick'); await new Promise(done => setTimeout(done, BEAT * 2)); }
    }
  }

  // ---------- where the hand is ----------
  const hit = (sel, x, y) => [...el.querySelectorAll(sel)].find(n => { const r = n.getBoundingClientRect(); return x >= r.left && x < r.right && y >= r.top && y < r.bottom; });
  /** The day (and time) under the pointer: { date, allDay, min, cell }, `shelf`, or null off the calendar. */
  function slotAt(x, y, step = HALF) {
    if (inLog()) return log.slotAt(x, y);
    const view_ = grid.getBoundingClientRect();
    if (shelf && !shelf.hidden && hit('.kal-shelf', x, y)) return { shelf: true, cell: shelf.lastChild };
    if (x < view_.left || x >= view_.right || y < view_.top || y >= view_.bottom) return null;
    const day = hit('.kal-day', x, y);
    if (day) return { date: new Date(`${day.dataset.date}T00:00`), allDay: true, month: true, min: null, cell: day };
    if (hit('.kal-dayhead', x, y)) return null; // nothing is dropped on a day as a whole
    for (const col of grid.querySelectorAll('.kal-col')) {
      const r = col.getBoundingClientRect();
      if (x < r.left || x >= r.right) continue;
      const i = Number(col.dataset.day), min = clamp(Math.floor((y - r.top) / onScreen() * 60 / step) * step, 0, DAY_MIN - step);
      return { date: atMin(days[i], min), day: i + (paged() ? leftmost : 0), allDay: false, min, cell: col };
    }
    return null;
  }
  const gap = h('div.kal-slot');
  function showSlot(slot, minutes) {
    el.querySelectorAll('.is-over').forEach(n => n.classList.remove('is-over'));
    if (!slot) return gap.remove();
    if (slot.min == null) { gap.remove(); slot.cell.classList.add('is-over'); return; }
    const to = Math.min(DAY_MIN, slot.min + minutes);
    gap.style.cssText = `top:${(slot.min / 60) * HOUR}px;height:${Math.max(24, ((to - slot.min) / 60) * HOUR - 2)}px`;
    gap.textContent = `${clock(slot.date)} – ${clock(atMin(slot.date, to))}`;
    if (gap.parentNode !== slot.cell) slot.cell.append(gap);
    if (gap.dataset.at !== gap.textContent) { gap.dataset.at = gap.textContent; BLEEPS.slot(); }
  }
  /** For something dragged in from outside: draws where it would land and returns that place. */
  const preview = (x, y, minutes = 60) => { const s = slotAt(x, y); showSlot(s, minutes); return s; };

  // ---------- the hand ----------
  // one gesture at a time: follow the pointer until it lets go or Esc
  function gesture(move, end) {
    let raf = 0, last = null;
    const roll = () => {
      if (last) {
        const r = grid.getBoundingClientRect(), edge = 48;
        const dy = last.clientY < r.top + edge + 56 ? -12 : last.clientY > r.bottom - edge ? 12 : 0;
        const dx = last.clientX < r.left + edge ? -12 : last.clientX > r.right - edge ? 12 : 0;
        if (dy || dx) { grid.scrollTop += dy; grid.scrollLeft += dx; move(last); }
        // a calendar that doesn't scroll itself (a month in a task list) scrolls what holds it
        const out = o.scroller, sdy = out && (last.clientY < out.getBoundingClientRect().top + 72 ? -12 : last.clientY > out.getBoundingClientRect().bottom - 72 ? 12 : 0);
        if (sdy) { out.scrollTop += sdy; move(last); }
      }
      raf = requestAnimationFrame(roll);
    };
    const onMove = e => { last = e; move(e); };
    const stop = commit => {
      removeEventListener('pointermove', onMove, true); removeEventListener('pointerup', up, true);
      removeEventListener('pointercancel', cancel, true); removeEventListener('keydown', key, true);
      cancelAnimationFrame(raf); dragging = null;
      end(commit);
    };
    const up = () => stop(true), cancel = () => stop(false), key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(false); } };
    addEventListener('pointermove', onMove, true); addEventListener('pointerup', up, true);
    addEventListener('pointercancel', cancel, true); addEventListener('keydown', key, true);
    raf = requestAnimationFrame(roll);
    dragging = cancel;
  }

  // a block or chip is picked up: it lifts, a gap shows where it will land, and it flies home if there is nowhere
  function take(e, node, item) {
    if (e.button !== 0 || item.fixed || !o.onMove || dragging || e.target.closest('button, .kal-size')) return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY, timed = !item.allDay && node.closest('.kal-col');
    const minutes = timed ? (item.end - item.start) / 60000 : 60;
    const grab = timed ? sy - node.getBoundingClientRect().top : 0;
    let ghost = null, slot = null;
    gesture(ev => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
        ghost = carry({ host: el, pieces: [[node]], x: sx, y: sy }); node.classList.add('is-held'); play('lift');
      }
      ghost.move(ev.clientX, ev.clientY);
      slot = slotAt(ev.clientX, ev.clientY - grab + (grab ? SNAP * onScreen() / 120 : 0), SNAP);
      showSlot(slot, minutes);
    }, commit => {
      showSlot(null);
      if (!ghost) return;
      lastClick = Date.now();
      const lands = commit && slot && !(slot.shelf && !o.shelf);
      if (lands) play('drop'); else BLEEPS.flyHome();
      if (!lands) return void ghost.drop().then(() => { node.classList.remove('is-held'); paint(); });
      ghost.remove(); node.classList.remove('is-held');
      if (slot.shelf) return o.onMove(item, null, null, true);
      let start, end, allDay = slot.allDay;
      if (slot.month) {   // another day, the same time
        start = atMin(slot.date, item.start.getHours() * 60 + item.start.getMinutes()); allDay = item.allDay;
        end = new Date(+start + (item.end - item.start));
      } else if (slot.allDay) { start = slot.date; end = new Date(+start + 3600000); }
      else { start = slot.date; end = new Date(+start + minutes * 60000); }
      o.onMove(item, start, end, allDay);
    });
  }

  // the top or bottom edge of a block is dragged to change when it starts or ends
  function size(e, node, item, edge) {
    if (e.button !== 0 || dragging) return;
    e.preventDefault(); e.stopPropagation();
    BLEEPS.resize();
    const col = node.parentNode, day = days[Number(col.dataset.day)];
    const from = (item.start - day) / 60000, to = Math.min(DAY_MIN, (item.end - day) / 60000);
    const was = [node.style.top, node.style.height];
    const reading = h('b.kal-reading');
    let next = null;
    node.classList.add('is-sizing'); node.append(reading);
    gesture(ev => {
      const at = snap((ev.clientY - col.getBoundingClientRect().top) / onScreen() * 60, SNAP);
      next = edge === 'top' ? [clamp(at, 0, to - SNAP), to] : [from, clamp(at, from + SNAP, DAY_MIN)];
      node.style.top = `${(next[0] / 60) * HOUR}px`;
      node.style.height = `${Math.max(24, ((next[1] - next[0]) / 60) * HOUR - 2)}px`;
      reading.textContent = `${clock(atMin(day, next[0]))} – ${clock(atMin(day, next[1]))}`;
    }, commit => {
      node.classList.remove('is-sizing'); lastClick = Date.now(); reading.remove();
      if (!commit || !next) { [node.style.top, node.style.height] = was; return; }
      play('drop');
      o.onMove(item, atMin(day, next[0]), atMin(day, next[1]), false);
    });
  }

  /** An hour's height as it is on the screen: a screen may draw the calendar larger or smaller with CSS zoom. */
  function onScreen() { return HOUR * (grid.currentCSSZoom || 1); }

  // drag over empty time to mark it out; a plain click marks one hour
  function draw(e, col, day) {
    if (e.button !== 0 || !o.onCreate || dragging || e.target !== col) return;
    const min = y => clamp(Math.floor((y - col.getBoundingClientRect().top) / onScreen() * 60 / HALF) * HALF, 0, DAY_MIN - HALF);
    const a = min(e.clientY), sx = e.clientX, sy = e.clientY;
    if (e.pointerType === 'touch') {   // a finger scrolls; only a tap marks time
      col.addEventListener('click', ev => { if (ev.target === col && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) make(col, atMin(day, a), atMin(day, a + 60)); }, { once: true });
      return;
    }
    e.preventDefault();
    let b = a, moved = false;
    const marks = () => ({ from: Math.min(a, b), to: moved ? Math.max(a, b) + HALF : a + 60 });
    gesture(ev => {
      b = min(ev.clientY); moved ||= Math.abs(ev.clientY - sy) > 4;
      const m = marks();
      if (moved) showSlot({ min: m.from, date: atMin(day, m.from), cell: col }, m.to - m.from);
    }, commit => {
      showSlot(null); lastClick = Date.now();
      const m = marks();
      if (commit) make(col, atMin(day, m.from), atMin(day, m.to));
    });
  }

  /** A block marked out on the calendar arrives by zoom rectangles, from its column onto itself. */
  function make(col, start, end) {
    const r = col.getBoundingClientRect(), v = grid.getBoundingClientRect(), top = Math.max(r.top, v.top);
    const from = { left: r.left, top, width: r.width, height: Math.min(r.bottom, v.bottom) - top };
    const had = new Set([...mine.values()].map(i => i.id));
    o.onCreate(start, end, false);
    zoomRects(from, [...grid.querySelectorAll('.kal-col .kal-ev')].find(n => !had.has(n.dataset.id)));
  }

  // pressing anywhere on the calendar that isn't a card lets the chosen one go
  grid.addEventListener('pointerdown', e => { if (!e.target.closest('.kal-ev')) select(null); }, true);
  // the striped space beside a date shows only while the pointer is on that day (user, 2026-12-30)
  const over = day => { for (const h_ of grid.querySelectorAll('.kal-dayhead')) h_.classList.toggle('over', h_.dataset.day === day); };
  grid.addEventListener('pointerover', e => over(e.target.closest('.kal-col, .kal-dayhead')?.dataset.day));
  grid.addEventListener('pointerleave', () => over());

  // room for more days, or fewer, as the calendar is widened
  const sized = o.pager && new ResizeObserver(() => { if (custom && grid.clientWidth && fits() !== days.length) paint(); });
  sized?.observe(grid);

  return {
    el, grid, paint, setView, setDate, slotAt, preview, swipeIn, select, show,
    clearPreview: () => showSlot(null),
    setDays(list) { custom = list; paint(); },
    get view() { return view; }, get range() { return range(); },
    destroy() { sized?.disconnect(); tallness.disconnect(); dragging?.(); closePick(true); clearInterval(timer); clearInterval(beat); log?.destroy(); },
  };
}

const DAY_NAMES = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

/**
 * The month (user's design): round arrows either side of the month's name, the five working days, a sliver of space, then
 * the weekend on its own ground; today has a red dot, the chosen (or first) day is a dark tag, and a green trail runs on from it. Every
 * place a day is picked from a month is this.
 *
 * month (a date in the month it opens on), marks(hovered) -> { tag, from, to } as "YYYY-MM-DD" (the tag, and the days the
 * trail covers), onPick(date), onSpan(first, last) (press and drag over several), min (days before it can't be picked),
 * preview (the trail follows the pointer). Returns { el, paint, focus }.
 */
export function createMonth(o) {
  const today = dayKey(new Date()), first = o.month ? new Date(o.month) : new Date();
  let month = new Date(first.getFullYear(), first.getMonth(), 1), hover = null, dragged = null;
  const name = h('b'), grid = h('div.mo-days');
  const turn = n => h('button.mo-nav', { type: 'button', 'aria-label': n < 0 ? 'Previous month' : 'Next month', html: icon(n < 0 ? 'chevron-left' : 'chevron-right', 16), on: { click: () => { month = new Date(month.getFullYear(), month.getMonth() + n, 1); build(); } } });
  const back = turn(-1);
  function paint() {
    const span = dragged && [...dragged].sort();
    const m = span ? { from: span[0], to: span[1], tag: span[0] } : o.marks?.(hover) || {};
    const [lo, hi] = [m.from, m.to].sort();
    for (const c of grid.querySelectorAll('.mo-day')) {
      const d = c.dataset.date, tag = d === m.tag;
      c.classList.toggle('in-trail', !!m.from && !!m.to && !tag && d >= lo && d <= hi);
      c.classList.toggle('is-sel', tag);
      c.classList.toggle('is-before', tag && !!hi && d < hi); // the tag points along the trail
      c.setAttribute('aria-pressed', String(tag || c.classList.contains('in-trail') || d === m.tag));
    }
  }
  function build() {
    name.textContent = fmt(month, { month: 'long', year: 'numeric' });
    back.disabled = !!o.min && dayKey(month) <= o.min;
    const off = (month.getDay() + 6) % 7, count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const col = n => (n % 7 < 5 ? n % 7 + 1 : n % 7 + 2);
    const rows = `grid-row:1 / span ${Math.ceil((off + count) / 7)}`;
    grid.replaceChildren(h('i.mo-week', { style: rows }), h('i.mo-weekend', { style: rows }), ...Array.from({ length: count }, (_, i) => {
      const d = addDays(month, i), key = dayKey(d), n = off + i;
      return h('button.mo-day' + (key === today ? '.is-today' : ''), {
        type: 'button', 'data-date': key, disabled: !!o.min && key < o.min, 'aria-label': fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }),
        style: `grid-column:${col(n)};grid-row:${Math.floor(n / 7) + 1}`,
        on: { click: e => { if (!o.onSpan || !e.detail) o.onPick?.(key); } }, // with dragging, a pointer is handled below
      }, String(i + 1));
    }));
    paint();
  }
  const under = e => { const c = grid.getRootNode().elementFromPoint(e.clientX, e.clientY)?.closest('.mo-day:not(:disabled)'); return c && grid.contains(c) ? c.dataset.date : null; };
  if (o.preview) grid.addEventListener('pointerover', e => { const d = e.target.closest?.('.mo-day:not(:disabled)')?.dataset.date || null; if (d !== hover) { hover = d; paint(); } });
  if (o.preview) grid.addEventListener('pointerleave', () => { hover = null; paint(); });
  if (o.onSpan) grid.addEventListener('pointerdown', e => {
    const a = e.button === 0 && under(e);
    if (!a) return;
    e.preventDefault(); dragged = [a, a]; paint();
    const move = ev => { const to = under(ev); if (to && to !== dragged[1]) { dragged = [a, to]; play('tick'); paint(); } };
    const up = ev => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      const span = [...dragged].sort(); dragged = null;
      if (ev.type === 'pointerup') o.onSpan(...span); else paint();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  const el = h('div.mo',
    h('div.mo-head', back, name, turn(1)),
    h('div.mo-wd', { 'aria-hidden': 'true' }, h('div', DAY_NAMES.slice(0, 5).map(d => h('span', d))), h('div', DAY_NAMES.slice(5).map(d => h('span', d)))),
    grid);
  build();
  return { el, paint, focus: () => (grid.querySelector('.is-sel') || grid.querySelector('.is-today') || grid.querySelector('.mo-day:not(:disabled)'))?.focus({ preventScroll: true }) };
}
