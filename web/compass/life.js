// The Life timeline (user's design, 2026-12-31): a life on lines, and nothing else on the screen. A thin line with an
// arrow at each end for every part of the life; on it points (diamond, circle, scallop, star) and hatched stretches, each
// with a tag in its colour joined by a thin leader. Press a line for a moment, drag along it for a stretch: it is drawn
// dark, with its shapes over it and its name written in the tag; the round handle is the app's colour picker.
// Drag a mark to move it in time or to another line, a stretch's end ticks to resize it, a tag to put it somewhere else.
// The wheel moves as on a canvas (../canvas-input.js). On a phone the chart slides sideways and the writing sits at the
// bottom. Game feel: ../game.js. Data: life-data.js.
import { h, icon, menu, toast } from '../ui.js';
import { colorPicker } from '../colorpicker.js';
import { backButton } from './back.js';
import { tune } from '../sound.js';
import { game, late, show, away, build } from '../game.js';
import { textTag } from '../text-tag.js';
import { wheelMove } from '../canvas-input.js';
import { inkOn } from '../shapes.js';
import { COLORS, SHAPE_NAMES, MAX_LANES, LINE_NAMES, liveMoments, snap, dateLabel, rangeFor } from './life-data.js';

const NOW = new Date().getFullYear();
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = 1 / 12;
const BLACK = '#000000';               // what a new moment is, until a colour is picked
const PAD = 28;                       // from a lane's edge to the first and the last year
const LINE = 112, TALL = 192;         // a lane: where its line is, and how tall it is until it needs more
const BELOW = 96;                     // never less room than this under the line
const LOW_LINE = 48, LOW_TALL = 96;   // collapsed: still tall enough to read the line's name
const STEP = 16;                      // a stretch that overlaps another sits this much lower, with a gap between
const CLEAR = 24;                     // and this much more under the one in the hand, clear of its dates
const NEXT = 160;                     // while it plays, from one moment appearing to the next
const SNAP = 20;                      // a frame of anything coming to or going from the chart: snappy (user, 2027-01-02)
/** Play a thing's leaving (.lt-out in compass.css), then take it off. */
function leave(el) {
  if (!el) return;
  el.classList.add('lt-out');
  setTimeout(() => el.remove(), SNAP * 3);
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const parts = year => { const m = Math.round(year * 12); return { y: Math.floor(m / 12), m: ((m % 12) + 12) % 12 }; };
const at = (y, m) => (y * 12 + m) / 12;
const monthName = year => `${MONTHS[parts(year).m]} ${parts(year).y}`;
const ring = (n, r, a) => Array.from({ length: 96 }, (_, i) => { const t = (i / 96) * Math.PI * 2, d = r + a * Math.cos(n * t); return `${(12 + d * Math.sin(t)).toFixed(1)},${(12 - d * Math.cos(t)).toFixed(1)}`; }).join(' ');
const spikes = (n, out, inn) => Array.from({ length: n * 2 }, (_, i) => { const t = (i / (n * 2)) * Math.PI * 2, d = i % 2 ? inn : out; return `${(12 + d * Math.sin(t)).toFixed(1)},${(12 - d * Math.cos(t)).toFixed(1)}`; }).join(' ');
const PATHS = {
  circle: '<circle cx="12" cy="12" r="9.5"/>', dot: '<circle cx="12" cy="12" r="6.5"/>',
  diamond: '<path class="soft" d="M12 3 21 12 12 21 3 12Z"/>', burst: `<polygon points="${ring(12, 10, 0.9)}"/>`,
  star: `<polygon class="soft" points="${spikes(5, 11, 6)}"/>`, blob: `<polygon points="${ring(4, 9.4, 1.5)}"/>`, flower: `<polygon points="${ring(6, 9.4, 1.4)}"/>`,
  hexagon: `<polygon points="${spikes(3, 10.5, 10.5)}"/>`, triangle: '<path class="soft" d="M12 3 21.5 20H2.5Z"/>',
};
const glyph = name => {
  const shape = PATHS[name] || PATHS.circle, rim = shape.includes('class="soft"') ? shape.replace('class="soft"', 'class="rim"') : '';
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${rim}${shape}</svg>`;
};

/** `io`: { data(), born(year), lanes(n), name(line, words), title(words), save(moment), remove(id), back() }. Returns { el, update(), leave(), destroy() }. */
export function createLife(io) {
  const g = game(), { beat, alive } = g;
  let pending = null; // a stretch being marked out, not yet a moment
  let choice = null, view = null, editing = null, arrived = false, busy = false, collapsed = false, say = null;
  const phone = matchMedia('(max-width: 700px)');
  const born = () => io.data().born;
  const end = () => NOW + 1;
  const range = () => view || rangeFor(choice, born(), NOW);
  const find = id => io.data().moments.find(m => m.id === id);
  const lineName = i => io.data().names?.[i] || LINE_NAMES[i] || `Line ${i + 1}`;
  const when = m => (m.to == null ? monthName(m.from) : `${monthName(m.from)} – ${m.to >= end() - 1e-6 ? 'now' : monthName(m.to - MONTH)}`);
  /** The date under a mark: years, or months once those are what the ruler shows. */
  const under = m => (inMonths() ? when(m) : dateLabel(m));
  /** The two dates under a stretch in the hand: "2003-07 / 2004-01". */
  const iso = year => `${parts(year).y}-${String(parts(year).m + 1).padStart(2, '0')}`;
  const pair = m => `${iso(m.from)} / ${m.to >= end() - 1e-6 ? 'now' : iso(m.to - MONTH)}`;
  /** One being written or dragged wears the dark look: shapes, title and handle over it. */
  const active = (node, m) => editing === m.id || node.classList.contains('dragging');
  const SHAPES = ['blob', 'flower', 'burst', 'hexagon', 'star'];
  /** The shapes over a point's title (a stretch is a bar: none). With no `pick` they are only shown, while the hand is busy. */
  const picks = (current, pick) => h('div.lt-picks', { role: 'group', 'aria-label': 'Shape' }, SHAPES.map(key => h(pick ? 'button' : 'i', { ...(pick && { type: 'button', title: SHAPE_NAMES[key], 'aria-label': SHAPE_NAMES[key], on: { click: () => pick(key) } }), 'aria-pressed': String(key === current), html: glyph(key) })));
  const still = m => h('div.lt-say.still', m.to == null ? picks(m.shape) : '', h('span.lt-words', m.text || 'Title here'), h('i.lt-handle'));
  /** The editor's own colour, for where it sits outside its moment (the phone's dock). */
  function tint(color = COLORS[0]) {
    say.el.style.setProperty('--c', color);
    say.el.style.setProperty('--on', inkOn(color));
    document.body.style.setProperty('--lt-caret', inkOn(color)); // the drawn cursor (fields.js) is on the title's colour
    say.el.classList.toggle('plain', color === COLORS[0] || color === BLACK);
  }

  // ---------- the head ----------
  const back = late(backButton(() => io.back()));
  const name = h('input.lt-head', { type: 'text', maxlength: 40, placeholder: 'Untitled', 'aria-label': 'Name of this timeline' });
  name.addEventListener('change', () => { io.title(name.value.trim()); tune('Named'); });
  name.addEventListener('keydown', e => { if (e.key === 'Enter') name.blur(); });
  const title = late(h('h2.tc-title', name));
  const bar = late(h('div.lt-blank'));
  const ZOOMS = [['Whole life', null], ['10 years', 10], ['5 years', 5], ['1 year', 1]];
  const ageButton = h('button.lt-age', { type: 'button', title: 'Change the year you were born', hidden: true, on: { click: () => ask() } });
  document.body.append(ageButton);

  // ---------- the three controls above the ruler ----------
  const foldWord = h('span', 'Collapse');
  const fold = late(h('button.lt-fold', { type: 'button', 'aria-pressed': 'false', on: { click: collapse } }, foldWord, h('i.lt-caret')));
  const star = late(h('button.lt-star', { type: 'button', 'aria-label': 'Play', title: 'Play the timeline', 'aria-pressed': 'false', on: { click: () => playThrough() }, html: `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="${spikes(6, 11, 5.5)}"/></svg>` }));
  const rangeWord = h('span', 'Select Range');
  const pickRange = late(h('button.lt-range', { type: 'button', 'aria-haspopup': 'menu', on: { click: () => menu(pickRange, [
    ...ZOOMS, ['Past 3 years', 3],
  ].map(([label, years]) => ({ label: label + (!view && choice === years ? '  ✓' : ''), run: () => setRange(years) })).concat({ label: 'Custom range…', run: () => { custom.hidden = false; custom.querySelector('input').focus(); } })) } }, rangeWord, h('i.lt-caret')));
  const fields = ['From', 'To'].map(label => h('input', { type: 'text', inputmode: 'numeric', maxlength: 4, 'aria-label': `${label} year`, placeholder: label }));
  const custom = h('form.lt-custom', { hidden: true, on: { submit: e => {
    e.preventDefault();
    const [a, b] = fields.map(f => Number(f.value));
    if (![a, b].every(y => Number.isInteger(y) && y >= born() && y <= NOW)) return toast(`Type two years between ${born()} and ${NOW}.`);
    custom.hidden = true;
    setRange([a, b]);
  } } }, fields, h('button', { type: 'submit' }, 'Show'));
  const tools = h('div.lt-tools', custom, fold, star, pickRange);

  // ---------- the chart ----------
  const today = h('i.lt-now', h('b', 'Today'));
  const axis = late(h('div.lt-axis'));
  const lanes = h('div.lt-lanes');
  const addLine = late(h('button.lt-addline', { type: 'button', 'aria-label': 'Add a line', title: 'Add a line', html: icon('plus', 16), on: { click: addLane } }));
  const wide = h('div.lt-wide', axis, lanes, today);
  const scroll = h('div.lt-scroll', wide);
  const tray = h('div.lt-tray', { hidden: true });
  document.body.append(tray);
  let picker = null;
  function closePicker() {
    if (picker) { picker = null; tray.classList.add('lt-out'); setTimeout(() => { if (!picker) { tray.hidden = true; tray.replaceChildren(); } }, SNAP * 3); }
    say?.el.querySelector('.lt-handle')?.setAttribute('aria-expanded', 'false');
  }
  const dock = h('div.lt-dock');
  const main = h('div.lt-main', h('div.lt-chart', tools, scroll, h('div.lt-under', addLine)));
  const question = h('div.lt-question', { hidden: true });
  const el = h('div.tc.lt', h('header.tc-top', back, title, bar), question, main, dock);

  // ---------- the year you were born: asked once ----------
  function ask() {
    closeEditor();
    const words = g.say('h3', 'What year were you born?');
    const input = h('input', { type: 'text', inputmode: 'numeric', maxlength: 4, 'aria-label': 'The year you were born', placeholder: 'e.g. 1994', value: born() || '' });
    question.replaceChildren(h('form', { on: { submit: e => {
      e.preventDefault();
      const y = Number(input.value);
      if (!Number.isInteger(y) || y < 1900 || y > NOW) return toast(`Type a year between 1900 and ${NOW}.`);
      io.born(y); choice = null; view = null;
      question.hidden = true; main.hidden = false;
      paint(); arrive();
    } } }, words, input, h('button', { type: 'submit' }, 'Start')));
    question.hidden = false; main.hidden = true; ageButton.hidden = true;
    words.enter();
    input.focus({ preventScroll: true });
  }

  // ---------- where things are ----------
  const width = () => lanes.querySelector('.lt-track')?.clientWidth || Math.max(320, wide.clientWidth - 60);
  const plot = () => width() - 2 * PAD;
  const x = year => { const [a, b] = range(); return PAD + ((year - a) / (b - a)) * plot(); };
  const inMonths = () => { const [a, b] = range(); return plot() / ((b - a) * 12) >= 40; };
  const yearAt = (track, clientX) => { const r = track.getBoundingClientRect(), [a, b] = range(); return clamp(snap(a + ((clientX - r.left - PAD) / (r.width - 2 * PAD)) * (b - a)), a, snap(b - MONTH)); };

  // ---------- a moment on its line: leader, mark, tag, date ----------
  const nodes = new Map();

  function make(id, long) {
    const mark = long
      ? h('div.lt-bar', h('i.lt-end.a'), h('i.lt-end.b'))
      : h('div.lt-point');
    mark.classList.add('lt-mark');
    mark.tabIndex = 0;
    mark.setAttribute('role', 'button');
    const node = h(`div.lt-m.fresh.${long ? 'long' : 'short'}`, { 'data-id': id }, mark, textTag('', { padX: 6, padY: 2 }), h('span.lt-when'));
    node.querySelector('.tt').classList.add('lt-tag');
    node.insertAdjacentHTML('afterbegin', '<svg class="lt-lead" width="1" height="1" aria-hidden="true"><path class="l"/><path class="n"/></svg>');
    setTimeout(() => node.classList.remove('fresh'), 600);
    mark.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tune('Open moment'); return open(id); }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return remove(id); }
      const step = e.key === 'ArrowLeft' ? -MONTH : e.key === 'ArrowRight' ? MONTH : 0;
      if (!step) return;
      e.preventDefault();
      const m = find(id);
      if (e.shiftKey && m.to != null) m.to = snap(clamp(m.to + step, m.from + MONTH, end()));
      else shift(m, step);
      io.save(m); paintLanes();
      nodes.get(id)?.querySelector('.lt-mark').focus();
    });
    return node;
  }
  /** Move a moment whole, keeping it inside the life. */
  function shift(m, by) {
    const long = m.to == null ? MONTH : m.to - m.from, from = clamp(snap(m.from + by), born(), snap(end() - long));
    if (m.to != null) m.to = snap(from + long);
    m.from = from;
  }

  /** A moment's colour: on the node, with the words that read on it and the darker edge of it. */
  function colour(node, color) {
    node.classList.toggle('plain', color === COLORS[0]);
    node.classList.toggle('ink', color === BLACK || color === '#2D2D2D'); // black follows the theme (compass.css)
    node.style.setProperty('--c', color);
    node.style.setProperty('--on', inkOn(color));
    node.style.setProperty('--edge', `color-mix(in srgb, ${color} 78%, black)`);
  }

  function dress(node, m) {
    colour(node, m.color || COLORS[0]);
    node.classList.toggle('on', editing === m.id);
    const mark = node.querySelector('.lt-mark');
    if (m.to == null && mark.dataset.shape !== (m.shape || 'circle')) { mark.dataset.shape = m.shape || 'circle'; mark.innerHTML = glyph(mark.dataset.shape); }
    const text = node.querySelector('.tt-text'), words = m.text || 'Untitled';
    if (text.textContent !== words) text.textContent = words;
    const held = active(node, m);
    node.querySelector('.lt-when').textContent = !held ? under(m) : m.to != null ? pair(m) : iso(m.from);
    if (m.to != null) mark.classList.toggle('march', held);
    mark.setAttribute('aria-label', `${words}, ${when(m)}, on ${lineName(m.lane)}. Enter to edit, arrows to move, Delete to remove`);
  }

  const hits = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

  /**
   * Everything on one line, measured from the line itself (up is negative). Stretches that overlap step down; a point on
   * a stretch stands on top of it; each tag takes the nearest free height, above first, unless it was put by hand.
   */
  function layout(row, list) {
    const [a, b] = range(), wideness = width(), ends = [], items = [], taken = [];
    // the one in the hand stays on the line; whatever it runs over drops below (user, 2027-01-02)
    const across = m => { const x0 = x(Math.max(a, m.from)); return [x0, Math.max(x0 + 8, x(Math.min(b, m.to)))]; };
    const meets = ([p, q], [r, t]) => p < t - 1 && r < q - 1;
    const inHand = m => m.id === editing || nodes.get(m.id).classList.contains('dragging');
    const mine = pending && pending.lane === [...lanes.children].indexOf(row) ? pending : list.find(m => m.to != null && inHand(m));
    const hand = mine && across(mine);
    if (hand) ends[0] = [hand];
    for (const m of list.filter(m => m.to != null).sort((p, q) => (q === mine) - (p === mine))) {
      const [x0, x1] = across(m);
      let lane = 0;
      if (m !== mine) {
        while (ends[lane]?.some(other => meets(other, [x0, x1]))) lane++;
        (ends[lane] ||= []).push([x0, x1]);
      }
      const y = lane * STEP + (lane && hand && meets(hand, [x0, x1]) ? CLEAR : 0);
      items.push({ m, x0, x1, ax: (x0 + x1) / 2, y, lane });
    }
    for (const m of list.filter(m => m.to == null)) {
      const ax = x(m.from), over = items.some(i => i.m.to != null && !i.lane && ax >= i.x0 && ax <= i.x1);
      items.push({ m, x0: ax - 10, x1: ax + 10, ax, y: over ? -12 : 0, lane: 0 });
    }
    for (const i of items) { const half = i.m.to == null ? 9 : 4; taken.push({ x0: i.x0, x1: i.x1, y0: i.y - half, y1: i.y + half }); }
    let top = 0, bottom = 0, held_ = false;
    // points first: each is one place in time, while a stretch's tag can stand to one side of its middle
    // (the one being written before all, so that the others keep clear of its shapes and handle)
    for (const i of items.sort((p, q) => (q.m.id === editing) - (p.m.id === editing) || (p.m.to != null) - (q.m.to != null) || p.ax - q.ax)) {
      const node = nodes.get(i.m.id), tag = node.querySelector('.tt'), w = tag.offsetWidth, hgt = tag.offsetHeight;
      const half = i.m.to == null ? 9 : 4, clampX = cx => clamp(cx, w / 2, Math.max(w / 2, wideness - w / 2));
      const boxes = (cx, cy) => {
        const up = cy < i.y, edge = cy + (up ? hgt / 2 : -hgt / 2), mark = i.y + (up ? -half : half);
        const y0 = Math.min(edge, mark), y1 = Math.max(edge, mark) - 1, bend = mark + (up ? -9 : 9);
        // the tag, then its leader: down from the tag and, when it stands to one side, across just before the mark
        return [{ x0: cx - w / 2 - 4, x1: cx + w / 2 + 4, y0: cy - hgt / 2 - 2, y1: cy + hgt / 2 + 2 }, { x0: cx - 1, x1: cx + 1, y0, y1 }, { x0: Math.min(cx, i.ax) - 1, x1: Math.max(cx, i.ax) + 1, y0: bend - 3, y1: bend + 3 }];
      };
      let cx, cy;
      const held = active(node, i.m);
      if (held) { cx = clampX(i.ax); cy = i.y - (i.m.to == null ? 48 : 40); }
      else if (i.m.tag) { cx = clampX(i.ax + i.m.tag[0]); cy = i.m.tag[1]; }
      else {
        // above, straight or with a bend, before below; a stretch that stepped down has its tag below
        const above = (i.lane ? [-56, -82] : [-32, -56, -82, -108]).map(dy => dy + i.y * !i.lane), below = i.lane ? [44, 68, 92, 116] : [36, 60, 84, 108];
        const sides = [0, w / 2 + 8, -w / 2 - 8];
        const spots = (i.lane ? [below, above] : [above, below]).flatMap(levels => sides.flatMap(dx => levels.map(dy => [dx, dy])));
        const free = ([dx, dy]) => { const [t, ...lead] = boxes(clampX(i.ax + dx), dy); return !taken.some(o => hits(t, o)) && !taken.some(o => o.tag && lead.some(l => hits(l, o))); };
        // failing that, a leader may cross a tag, but a tag never lies on a tag
        const found = spots.find(free) || spots.find(([dx, dy]) => !taken.some(o => o.tag && hits(boxes(clampX(i.ax + dx), dy)[0], o)));
        [cx, cy] = found ? [clampX(i.ax + found[0]), found[1]] : [clampX(i.ax), i.lane ? below[0] : above[0]];
      }
      const [box, ...lead] = boxes(cx, cy);
      box.tag = true;
      taken.push(box, ...lead);
      if (held && i.m.id === editing) taken.push({ x0: cx - 96, x1: cx + 96, y0: cy - (i.m.to == null ? 52 : 16), y1: cy - 14, tag: true }, { x0: cx, x1: cx + 112, y0: cy - 16, y1: cy + 16, tag: true }, { x0: i.ax - 72, x1: i.ax + 72, y0: i.y + 14, y1: i.y + 34 });
      const reach = !held ? half : i.m.to == null ? 14 : 8; // how far the mark stands from its line
      Object.assign(i, { node, tag, cx, cy, w, hgt, held, half: reach });
      held_ ||= held;
      top = Math.min(top, held ? i.y - (i.m.to == null ? 112 : 72) : box.y0);
      bottom = Math.max(bottom, box.y1, i.y + half + (i.m.id === editing || held ? 24 : 0));
    }
    const low = collapsed && !held_; // a stretch in the hand needs its room even when folded
    const line = low ? LOW_LINE : Math.max(LINE, 8 - top);
    const tall = low ? LOW_TALL + Math.max(0, ...items.map(i => i.y)) : Math.max(TALL, line + Math.max(BELOW, bottom + 16));
    row.style.height = `${tall}px`;
    row.style.setProperty('--line', `${line}px`);
    for (const i of items) place(i, line);
  }

  function place(i, line) {
    const { node, tag, ax, cx, hgt, half } = i, mark = node.querySelector('.lt-mark'), y = line + i.y;
    const own = node.querySelector('.lt-say:not(.lt-out)');
    const cy = line + i.cy;
    if (i.m.to == null) mark.style.left = `${ax}px`;
    else { mark.style.left = `${i.x0}px`; mark.style.width = `${i.x1 - i.x0}px`; }
    mark.style.top = `${y}px`;
    tag.style.left = `${cx - i.w / 2}px`; tag.style.top = `${cy - hgt / 2}px`;
    const date = node.querySelector('.lt-when');
    date.style.left = `${ax}px`; date.style.top = `${y + half + 8}px`;
    let tall = hgt, across = cx;
    if (own) {
      const w = own.offsetWidth;
      across = clamp(cx, w / 2, Math.max(w / 2, width() - w / 2));
      own.style.left = `${across - w / 2}px`; own.style.top = `${cy - own.offsetHeight / 2}px`;
      tall = own.offsetHeight;
    }
    // the leader: straight down from the tag, and if the tag stands to one side, a short slant just before the mark
    const up = cy < y, s = up ? 1 : -1, from = cy + (s * tall) / 2, to = y - s * (i.m.to == null ? half - 2 : half);
    let d = '';
    if (s * (to - from) > 0) d = Math.abs(across - ax) < 1 || s * (to - from) < 12 ? `M${across} ${from}L${ax} ${to}` : `M${across} ${from}V${to - s * 12}L${ax} ${to - s * 6}V${to}`;
    node.querySelector('.lt-lead .l').setAttribute('d', d);
    // a stretch in the hand carries the point of its leader under the title; otherwise it stands on the bar
    const head = i.held ? `M${across - 5} ${from}L${across + 5} ${from}L${across} ${from + 5}Z` : `M${ax - 3} ${to}L${ax + 3} ${to}L${ax} ${to - s * 5}Z`;
    node.querySelector('.lt-lead .n').setAttribute('d', i.m.to != null && d ? head : '');
  }

  // ---------- the lines ----------
  function laneRow(i) {
    const label = h('input.lt-name', { type: 'text', maxlength: 24, 'aria-label': `Name of line ${i + 1}`, title: 'Rename this line' });
    label.addEventListener('input', () => { label.size = Math.max(1, label.value.length); });
    label.addEventListener('change', () => { io.name(i, label.value.trim()); paintLanes(); });
    label.addEventListener('keydown', e => { if (e.key === 'Enter') label.blur(); });
    const dot = h('button.lt-handle', { type: 'button', 'aria-haspopup': 'menu', 'aria-label': 'This line', title: 'Rename or remove this line', on: { click: () => menu(dot, [
      { label: 'Rename', run: () => { label.focus(); label.select(); } },
      { label: 'Remove line', danger: true, disabled: !removable(i), run: async () => { await away([['wipe', dot.closest('.lt-lane')]]); io.lanes(io.data().lanes - 1); paint(); } },
    ]) } });
    // where a press would put a moment: a dot on the line and its month, which grow in and shrink away
    const ghost = h('span.lt-ghost', { hidden: true }, h('i'), h('b'));
    const unghost = () => { if (!ghost.hidden) ghost.classList.add('out'); };
    ghost.addEventListener('animationend', () => { if (ghost.classList.contains('out')) ghost.hidden = true; });
    const track = h('div.lt-track', { tabindex: 0, 'aria-label': `Line ${i + 1}. Press to add a moment, drag along for a stretch of time` }, h('i.lt-line'), ghost);
    track.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target === track) { e.preventDefault(); create(i, snap(range()[1] - MONTH)); } });
    track.addEventListener('pointerdown', e => press(e, track, i));
    track.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || e.buttons || editing || !(e.target === track || e.target.classList.contains('lt-line'))) return unghost();
      const year = yearAt(track, e.clientX);
      ghost.classList.remove('out'); ghost.hidden = false; ghost.lastChild.textContent = monthName(year); ghost.style.left = `${x(year)}px`;
    });
    track.addEventListener('pointerleave', unghost);
    return h('div.lt-lane', h('div.lt-label', label, dot), track, h('div.lt-squares', { 'aria-hidden': 'true' }, Array.from({ length: 6 }, (_, k) => h('i', { style: `animation-delay:${((i + 1) * (k + 3) % 11) * 320}ms` }))));
  }
  const removable = i => i > 0 && i === io.data().lanes - 1 && !liveMoments(io.data()).some(m => m.lane >= i);

  function paintLanes() {
    const total = io.data().lanes, moments = liveMoments(io.data()), [a, b] = range(), shown = new Set();
    while (lanes.children.length > total) lanes.lastChild.remove();
    while (lanes.children.length < total) { const row = laneRow(lanes.children.length); lanes.append(arrived ? row : late(row)); }
    [...lanes.children].forEach((row, i) => {
      const track = row.querySelector('.lt-track'), label = row.querySelector('.lt-name');
      if (document.activeElement !== label) { label.value = lineName(i); label.size = Math.max(1, label.value.length); }
      const list = moments.filter(m => Math.min(m.lane, total - 1) === i && (m.to == null ? m.from >= a && m.from <= b : m.to > a && m.from < b));
      for (const m of list) {
        let node = nodes.get(m.id);
        if (node && node.classList.contains('long') !== (m.to != null)) { node.remove(); node = null; }
        if (!node) nodes.set(m.id, node = make(m.id, m.to != null));
        dress(node, m);
        if (node.parentNode !== track) track.append(node);
        // moved only if it isn't there already: taking a box out and putting it back loses the cursor in it
        const home = phone.matches ? dock : node;
        if (say && editing === m.id && say.el.parentNode !== home) home.append(say.el);
        shown.add(m.id);
      }
      layout(row, list);
    });
    // one that was removed is seen to go; one only out of the years on show is just not drawn
    for (const [id, node] of nodes) if (!shown.has(id)) { const m = find(id); if (!m || m.gone) leave(node); else node.remove(); nodes.delete(id); }
    addLine.disabled = total >= MAX_LANES;
    el.classList.toggle('drafting', !!editing);
    placeTray();
  }

  /** The years along the top, a tick on each; and where today is. */
  function paintAxis() {
    const [a, b] = range(), months = inMonths(), unit = months ? 12 : 1;
    const room = plot() / ((b - a) * unit), every = Math.max(1, Math.ceil((months ? 36 : 44) / room));
    const marks = [];
    for (let i = Math.ceil(a * unit - 1e-6); i <= b * unit + 1e-6; i++) {
      const jan = months && i % 12 === 0;
      if (i % every && !jan) continue;
      marks.push(h('span', { style: `left:${x(i / unit)}px` }, !months ? String(i) : jan ? String(i / 12) : MONTHS[i % 12]));
    }
    axis.replaceChildren(h('div.lt-years', marks));
    // the faint upright line under each tick, the same in every lane
    const step = (plot() / ((b - a) * unit)) * every, first = x((Math.ceil((a * unit) / every - 1e-6) * every) / unit);
    lanes.style.setProperty('--step', `${step}px`);
    lanes.style.setProperty('--first', `${first}px`);
    lanes.style.setProperty('--last', `${x(b)}px`);
    const d = new Date(), now = NOW + (d - new Date(NOW, 0, 1)) / (new Date(NOW + 1, 0, 1) - new Date(NOW, 0, 1));
    today.hidden = now < a || now > b;
    today.style.setProperty('--x', `${x(now)}px`);
    const custom_ = view || Array.isArray(choice);
    rangeWord.textContent = !custom_ ? 'Select Range' : b - a <= 2 ? `${monthName(a)} – ${monthName(b - MONTH)}` : `${parts(a).y} – ${parts(b - MONTH).y}`;
  }

  function paint() {
    ageButton.replaceChildren(`Age ${NOW - born()} · Are you happy now?`);
    ageButton.hidden = false;
    if (document.activeElement !== name) name.value = io.data().title || '';
    paintLanes(); paintAxis(); paintLanes(); // the second time with the width the first one settled
  }

  // ---------- play: every moment on show appears again, one by one from left to right ----------
  let playing = 0;
  function stopPlay() {
    playing++;
    star.setAttribute('aria-pressed', 'false');
    for (const node of nodes.values()) node.classList.remove('lt-unplayed');
  }
  async function playThrough() {
    if (star.getAttribute('aria-pressed') === 'true') return stopPlay();
    if (busy) return;
    closeEditor();
    const order = liveMoments(io.data()).map(m => nodes.get(m.id)).filter(Boolean); // earliest first, on every line
    if (!order.length) return;
    const mine = ++playing;
    star.setAttribute('aria-pressed', 'true');
    for (const node of order) node.classList.add('lt-unplayed');
    for (const node of order) {
      await new Promise(done => setTimeout(done, NEXT));
      if (mine !== playing || !alive()) return;
      node.classList.add('fresh');
      node.classList.remove('lt-unplayed');
      setTimeout(() => node.classList.remove('fresh'), SNAP * 5);
      node.querySelector('.lt-mark').scrollIntoView({ block: 'nearest', inline: 'nearest' }); // a phone's chart slides along
    }
    stopPlay();
  }

  // ---------- how much of the life is on show ----------
  function setRange(value) {
    if (busy) return;
    stopPlay();
    const [was0, was1] = range();
    choice = value; view = null;
    // zooming in goes to the moment you are on, if there is one
    const m = editing && find(editing);
    if (typeof value === 'number' && m) view = fit(m.from - value / 2, value);
    paintAxis(); paintLanes();
    const [is0, is1] = range();
    if (Math.abs((is1 - is0) - (was1 - was0)) > 1e-6) tune(is1 - is0 < was1 - was0 ? 'Zoom in' : 'Zoom out');
  }
  function fit(from, span) {
    const all = end() - born(), s = clamp(span, Math.min(1, all), all), f = clamp(from, born(), end() - s);
    return [f, f + s];
  }
  function move(from, span) {
    const [a, b] = fit(from, span), [was, to] = range();
    if (Math.abs(a - was) < 1e-6 && Math.abs(b - to) < 1e-6) return;
    view = [a, b]; choice = undefined;
    paintAxis(); paintLanes();
  }
  scroll.addEventListener('wheel', e => {
    if (busy || !born()) return;
    const asks = wheelMove(e), [a, b] = range();
    e.preventDefault();
    if (asks.zoom) {
      const r = (lanes.querySelector('.lt-track') || axis).getBoundingClientRect();
      const k = clamp((e.clientX - r.left - PAD) / (r.width - 2 * PAD), 0, 1), span = (b - a) / asks.zoom;
      return move(a + (b - a) * k - span * k, span);
    }
    scroll.scrollTop += asks.dy;
    if (asks.dx) move(a + (asks.dx / plot()) * (b - a), b - a);
  }, { passive: false });
  scroll.addEventListener('scroll', () => placeTray());

  async function collapse() {
    if (busy) return;
    busy = true; closeEditor(); stopPlay();
    const closing = !collapsed;
    tune('Fold future');
    const gone = closing ? await away([['wipe', [...lanes.querySelectorAll('.lt-tag')]]], SNAP) : null;
    collapsed = closing;
    el.classList.toggle('collapsed', collapsed);
    paintLanes();
    gone?.();
    fold.setAttribute('aria-pressed', String(collapsed));
    foldWord.textContent = collapsed ? 'Expand' : 'Collapse';
    busy = false;
  }

  function addLane() {
    const total = io.data().lanes;
    if (total >= MAX_LANES) return;
    closeEditor();
    io.lanes(total + 1); paint(); tune('New line', 'add');
    const label = lanes.lastChild.querySelector('.lt-name');
    label.focus(); label.select();
  }

  // ---------- making and moving ----------
  function create(lane, from, to = null) {
    const m = { id: `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, lane: Number(lane), from, to, text: '', shape: 'flower', color: BLACK };
    io.save(m);
    tune('New moment', 'add');
    open(m.id);
  }

  function press(e, track, lane) {
    if (e.button !== 0 || busy || e.target.closest('.lt-say')) return;
    stopPlay();
    const node = e.target.closest('.lt-m'), tag = e.target.closest('.lt-tag'), handle = e.target.closest('.lt-end');
    const startX = e.clientX, startY = e.clientY, start = yearAt(track, startX), m = node ? { ...find(node.dataset.id) } : null;
    const side = handle ? (handle.classList.contains('a') ? 'from' : 'to') : null;
    // a finger on an empty line slides the chart; only a tap makes a moment there
    const slides = !m && e.pointerType === 'touch';
    let moved = false, ghost = null, result = null;
    const tagWas = tag ? [tag.offsetLeft + tag.offsetWidth / 2 - x(m.to == null ? m.from : (m.from + m.to) / 2), tag.offsetTop + tag.offsetHeight / 2 - parseFloat(track.closest('.lt-lane').style.getPropertyValue('--line'))] : null;
    track.querySelector('.lt-ghost').hidden = true;
    const drag = ev => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 4) return;
      const first = !moved;
      moved = true;
      if (slides) return;
      if (first) tune(!m || side ? 'Stretch' : 'Pick up moment', m && !side ? 'lift' : null);
      const t = yearAt(track, ev.clientX);
      if (!m) {
        const lo = Math.min(start, t), hi = snap(Math.max(start, t) + MONTH);
        result = [lo, hi];
        if (!ghost) { ghost = h('div.lt-draft.march', h('i.lt-end.a'), h('i.lt-end.b'), h('i.lt-stem'), still({ to: 0 }), h('span.lt-when')); track.append(ghost); el.classList.add('drafting'); }
        ghost.style.left = `${x(lo)}px`; ghost.style.width = `${x(hi) - x(lo)}px`;
        ghost.querySelector('.lt-when').textContent = pair({ from: lo, to: hi });
        pending = { lane, from: lo, to: hi };
        paintLanes();
        return;
      }
      if (tag) {
        result = { ...m, tag: [Math.round(tagWas[0] + ev.clientX - startX), Math.round(tagWas[1] + ev.clientY - startY)] };
        Object.assign(find(m.id), { tag: result.tag });
        return paintLanes();
      }
      const by = snap(t - start);
      result = { ...m };
      if (side === 'from') result.from = clamp(snap(m.from + by), born(), snap(m.to - MONTH));
      else if (side === 'to') result.to = clamp(snap(m.to + by), snap(m.from + MONTH), end());
      else {
        shift(result, by);
        const over = document.elementsFromPoint(ev.clientX, ev.clientY).find(n => n.classList.contains('lt-lane'));
        if (over) result.lane = [...lanes.children].indexOf(over);
      }
      Object.assign(find(m.id), { from: result.from, to: result.to });
      const held = nodes.get(m.id);
      if (held) { held.classList.add('dragging'); if (editing !== m.id && !held.querySelector('.lt-say')) held.append(still(m)); }
      paintLanes();
      // over another line it follows the pointer, and lands there when let go
      nodes.get(m.id).style.translate = result.lane === m.lane ? '' : `0 ${ev.clientY - startY}px`;
    };
    const up = ev => {
      removeEventListener('pointermove', drag); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      ghost?.remove();
      if (pending) { pending = null; paintLanes(); }
      el.classList.toggle('drafting', !!editing);
      if (node) { node.style.translate = ''; node.classList.remove('dragging'); leave(node.querySelector('.lt-say.still')); }
      if (ev.type === 'pointercancel') { if (m) Object.assign(find(m.id), { from: m.from, to: m.to, tag: m.tag }); return paintLanes(); }
      if (!m) {
        if (slides && moved) return;
        if (moved && result) { closeEditor(); return create(lane, ...result); }
        if (editing) { tune('Close moment'); return closeEditor(); }
        return create(lane, start);
      }
      if (!moved || !result) { if (editing !== m.id) tune('Open moment'); return open(m.id); }
      io.save(Object.assign(find(m.id), { lane: result.lane }));
      tune('Put down moment', 'drop');
      paintLanes();
    };
    if (!slides) e.preventDefault();
    addEventListener('pointermove', drag); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }

  // ---------- writing on a moment: its tag is where you write ----------
  /** One left without words is not kept (user, 2026-12-27). */
  const dropEmpty = id => { const m = find(id); if (m && !m.text.trim()) io.remove(id); };

  function open(id) {
    if (editing === id) return say?.text.focus({ preventScroll: true });
    if (editing) closeEditor();
    stopPlay();
    editing = id;
    const m = find(id), [a, b] = range();
    if (m.from > b || (m.to ?? m.from) < a) view = fit(m.from - (b - a) / 2, b - a);
    const long = m.to != null;
    const text = h('input', { type: 'text', maxlength: 160, 'aria-label': 'What happened', placeholder: 'Title here', value: m.text });
    const size = () => { text.size = clamp((text.value || text.placeholder).length, 8, 32); };
    text.addEventListener('input', () => { m.text = text.value; size(); io.save(m); paintLanes(); });
    text.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); tune('Close moment'); closeEditor(); } });
    size();
    const dot = h('button.lt-handle', { type: 'button', 'aria-label': 'Colour', title: 'Colour', 'aria-expanded': 'false', on: { click: () => {
      if (picker) return closePicker();
      // the app's colour picker (colorpicker.js), as it is
      const paintWith = color => { m.color = color; io.save(m); paintLanes(); tint(color); placeTray(); };
      picker = colorPicker({ value: m.color || COLORS[0], presets: COLORS, onInput: paintWith, onCommit: paintWith });
      tray.replaceChildren(picker.el); tray.classList.remove('lt-out'); tray.hidden = false;
      dot.setAttribute('aria-expanded', 'true');
      placeTray();
    } } });
    const shapes = !long && picks(m.shape, key => {
      m.shape = key; io.save(m); tune('Shape'); paintLanes();
      [...shapes.children].forEach((b, k) => b.setAttribute('aria-pressed', String(SHAPES[k] === key)));
    });
    say = { el: h('div.lt-say', shapes || '', text, dot), text };
    tint(m.color);
    paint();
    text.focus({ preventScroll: true });
    nodes.get(id)?.querySelector('.lt-mark').scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function closeEditor() {
    if (!editing) return;
    const id = editing;
    closePicker(); editing = null; leave(say?.el); say = null;
    dropEmpty(id);
    paint();
  }

  /** It goes at once; one with words can be brought back. */
  function remove(id) {
    const was = { ...find(id) };
    if (editing === id) { closePicker(); editing = null; leave(say?.el); say = null; }
    io.remove(id); paint();
    if (was.text) toast('Moment removed', { label: 'Undo', run: () => { io.save({ ...was, gone: false }); paint(); } });
    tune('Delete moment', 'delete');
  }

  /** The picker stands over the shapes, or under the title when there is no room; on a phone it is in the dock. */
  function placeTray() {
    if (tray.hidden || !say) return;
    if (phone.matches) { if (tray.parentNode !== dock) dock.prepend(tray); tray.style.left = tray.style.top = ''; return; }
    if (tray.parentNode !== document.body) document.body.append(tray);
    const r = say.el.getBoundingClientRect(), top = say.el.querySelector('.lt-picks')?.getBoundingClientRect().top || r.top;
    const w = tray.offsetWidth, tall = tray.offsetHeight, above = top - tall - 8;
    tray.style.left = `${clamp(r.left + r.width / 2 - w / 2, 8, Math.max(8, innerWidth - w - 8))}px`;
    tray.style.top = `${above >= 8 ? above : Math.max(8, Math.min(r.bottom + 8, innerHeight - tall - 8))}px`;
  }

  const outside = e => { if (editing && !e.target.closest?.('.lt-say, .lt-tray, .lt-track, .lt-range, .toast, .menu')) { tune('Close moment'); closeEditor(); } };
  const keys = e => {
    if (e.key !== 'Escape' || !el.isConnected || document.querySelector('.menu') || !(editing || !custom.hidden)) return;
    e.preventDefault(); e.stopPropagation();
    if (!custom.hidden) custom.hidden = true; else if (picker) closePicker(); else { tune('Close moment'); closeEditor(); }
  };
  addEventListener('pointerdown', outside);
  addEventListener('keydown', keys, true);

  let seen = 0;
  const watcher = new ResizeObserver(() => { if (born() && scroll.clientWidth !== seen) { seen = scroll.clientWidth; paintLanes(); paintAxis(); paintLanes(); } });
  watcher.observe(scroll);
  document.fonts.ready.then(() => { if (alive() && born()) paintLanes(); });
  g.onEnd(() => { removeEventListener('pointerdown', outside); removeEventListener('keydown', keys, true); watcher.disconnect(); ageButton.remove(); tray.remove(); });

  async function arrive() {
    for (const part of [fold, star, pickRange, axis, ...lanes.children, addLine]) { show(part); await beat(); if (!alive()) return; }
    arrived = true;
    scroll.scrollLeft = scroll.scrollWidth; // where the chart slides (a phone), it opens at today
    build(lanes.querySelectorAll('.lt-mark, .lt-tag'), 0, SNAP);
    g.showOff(el);
  }

  async function start() {
    for (const part of [back, title, bar]) { show(part); await beat(); if (!alive()) return; }
    if (!born()) return ask();
    arrive();
  }

  let started = false;
  return {
    el,
    /** Called once it is on the page, and again whenever the data may have changed elsewhere. */
    update() {
      if (!started) {
        started = true;
        if (born()) paint(); else main.hidden = true;
        start();
        return;
      }
      if (born() && question.hidden && !busy) {
        main.hidden = false; // the data may have come from Drive after the screen did
        if (editing && (!find(editing) || find(editing).gone)) { closePicker(); editing = null; say?.el.remove(); say = null; }
        paint();
      }
    },
    async leave() {
      busy = true;
      closeEditor(); stopPlay();
      el.style.pointerEvents = 'none'; ageButton.hidden = true;
      await away([['shrink', [...lanes.querySelectorAll('.lt-mark, .lt-tag')]]], SNAP);
      await away([['wipe', [back, title, bar]], ['wipe', [fold, star, pickRange, axis, ...lanes.children, addLine, question]]]);
    },
    destroy() { g.destroy(); el.remove(); },
  };
}
