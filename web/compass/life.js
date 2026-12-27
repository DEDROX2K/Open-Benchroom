// The Life timeline (user's pictures, 2026-12-25): a life on lines. Click a line for a moment, drag along it for a stretch
// of time; each has words, a shape and a colour. Point at one to read it, drag it to move it, drag a stretch's ends to
// change how long it was. Scroll over the lines to zoom, down to months; Collapse folds the white space away. Game feel: ../game.js. Data: life-data.js.
import { h, icon, menu, toast } from '../ui.js';
import { play as sound } from '../sound.js';
import { game, late, show, away } from '../game.js';
import { ALL_ICONS } from '../icons-all.js';
import { COLORS, LIGHT, SHAPE_NAMES, ICONS, MAX_LANES, liveMoments, snap, dateLabel, rangeFor } from './life-data.js';

const NOW = new Date().getFullYear();
const ring = (n, r, a) => Array.from({ length: 72 }, (_, i) => { const t = (i / 72) * Math.PI * 2, d = r + a * Math.cos(n * t); return `${(12 + d * Math.sin(t)).toFixed(1)},${(12 - d * Math.cos(t)).toFixed(1)}`; }).join(' ');
const spikes = (n, out, inn) => Array.from({ length: n * 2 }, (_, i) => { const t = (i / (n * 2)) * Math.PI * 2, d = i % 2 ? inn : out; return `${(12 + d * Math.sin(t)).toFixed(1)},${(12 - d * Math.cos(t)).toFixed(1)}`; }).join(' ');
const PATHS = {
  blob: `<polygon points="${ring(4, 9.6, 1.6)}"/>`, flower: `<polygon points="${ring(6, 9.6, 1.4)}"/>`, burst: `<polygon points="${spikes(13, 11.5, 8.6)}"/>`,
  hexagon: `<polygon points="${spikes(3, 11, 11)}"/>`, star: `<polygon points="${spikes(5, 11.8, 5.4)}"/>`, circle: '<circle cx="12" cy="12" r="10.5"/>',
  triangle: '<path d="M12 2 23 21a1 1 0 0 1-1 1.5H2A1 1 0 0 1 1 21Z"/>',
};
// where a picture sits inside each shape: [x, y, scale] of its 14×14 drawing
const SEAT = { triangle: [6.8, 9.8, 0.75], star: [7.8, 8.3, 0.6] };
const picture = name => (ALL_ICONS[name] ? `<svg class="lt-pic" viewBox="0 0 14 14" aria-hidden="true"><path d="${ALL_ICONS[name]}"/></svg>` : '');
function shape(name, pic) {
  const [x, y, k] = SEAT[name] || [6, 6, 0.86];
  const inside = ALL_ICONS[pic] ? `<g class="lt-icon" transform="translate(${x} ${y}) scale(${k})"><path d="${ALL_ICONS[pic]}"/></g>` : '';
  return `<svg class="lt-shape" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name] || PATHS.circle}${inside}</svg>`;
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthOf = year => { const m = Math.round(year * 12); return [MONTHS[((m % 12) + 12) % 12], Math.floor(m / 12)]; };
const monthName = year => monthOf(year).join(' ');

/** `io`: { data(), born(year), lanes(n), save(moment), remove(id), back() }. Returns { el, update(), leave(), destroy() }. */
export function createLife(io) {
  const g = game(), { beat, alive } = g;
  let choice = null, collapsed = false, editing = null, arrived = false, busy = false;
  const born = () => io.data().born;
  let view = null; // [from, to] while zoomed; otherwise the picked range
  const range = () => view || rangeFor(choice, born(), NOW);
  const inMonths = () => { const [a, b] = range(); return (axis.clientWidth - 80) / ((b - a) * 12) >= 16; };
  const label = m => (!inMonths() ? dateLabel(m) : m.to == null ? monthName(m.from) : `${monthName(m.from)} – ${monthName(m.to - 1 / 12)}`);
  const find = id => io.data().moments.find(m => m.id === id);

  const back = late(h('button.tc-home', { type: 'button', 'aria-label': 'Back to Compass', html: icon('chevron-left', 16), on: { click: () => io.back() } }));
  const title = late(h('h2.tc-title', 'Life Timeline'));
  const bar = late(h('div.lt-bar'));
  const pixels = h('div.tc-pixels', { 'aria-hidden': 'true' }, Array.from({ length: 24 }, (_, i) => h('i' + ('110011001100001100110011'[i] === '1' ? '' : '.no'), { style: `animation-delay:${(i * 7 % 11) * 320}ms` })));
  const age = h('button.lt-age', { type: 'button', title: 'Change the year you were born', hidden: true, on: { click: () => ask() } });
  document.body.append(age);

  const foldWord = h('span', 'Collapse');
  const fold = late(h('button.lt-fold', { type: 'button', 'aria-pressed': 'false', on: { click: collapse } }, foldWord, h('i.lt-caret')));
  const star = late(h('button.lt-star', { type: 'button', 'aria-label': 'Coming later', title: 'Coming later', html: shape('flower') }));
  const rangeWord = h('span', 'Select Range');
  const pickRange = late(h('button.lt-range', { type: 'button', 'aria-haspopup': 'menu', on: { click: () => menu(pickRange, [
    ['All my life', null, 'Select Range'], ['Past 3 years', 3], ['Past 5 years', 5], ['Past 10 years', 10],
  ].map(([label, value, word]) => ({ label: label + (choice === value ? '  ✓' : ''), run: () => setRange(value, word || label) })).concat({ label: 'Custom range…', run: () => { custom.hidden = false; custom.querySelector('input').focus(); } })) } }, rangeWord, h('i.lt-caret')));
  const years = ['From', 'To'].map(label => h('input', { type: 'text', inputmode: 'numeric', maxlength: 4, 'aria-label': `${label} year`, placeholder: label }));
  const custom = h('form.lt-custom', { hidden: true, on: { submit: e => {
    e.preventDefault();
    const [a, b] = years.map(x => Number(x.value));
    if (![a, b].every(y => Number.isInteger(y) && y >= born() && y <= NOW)) return toast(`Type two years between ${born()} and ${NOW}.`);
    custom.hidden = true;
    setRange([a, b], `${Math.min(a, b)} – ${Math.max(a, b)}`);
  } } }, years, h('button', { type: 'submit' }, 'Show'));

  const axis = late(h('div.lt-axis'));
  const lanes = h('div.lt-lanes');
  const pop = h('div.lt-pop', { hidden: true });
  const board = h('div.lt-board', lanes, pop);
  const shift = (dir, label) => h(`button.lt-shift.${dir < 0 ? 'prev' : 'next'}`, { type: 'button', 'aria-label': label, title: label, on: { click: () => pan(dir) } });
  const prev = shift(-1, 'Earlier'), next = shift(1, 'Later');
  const scroll = h('div.lt-scroll', h('div.lt-wide', axis, board));
  const more = late(h('button.lt-add', { type: 'button', 'aria-label': 'Add a line', title: 'Add a line', html: icon('plus', 16), on: { click: addLane } }));
  const hint = late(h('p.lt-hint', 'Click a line to mark a moment. Drag along it for a stretch of time. Scroll to zoom in to months.'));
  const main = h('div.lt-main', h('div.lt-tools', custom, fold, star, pickRange), h('div.lt-frame', prev, scroll, next), h('div.lt-under', more, hint));
  const question = h('div.lt-question', { hidden: true });
  const el = h('div.tc.lt', h('header.tc-top', back, title, bar, pixels), question, main);

  // ---------- the year you were born: asked once ----------
  function ask() {
    close();
    const words = g.say('h3', 'What year were you born?');
    const input = h('input', { type: 'text', inputmode: 'numeric', maxlength: 4, 'aria-label': 'The year you were born', placeholder: 'e.g. 1994', value: born() || '' });
    question.replaceChildren(h('form', { on: { submit: e => {
      e.preventDefault();
      const y = Number(input.value);
      if (!Number.isInteger(y) || y < 1900 || y > NOW) return toast(`Type a year between 1900 and ${NOW}.`);
      io.born(y); choice = null; view = null; rangeWord.textContent = 'Select Range';
      question.hidden = true; main.hidden = false;
      paint(); arrive();
    } } }, words, input, h('button', { type: 'submit' }, 'Start')));
    question.hidden = false; main.hidden = true; age.hidden = true;
    words.enter();
    input.focus({ preventScroll: true });
  }

  // ---------- drawing ----------
  const pct = year => { const [a, b] = range(); return ((year - a) / (b - a)) * 100; };
  const yearAt = (lane, x) => { const r = lane.getBoundingClientRect(), [a, b] = range(); return snap(clamp(a + ((x - r.left) / r.width) * (b - a), a, b)); };

  const nodes = new Map();
  const clear = () => { for (const node of nodes.values()) node.remove(); nodes.clear(); };

  function make(id, period) {
    const node = h(`div.lt-mark.${period ? 'period' : 'point'}.fresh`, { tabindex: 0, role: 'button', 'data-id': id },
      period ? [h('i.lt-end.a'), h('span.lt-words'), h('i.lt-end.b')] : h('span.lt-glyph'), h('span.lt-year'), h('span.lt-bubble'));
    setTimeout(() => node.classList.remove('fresh'), 600);
    node.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(id); }
      const step = e.key === 'ArrowLeft' ? -1 / 12 : e.key === 'ArrowRight' ? 1 / 12 : 0;
      if (!step) return;
      e.preventDefault();
      const moved = find(id);
      if (e.shiftKey) moved.to = snap(Math.max(moved.from + 1 / 12, (moved.to ?? moved.from) + step));
      else { moved.from = snap(moved.from + step); if (moved.to != null) moved.to = snap(moved.to + step); }
      io.save(moved); paintLanes();
      nodes.get(id)?.focus();
    });
    return node;
  }

  function mark(m) {
    const [a, b] = range(), period = m.to != null;
    if (period ? m.to < a || m.from > b : m.from < a || m.from > b) return null;
    let node = nodes.get(m.id);
    if (node && node.classList.contains('period') !== period) { node.remove(); node = null; }
    if (!node) nodes.set(m.id, node = make(m.id, period));
    const color = m.color || COLORS[0], words = m.text || '';
    node.classList.toggle('open', editing === m.id);
    node.classList.toggle('light', LIGHT.includes(color));
    node.classList.toggle('plain', color === COLORS[0]);
    node.classList.remove('held');
    node.style.setProperty('--c', color);
    node.style.removeProperty('--drop');
    node.setAttribute('aria-label', `${words || 'Unnamed moment'}, ${label(m)}. Enter to edit, arrows to move`);
    if (period) {
      const left = pct(Math.max(a, m.from));
      node.style.left = `${left}%`; node.style.width = `${pct(Math.min(b, m.to)) - left}%`;
      node.querySelector('.lt-words').textContent = words;
    } else {
      node.style.left = `${pct(m.from)}%`;
      const glyph = node.firstChild, look = `${m.shape}/${m.icon || ''}`;
      if (glyph.dataset.look !== look) { glyph.dataset.look = look; glyph.innerHTML = shape(m.shape, m.icon); }
    }
    node.querySelector('.lt-year').textContent = label(m);
    const bubble = node.querySelector('.lt-bubble');
    bubble.textContent = words; bubble.hidden = !words;
    return node;
  }

  function paintLanes() {
    const count = io.data().lanes, moments = liveMoments(io.data()), shown = new Set();
    while (lanes.children.length > count) lanes.lastChild.remove();
    while (lanes.children.length < count) {
      const i = lanes.children.length, line = h('div.lt-line');
      const lane = h('div.lt-lane', { 'data-lane': i }, h('i.lt-cap'), line);
      line.addEventListener('pointerdown', e => press(e, lane, line));
      line.addEventListener('click', e => tap(e, line));
      lanes.append(arrived ? lane : late(lane));
    }
    paintTicks();
    [...lanes.children].forEach((lane, i) => {
      const line = lane.querySelector('.lt-line');
      let busyLane = false;
      for (const m of moments) {
        if (Math.min(m.lane, count - 1) !== i) continue;
        const node = mark(m);
        if (!node) continue;
        shown.add(m.id);
        if (m.id === editing) busyLane = true;
        if (node.parentNode !== line) line.append(node);
      }
      lane.classList.toggle('editing', busyLane);
    });
    for (const [id, node] of nodes) if (!shown.has(id)) { node.remove(); nodes.delete(id); }
    [...lanes.children].forEach((lane, i) => {
      lane.querySelector('.lt-drop')?.remove();
      if (i >= 2 && i === count - 1 && !lane.lastChild.children.length) lane.append(h('button.lt-drop', { type: 'button', 'aria-label': 'Remove this line', title: 'Remove this line', html: icon('trash', 14), on: { click: async () => { await away([['wipe', lane]]); io.lanes(count - 1); paintLanes(); } } }));
    });
    more.disabled = count >= MAX_LANES;
    crowd();
  }

  /** Words that would sit on top of each other wait until they are pointed at. */
  function crowd() {
    for (const lane of lanes.children) {
      const width = lane.lastChild.clientWidth;
      let edge = -Infinity;
      for (const node of [...lane.lastChild.querySelectorAll('.lt-mark.point')].sort((x, y) => parseFloat(x.style.left) - parseFloat(y.style.left))) {
        const words = node.querySelector('.lt-bubble');
        if (words.hidden) continue;
        const x = (parseFloat(node.style.left) / 100) * width, half = words.offsetWidth / 2;
        const clash = x - half < edge + 8;
        node.classList.toggle('crowded', clash);
        if (!clash) edge = x + half;
      }
    }
  }

  /** The faint ticks along each line: one a year, or one a month once zoomed far enough. */
  function paintTicks() {
    const [a, b] = range(), width = lanes.querySelector('.lt-line')?.clientWidth || axis.clientWidth - 80 || 800;
    const unit = inMonths() ? 1 / 12 : 1;
    lanes.style.setProperty('--year', `${(width * unit) / (b - a)}px`);
    lanes.style.setProperty('--off', `${((Math.ceil(a / unit - 1e-6) * unit - a) / (b - a)) * width}px`);
  }
  function paintAxis() {
    const [a, b] = range(), width = axis.clientWidth - 80 || 800;
    const months = inMonths(), unit = months ? 12 : 1, room = width / ((b - a) * unit);
    const every = months ? (room >= 44 ? 1 : room >= 22 ? 2 : 3) : Math.max(1, Math.ceil(48 / room));
    const spans = [];
    for (let i = Math.ceil(a * unit - 1e-6); i < b * unit - 1e-6; i++) {
      const jan = months && i % 12 === 0;
      const word = !months ? (i % every === 0 ? String(i) : '') : jan ? String(i / 12) : (i % 12) % every === 0 ? MONTHS[i % 12] : '';
      spans.push(h(`span${jan ? '.yr' : ''}`, { style: `left:${pct(i / unit)}%` }, word));
    }
    axis.replaceChildren(h('div.lt-years', spans));
    prev.disabled = a <= born() + 1e-6;
    next.disabled = b >= NOW + 1 - 1e-6;
  }

  function paint() {
    age.replaceChildren(`Age ${NOW - born()} · Are you happy now?`);
    age.hidden = false;
    paintAxis(); paintLanes();
  }

  // ---------- range and collapse ----------
  async function setRange(value, word) {
    if (busy) return;
    busy = true; close();
    const gone = await away([['shrink', [...lanes.querySelectorAll('.lt-mark')]], ['wipe', axis]]);
    choice = value; view = null; rangeWord.textContent = word;
    clear(); paint(); gone(); busy = false;
  }
  // Zoom and slide: any stretch from one year to the whole life, its ends on whole months.
  function show_(a, b) {
    const all = NOW + 1 - born(), span = clamp(snap(b - a), Math.min(1, all), all), from = clamp(snap(a), born(), NOW + 1 - span);
    const [was, to] = range();
    if (Math.abs(from - was) < 1e-6 && Math.abs(from + span - to) < 1e-6) return;
    close(true);
    choice = null;
    view = span >= all - 1e-6 ? null : [from, from + span];
    const end = from + span - 1 / 12;
    rangeWord.textContent = !view ? 'Select Range' : span <= 2 ? `${monthName(from)} – ${monthName(end)}` : `${monthOf(from)[1]} – ${monthOf(end)[1]}`;
    paintAxis(); paintLanes();
    sound('select');
  }
  function pan(dir) {
    const [a, b] = range(), span = b - a, step = span <= 2 ? Math.max(1 / 12, snap(span / 6)) : 1;
    show_(a + dir * step, b + dir * step);
  }
  // one step for each notch of the wheel (a trackpad's trickle is added up), at most one a frame of the old machine
  let rolled = 0, last = 0;
  function wheel(e) {
    if (busy || !born()) return;
    e.preventDefault();
    const sideways = e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY);
    rolled += sideways ? e.deltaX || e.deltaY : e.deltaY;
    if (Math.abs(rolled) < 40 || performance.now() - last < 80) return;
    const dir = Math.sign(rolled);
    rolled = 0; last = performance.now();
    if (sideways) return pan(dir);
    // the year under the pointer stays under it
    const r = (lanes.querySelector('.lt-line') || axis).getBoundingClientRect(), [a, b] = range();
    const at = clamp((e.clientX - r.left) / r.width, 0, 1), span = (b - a) * (dir > 0 ? 1.4 : 1 / 1.4);
    const from = a + (b - a) * at - span * at;
    show_(from, from + span);
  }
  scroll.addEventListener('wheel', wheel, { passive: false });
  async function collapse() {
    if (busy) return;
    busy = true; close();
    const closing = !collapsed;
    const gone = closing ? await away([['wipe', [...lanes.querySelectorAll('.lt-bubble, .lt-words')]]]) : null;
    collapsed = closing;
    el.classList.toggle('collapsed', collapsed);
    gone?.();
    fold.setAttribute('aria-pressed', String(collapsed));
    foldWord.textContent = collapsed ? 'Expand' : 'Collapse';
    crowd(); busy = false;
  }
  function addLane() {
    const count = io.data().lanes;
    if (count >= MAX_LANES) return;
    close();
    io.lanes(count + 1); paintLanes();
  }

  // ---------- making and moving ----------
  function create(lane, from, to = null) {
    const m = { id: `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, lane: Number(lane), from, to, text: '', shape: 'blob', color: COLORS[0] };
    io.save(m);
    sound('add');
    open(m.id, true);
  }

  let swallow = false;
  function tap(e, line) {
    if (swallow) { swallow = false; return; }
    if (e.target !== line) return;
    if (editing) return close();
    create(line.parentNode.dataset.lane, yearAt(line, e.clientX));
  }

  function press(e, lane, line) {
    if (e.button !== 0 || busy) return;
    const node = e.target.closest('.lt-mark');
    if (!node && editing) return;
    const startX = e.clientX, start = yearAt(line, startX), m = node ? { ...find(node.dataset.id) } : null;
    const end = e.target.closest('.lt-end'), side = end ? (end.classList.contains('a') ? 'from' : 'to') : null;
    let moved = false, ghost = null, result = null;
    const move = ev => {
      if (!moved && Math.abs(ev.clientX - startX) < 4) return;
      moved = true;
      const t = yearAt(line, ev.clientX);
      if (!m) {
        ghost ||= line.appendChild(h('div.lt-ghost'));
        const lo = Math.min(start, t), hi = Math.max(start, t);
        ghost.style.left = `${pct(lo)}%`; ghost.style.width = `${pct(hi) - pct(lo)}%`;
        result = [lo, Math.max(hi, lo + 1 / 12)];
        return;
      }
      const by = snap(t - start), over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.lt-lane');
      result = { ...m };
      if (side === 'from') result.from = snap(Math.min(m.from + by, m.to - 1 / 12));
      else if (side === 'to') result.to = snap(Math.max(m.to + by, m.from + 1 / 12));
      else { result.from = snap(m.from + by); if (m.to != null) result.to = snap(m.to + by); if (over) result.lane = Number(over.dataset.lane); }
      const [a, b] = range(), live = node, left = pct(Math.max(a, result.from));
      live.classList.add('held');
      live.style.left = `${left}%`;
      if (result.to != null) live.style.width = `${pct(Math.min(b, result.to)) - left}%`;
      live.style.setProperty('--drop', `${(result.lane - m.lane) * lane.offsetHeight}px`);
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      ghost?.remove();
      swallow = moved || !!node;
      setTimeout(() => { swallow = false; });
      if (!m) { if (moved && result) create(lane.dataset.lane, ...result); return; }
      if (!moved) return open(m.id);
      io.save(Object.assign(find(m.id), { from: result.from, to: result.to, lane: result.lane }));
      sound('drop');
      close(); paintLanes();
    };
    e.preventDefault();
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }

  // ---------- writing on a moment: in the white space above its line, with a stem down to it ----------
  function open(id) {
    if (editing && editing !== id) close(true);
    editing = id;
    const m = find(id);
    const input = h('input', { type: 'text', maxlength: 160, 'aria-label': 'What happened', placeholder: 'What happened…', value: m.text });
    input.addEventListener('input', () => { m.text = input.value; io.save(m); paintLanes(); place(); });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); close(); } });
    const set = patch => { Object.assign(m, patch); io.save(m); paintLanes(); dress(); };
    const pressable = (key, value, label, html, click) => h('button', { type: 'button', [`data-${key}`]: value, title: label, 'aria-label': label, html, on: { click } });
    // one tray above the words: the shapes, or the pictures, or the colours
    let tray = 'shapes';
    const swap = to => { tray = tray === to ? 'shapes' : to; dress(); };
    const more = h('button.lt-more', { type: 'button', title: 'Add an icon', 'aria-label': 'Add an icon', html: picture('smile'), on: { click: () => swap('pics') } });
    const trays = {
      shapes: h('div.lt-shapes', { role: 'group', 'aria-label': 'Shape' }, Object.entries(SHAPE_NAMES).map(([key, label]) => pressable('shape', key, label, shape(key), () => set({ shape: key }))), more),
      pics: h('div.lt-pics', { role: 'group', 'aria-label': 'Icon' }, pressable('icon', '', 'No icon', icon('x', 16), () => { tray = 'shapes'; set({ icon: '' }); }), ICONS.map(n => pressable('icon', n, n.replace('-', ' '), picture(n), () => { tray = 'shapes'; set({ icon: n }); }))),
      colors: h('div.lt-swatches', { role: 'group', 'aria-label': 'Colour' }, COLORS.map((c, i) => h('button', { type: 'button', 'data-color': c, 'aria-label': `Colour ${i + 1}`, style: `--c:${c}`, on: { click: () => { tray = 'shapes'; set({ color: c }); } } }))),
    };
    const dot = h('button.lt-dot', { type: 'button', 'aria-label': 'Colour', title: 'Colour', on: { click: () => swap('colors') } });
    function dress() {
      for (const [name, row] of Object.entries(trays)) row.hidden = name !== tray || (name !== 'colors' && m.to != null);
      for (const b of trays.shapes.querySelectorAll('[data-shape]')) b.setAttribute('aria-pressed', String(b.dataset.shape === m.shape));
      for (const b of trays.pics.children) b.setAttribute('aria-pressed', String(b.dataset.icon === (m.icon || '')));
      for (const b of trays.colors.children) b.setAttribute('aria-pressed', String(b.dataset.color === m.color));
      dot.style.setProperty('--c', m.color);
      place();
    }
    pop.replaceChildren(...Object.values(trays), h('div.lt-say', input, dot));
    pop.hidden = false;
    pop.style.animation = 'none'; pop.getBoundingClientRect(); pop.style.animation = '';
    paintLanes();
    dress();
    input.focus({ preventScroll: true });
    // on a narrow screen, bring the moment into view with its words
    nodes.get(id)?.scrollIntoView({ block: 'nearest', inline: 'center' });
    place();
  }

  /** Stand the editor above its moment, inside what can be seen, and run the stem down to it. */
  function place() {
    const node = nodes.get(editing);
    if (!node || pop.hidden) return;
    const b = board.getBoundingClientRect(), v = scroll.getBoundingClientRect(), r = node.getBoundingClientRect();
    const mid = r.left + r.width / 2 - b.left, cy = r.top + r.height / 2 - b.top;
    const min = Math.max(8, v.left - b.left + 8), max = Math.min(b.width, v.right - b.left) - pop.offsetWidth - 8;
    const left = clamp(mid - pop.offsetWidth / 2, min, Math.max(min, max)), top = cy - 40 - pop.offsetHeight;
    pop.style.left = `${left}px`; pop.style.top = `${top}px`;
    pop.style.setProperty('--stem', `${clamp(mid - left, 8, pop.offsetWidth - 8)}px`);
    pop.style.setProperty('--drop-to', `${Math.max(0, r.top - b.top - (top + pop.offsetHeight))}px`);
  }

  /** Put the editor away. A moment with nothing written is kept too: it is a mark you made. */
  function close(quiet) {
    if (!editing) return;
    editing = null;
    if (quiet) { pop.hidden = true; return; }
    paintLanes();
    away([['wipe', pop]]).then(undo => { if (!editing) pop.hidden = true; undo(); });
  }
  /** Escape takes the moment you are on away; one with words can be brought back. */
  function remove(id) {
    const was = { ...find(id) };
    editing = null; pop.hidden = true;
    io.remove(id); paintLanes();
    if (was.text) toast('Moment removed', { label: 'Undo', run: () => { io.save({ ...was, gone: false }); paintLanes(); } });
    else sound('delete');
  }
  const outside = e => { if (editing && !e.target.closest?.('.lt-pop, .lt-mark, .lt-line, .toast, .menu')) close(); };
  const keys = e => {
    if (e.key !== 'Escape' || !el.isConnected || document.querySelector('.menu') || !(editing || !custom.hidden)) return;
    e.preventDefault(); e.stopPropagation();
    if (!custom.hidden) custom.hidden = true; else remove(editing);
  };
  addEventListener('pointerdown', outside);
  addEventListener('keydown', keys, true);

  let width = 0;
  const watcher = new ResizeObserver(() => { if (born() && board.clientWidth !== width) { width = board.clientWidth; paintAxis(); paintTicks(); crowd(); place(); } });
  watcher.observe(board);
  g.onEnd(() => { removeEventListener('pointerdown', outside); removeEventListener('keydown', keys, true); watcher.disconnect(); age.remove(); });

  async function arrive() {
    for (const part of [axis, ...lanes.children]) { show(part); await beat(); if (!alive()) return; }
    arrived = true;
    for (const part of [fold, star, pickRange]) { show(part); await beat(); if (!alive()) return; }
    show(more); show(hint);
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
      if (born() && question.hidden && !busy) paint();
    },
    async leave() {
      el.style.pointerEvents = 'none'; close(true); age.hidden = true;
      await away([['wipe', [back, title, bar]], ['wipe', [axis, ...lanes.children, question]], ['shrink', [fold, star, pickRange, more, ...lanes.querySelectorAll('.lt-mark')]]]);
    },
    destroy() { g.destroy(); el.remove(); },
  };
}
