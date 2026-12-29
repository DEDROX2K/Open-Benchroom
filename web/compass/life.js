// The Life timeline (user, 2026-12-27: "redesign it for better UX"): your life left to right, on named lines. A moment
// is a card that says what it is; cards never sit on top of each other (a line grows taller instead), and a stretch of
// time draws its length under its card. Beside the lines is one panel: every moment in order, or the one being written,
// with its dates, how it felt, a picture and its line. Press a line to add one, drag along it for a stretch, drag a card
// to move it. On a phone the panel is the whole screen. Game feel: ../game.js. Data: life-data.js.
import { h, icon, toast, dropdown } from '../ui.js';
import { play as sound } from '../sound.js';
import { game, late, show, away } from '../game.js';
import { ALL_ICONS } from '../icons-all.js';
import { COLORS, FEELINGS, LIGHT, ICONS, MAX_LANES, LINE_NAMES, liveMoments, snap, dateLabel, rangeFor } from './life-data.js';

const NOW = new Date().getFullYear();
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = 1 / 12;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const parts = year => { const m = Math.round(year * 12); return { y: Math.floor(m / 12), m: ((m % 12) + 12) % 12 }; };
const at = (y, m) => (y * 12 + m) / 12;
const monthName = year => `${MONTHS[parts(year).m]} ${parts(year).y}`;
const picture = name => (ALL_ICONS[name = name === 'first-aid' ? 'apple' : name] ? `<svg class="ic lt-pic" data-i="${name}" viewBox="0 0 14 14" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="${ALL_ICONS[name]}"/></svg>` : '');
// ready-made first moments: what happened, and about how old you were
const STARTERS = [['I started school', 5], ['We moved home', 10], ['My first job', 21], ['I met someone', 24], ['Something hard happened', 16]];

/** `io`: { data(), born(year), lanes(n), name(line, words), save(moment), remove(id), back() }. Returns { el, update(), leave(), destroy() }. */
export function createLife(io) {
  const g = game(), { beat, alive } = g;
  let choice = null, view = null, editing = null, arrived = false, busy = false, side = null;
  const born = () => io.data().born;
  const end = () => NOW + 1;
  const range = () => view || rangeFor(choice, born(), NOW);
  const find = id => io.data().moments.find(m => m.id === id);
  const lineName = i => io.data().names?.[i] || LINE_NAMES[i] || `Line ${i + 1}`;
  const age = year => Math.max(0, parts(year).y - born());
  const when = m => (m.to == null ? monthName(m.from) : `${monthName(m.from)} – ${m.to >= end() - 1e-6 ? 'now' : monthName(m.to - MONTH)}`);

  // ---------- the head ----------
  const back = late(h('button.tc-home', { type: 'button', 'aria-label': 'Back to Compass', html: icon('chevron-left', 16), on: { click: () => io.back() } }));
  const title = late(h('h2.tc-title', 'Life Timeline'));
  const count = h('span.lt-count');
  const addButton = h('button.lt-new', { type: 'button', on: { click: () => create(0, snap(end() - 1)) } }, h('span', { html: icon('plus', 16) }), h('span', 'Add a moment'));
  const bar = late(h('div.lt-bar', count, addButton));
  const ageButton = h('button.lt-age', { type: 'button', title: 'Change the year you were born', hidden: true, on: { click: () => ask() } });
  document.body.append(ageButton);

  // ---------- how much of the life is on show ----------
  const ZOOMS = [['Whole life', null], ['10 years', 10], ['5 years', 5], ['1 year', 1]];
  const zooms = ZOOMS.map(([word, years]) => h('button', { type: 'button', on: { click: () => setRange(years) } }, word));
  const prev = h('button.lt-pan', { type: 'button', on: { click: () => pan(-1) } }, h('span', { html: icon('chevron-left', 16) }), h('span', 'Earlier'));
  const next = h('button.lt-pan', { type: 'button', on: { click: () => pan(1) } }, h('span', 'Later'), h('span', { html: icon('chevron-right', 16) }));
  const showing = h('span.lt-showing');
  const addLine = h('button.lt-addline', { type: 'button', on: { click: addLane } }, h('span', { html: icon('plus', 16) }), h('span', 'Add a line'));
  const tools = late(h('div.lt-tools', h('div.lt-zoom', { role: 'group', 'aria-label': 'How much to show' }, zooms), prev, showing, next, addLine));

  const axis = late(h('div.lt-axis'));
  const lanes = h('div.lt-lanes');
  const now = h('i.lt-now');
  const stage = h('div.lt-stage', axis, lanes);
  const panel = late(h('aside.lt-side'));
  const main = h('div.lt-main', tools, h('div.lt-body', stage, panel));
  const question = h('div.lt-question', { hidden: true });
  const el = h('div.tc.lt', h('header.tc-top', back, title, bar), question, main);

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
      buildList(); paint(); arrive();
    } } }, words, input, h('button', { type: 'submit' }, 'Start')));
    question.hidden = false; main.hidden = true; ageButton.hidden = true; addButton.hidden = true;
    words.enter();
    input.focus({ preventScroll: true });
  }

  // ---------- the lines and their cards ----------
  const track = () => lanes.querySelector('.lt-track');
  const width = () => track()?.clientWidth || Math.max(320, stage.clientWidth - 144);
  const x = year => { const [a, b] = range(); return ((year - a) / (b - a)) * width(); };
  const yearAt = (node, clientX) => { const r = node.getBoundingClientRect(), [a, b] = range(); return clamp(snap(a + ((clientX - r.left) / r.width) * (b - a)), a, snap(b - MONTH)); };

  const nodes = new Map();

  function card(id) {
    const node = h('div.lt-card.fresh', { tabindex: 0, role: 'button', 'data-id': id },
      h('span.lt-face', h('i.lt-chip'), h('span.lt-text'), h('span.lt-date')),
      h('span.lt-span', h('i.lt-end.a'), h('i.lt-end.b')));
    setTimeout(() => node.classList.remove('fresh'), 600);
    node.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); return open(id); }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return remove(id); }
      const step = e.key === 'ArrowLeft' ? -MONTH : e.key === 'ArrowRight' ? MONTH : 0;
      if (!step) return;
      e.preventDefault();
      const m = find(id);
      if (e.shiftKey) m.to = snap(Math.max(m.from + MONTH, (m.to ?? m.from + MONTH) + step));
      else shift(m, step);
      io.save(m); paintLanes(); syncPanel();
      nodes.get(id)?.focus();
    });
    return node;
  }
  /** Move a moment whole, keeping it inside the life. */
  function shift(m, by) {
    const long = m.to == null ? MONTH : m.to - m.from, from = clamp(snap(m.from + by), born(), snap(end() - long));
    if (m.to != null) m.to = snap(from + long);
    m.from = from;
  }

  function dress(node, m) {
    const color = m.color || COLORS[0];
    node.classList.toggle('on', editing === m.id);
    node.classList.toggle('long', m.to != null);
    node.classList.toggle('light', LIGHT.includes(color));
    node.style.setProperty('--c', color);
    const chip = node.querySelector('.lt-chip'), look = m.icon || '';
    if (chip.dataset.look !== look) { chip.dataset.look = look; chip.innerHTML = picture(look); }
    node.querySelector('.lt-text').textContent = m.text || 'Untitled';
    node.querySelector('.lt-text').classList.toggle('empty', !m.text);
    node.querySelector('.lt-date').textContent = m.to == null ? monthName(m.from) : when(m);
    node.setAttribute('aria-label', `${m.text || 'Untitled moment'}, ${when(m)}, on ${lineName(m.lane)}. Enter to edit, arrows to move, Delete to remove`);
  }

  /** Put a line's cards where their dates are, on as many rows as it takes for none to cover another. */
  function pack(line, list) {
    const [a, b] = range(), wide = width(), rows = [];
    for (const m of list) {
      const node = nodes.get(m.id);
      node.style.width = '';
      const from = x(Math.max(a, m.from));
      const long = m.to == null ? 0 : Math.max(8, x(Math.min(b, m.to)) - from);
      const size = Math.min(wide, Math.max(node.offsetWidth, long));
      const left = clamp(from, 0, Math.max(0, wide - size)); // near the right edge the card stays inside
      let row = rows.findIndex(edge => edge + 4 <= left);
      if (row < 0) row = rows.length;
      rows[row] = left + size;
      node.style.left = `${left}px`; node.style.width = `${size}px`; node.style.top = `${8 + row * 48}px`;
      const span = node.querySelector('.lt-span');
      span.style.marginLeft = `${from - left}px`; span.style.width = `${long}px`;
    }
    line.style.minHeight = `${Math.max(2, rows.length) * 48 + 8}px`;
  }

  function laneRow(i) {
    const name = h('input.lt-name', { type: 'text', maxlength: 24, 'aria-label': `Name of line ${i + 1}`, title: 'Rename this line' });
    name.addEventListener('change', () => { io.name(i, name.value.trim()); name.value = lineName(i); syncPanel(true); });
    name.addEventListener('keydown', e => { if (e.key === 'Enter') name.blur(); });
    const drop = h('button.lt-drop', { type: 'button', 'aria-label': 'Remove this line', title: 'Remove this line', html: icon('trash', 14), on: { click: async () => { await away([['wipe', drop.closest('.lt-lane')]]); io.lanes(io.data().lanes - 1); paint(); syncPanel(true); } } });
    const ghost = h('span.lt-ghost', { hidden: true });
    const line = h('div.lt-track', ghost);
    line.addEventListener('pointerdown', e => press(e, line, i));
    line.addEventListener('pointermove', e => {
      if (e.target !== line || e.buttons) { if (!e.buttons) ghost.hidden = true; return; }
      const year = yearAt(line, e.clientX);
      ghost.hidden = false; ghost.style.width = '';
      ghost.textContent = `+ ${monthName(year)}`;
      ghost.style.left = `${clamp(x(year), 0, width() - ghost.offsetWidth)}px`;
    });
    line.addEventListener('pointerleave', () => { ghost.hidden = true; });
    return h('div.lt-lane', h('div.lt-label', name, drop), line);
  }

  function paintLanes() {
    const total = io.data().lanes, moments = liveMoments(io.data()), [a, b] = range(), shown = new Set();
    while (lanes.children.length > total) lanes.lastChild.remove();
    while (lanes.children.length < total) { const row = laneRow(lanes.children.length); lanes.append(arrived ? row : late(row)); }
    [...lanes.children].forEach((row, i) => {
      const line = row.querySelector('.lt-track'), name = row.querySelector('.lt-name');
      if (document.activeElement !== name) name.value = lineName(i);
      const list = moments.filter(m => Math.min(m.lane, total - 1) === i && (m.to == null ? m.from >= a && m.from < b : m.to > a && m.from < b));
      for (const m of list) {
        let node = nodes.get(m.id);
        if (!node) nodes.set(m.id, node = card(m.id));
        dress(node, m);
        if (node.parentNode !== line) line.append(node);
        shown.add(m.id);
      }
      pack(line, list);
      row.querySelector('.lt-drop').hidden = !(i >= 2 && i === total - 1 && !moments.some(m => m.lane >= i));
    });
    for (const [id, node] of nodes) if (!shown.has(id)) { node.remove(); nodes.delete(id); }
    addLine.disabled = total >= MAX_LANES;
  }

  /** The years along the top, with how old you were; and where today is. */
  function paintAxis() {
    const [a, b] = range(), wide = width(), months = wide / ((b - a) * 12) >= 40;
    const unit = months ? 12 : 1, room = wide / ((b - a) * unit), every = Math.max(1, Math.ceil((months ? 40 : 56) / room));
    const marks = [];
    for (let i = Math.ceil(a * unit - 1e-6); i < b * unit - 1e-6; i++) {
      const jan = months && i % 12 === 0;
      if (i % every && !jan) continue;
      const year = i / unit;
      marks.push(h('span', { style: `left:${x(year)}px` }, h('b', !months ? String(i) : jan ? String(year) : MONTHS[i % 12]), h('small', !months || jan ? `age ${age(year)}` : '')));
    }
    axis.replaceChildren(h('div.lt-years', marks));
    const today = NOW + new Date().getMonth() / 12;
    now.hidden = today < a || today >= b;
    now.style.left = `${x(today)}px`;
    axis.firstChild.append(now);
    prev.disabled = a <= born() + 1e-6;
    next.disabled = b >= end() - 1e-6;
    showing.textContent = b - a <= 2 ? `${monthName(a)} – ${monthName(b - MONTH)}` : `${parts(a).y} – ${parts(b - MONTH).y}`;
    zooms.forEach((button, i) => button.setAttribute('aria-pressed', String(!view && choice === ZOOMS[i][1])));
  }

  function paint() {
    const moments = liveMoments(io.data());
    ageButton.replaceChildren(`Age ${NOW - born()} · Are you happy now?`);
    ageButton.hidden = false; addButton.hidden = false;
    count.textContent = moments.length === 1 ? '1 moment' : `${moments.length} moments`;
    paintLanes(); paintAxis(); paintLanes(); // the second time with the width the first one settled
  }

  // ---------- zoom and slide ----------
  function setRange(years) {
    if (busy) return;
    choice = years; view = null;
    // zooming in goes to the moment you are on, if there is one
    const m = editing && find(editing);
    if (years && m) view = fit(m.from - years / 2, years);
    paintAxis(); paintLanes();
  }
  function fit(from, span) {
    const all = end() - born(), s = clamp(snap(span), Math.min(1, all), all), f = clamp(snap(from), born(), end() - s);
    return [f, f + s];
  }
  function move(from, span) {
    const [a, b] = fit(from, span), [was, to] = range();
    if (Math.abs(a - was) < 1e-6 && Math.abs(b - to) < 1e-6) return;
    view = [a, b]; choice = undefined;
    paintAxis(); paintLanes();
    sound('select');
  }
  function pan(dir) {
    const [a, b] = range(), span = b - a, step = span <= 2 ? Math.max(MONTH, snap(span / 6)) : Math.max(1, Math.round(span / 6));
    move(a + dir * step, span);
  }
  // one step for each notch of the wheel; over the lines it scrolls them instead when there are more than fit
  let rolled = 0, last = 0;
  stage.addEventListener('wheel', e => {
    if (busy || !born()) return;
    const sideways = e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY);
    if (!sideways && !e.ctrlKey && !axis.contains(e.target) && lanes.scrollHeight > lanes.clientHeight) return;
    e.preventDefault();
    rolled += sideways ? e.deltaX || e.deltaY : e.deltaY;
    if (Math.abs(rolled) < 40 || performance.now() - last < 80) return;
    const dir = Math.sign(rolled);
    rolled = 0; last = performance.now();
    if (sideways) return pan(dir);
    const r = (track() || axis).getBoundingClientRect(), [a, b] = range();
    const k = clamp((e.clientX - r.left) / r.width, 0, 1), span = (b - a) * (dir > 0 ? 1.4 : 1 / 1.4);
    move(a + (b - a) * k - span * k, span);
  }, { passive: false });

  function addLane() {
    const total = io.data().lanes;
    if (total >= MAX_LANES) return;
    io.lanes(total + 1); paint(); syncPanel(true);
    const name = lanes.lastChild.querySelector('.lt-name');
    name.focus(); name.select();
  }

  // ---------- making and moving ----------
  function create(lane, from, to = null, text = '') {
    const m = { id: `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, lane: Number(lane), from, to, text, shape: 'blob', color: COLORS[0] };
    io.save(m);
    sound('add');
    open(m.id);
  }

  function press(e, line, lane) {
    if (e.button !== 0 || busy) return;
    const node = e.target.closest('.lt-card');
    const startX = e.clientX, start = yearAt(line, startX), m = node ? { ...find(node.dataset.id) } : null;
    const handle = e.target.closest('.lt-end'), end_ = handle ? (handle.classList.contains('a') ? 'from' : 'to') : null;
    let moved = false, ghost = null, result = null;
    line.querySelector('.lt-ghost').hidden = true;
    const drag = ev => {
      if (!moved && Math.abs(ev.clientX - startX) < 4 && !(m && Math.abs(ev.clientY - e.clientY) >= 4)) return;
      moved = true;
      const t = yearAt(line, ev.clientX);
      if (!m) {
        ghost ||= line.appendChild(h('span.lt-ghost.wide'));
        const lo = Math.min(start, t), hi = Math.max(start, t) + MONTH;
        ghost.style.left = `${x(lo)}px`; ghost.style.width = `${x(hi) - x(lo)}px`;
        ghost.textContent = `${monthName(lo)} – ${monthName(hi - MONTH)}`;
        result = [snap(lo), snap(hi)];
        return;
      }
      const by = snap(t - start);
      result = { ...m };
      if (end_ === 'from') result.from = clamp(snap(m.from + by), born(), snap(m.to - MONTH));
      else if (end_ === 'to') result.to = clamp(snap(m.to + by), snap(m.from + MONTH), end());
      else {
        shift(result, by);
        const over = document.elementsFromPoint(ev.clientX, ev.clientY).find(n => n.classList.contains('lt-lane'));
        if (over) result.lane = [...lanes.children].indexOf(over);
      }
      node.classList.add('held');
      node.style.left = `${clamp(x(result.from), 0, width() - node.offsetWidth)}px`;
      node.style.translate = `0 ${ev.clientY - e.clientY}px`;
      if (end_) node.querySelector('.lt-span').style.width = `${x(result.to) - x(result.from)}px`;
      node.querySelector('.lt-date').textContent = result.to == null ? monthName(result.from) : when(result);
    };
    const up = ev => {
      removeEventListener('pointermove', drag); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      ghost?.remove();
      if (node) { node.classList.remove('held'); node.style.translate = ''; }
      if (ev.type === 'pointercancel') return paintLanes();
      if (!m) {
        if (moved && result) return create(lane, ...result);
        if (editing) return closeEditor();
        return create(lane, start);
      }
      if (!moved) return open(m.id);
      io.save(Object.assign(find(m.id), { from: result.from, to: result.to, lane: result.lane }));
      sound('drop');
      paintLanes(); syncPanel();
    };
    e.preventDefault();
    addEventListener('pointermove', drag); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }

  // ---------- the panel: every moment in order, or the one you are writing ----------
  /** One left without words is not kept (user, 2026-12-27). */
  const dropEmpty = id => { const m = find(id); if (m && !m.text.trim()) io.remove(id); };
  function open(id) {
    if (editing && editing !== id) dropEmpty(editing);
    editing = id;
    const m = find(id);
    // one that is off to the side is brought into view
    const [a, b] = range();
    if (m.from >= b || (m.to ?? m.from) < a) view = fit(m.from - (b - a) / 2, b - a);
    buildEditor(m);
    paint();
    side.text.focus({ preventScroll: true });
  }

  function closeEditor() {
    if (!editing) return;
    dropEmpty(editing);
    editing = null; side = null;
    buildList(); paint();
  }

  /** It goes at once; one with words can be brought back. */
  function remove(id) {
    const was = { ...find(id) };
    if (editing === id) { editing = null; side = null; }
    io.remove(id); buildList(); paint();
    if (was.text) toast('Moment removed', { label: 'Undo', run: () => { io.save({ ...was, gone: false }); buildList(); paint(); } });
    sound('delete');
  }

  function buildList() {
    if (!born()) return;
    const moments = liveMoments(io.data());
    const rows = moments.map(m => h('button.lt-row', { type: 'button', style: `--c:${m.color || COLORS[0]}`, on: { click: () => open(m.id) } },
      h('span.lt-when', h('b', dateLabel(m)), h('small', `age ${age(m.from)}`)), h('i.lt-chip', { html: picture(m.icon) }),
      h('span.lt-what', h(`span${m.text ? '' : '.empty'}`, m.text || 'Untitled'), h('small', lineName(m.lane)))));
    const starters = STARTERS.filter(([text, years]) => born() + years <= NOW && !moments.some(m => m.text === text));
    panel.replaceChildren(
      h('h3', moments.length ? 'Your moments' : 'Start your story'),
      h('p.lt-help', ...(moments.length ? ['Press one to change it.', h('span.lt-wide', ' On the lines: press to add, drag along for a stretch, drag a card to move it.')] : [h('span.lt-wide', 'Press a line where something happened, or start '), h('span.lt-narrow', 'Start '), 'with one of these and fix the date.'])),
      h('div.lt-list', rows, moments.length < 3 ? starters.map(([text, years]) => h('button.lt-starter', { type: 'button', on: { click: () => create(0, born() + years, null, text) } }, h('span', { html: icon('plus', 16) }), h('span', text))) : null));
  }

  /** A date as a month to pick and a year to type. */
  function dateField(label, value, set) {
    const month = dropdown({ options: MONTHS.map((word, i) => ({ value: String(i), label: word })), value: String(parts(value()).m), onChange: v => set(at(parts(value()).y, Number(v))) });
    month.setAttribute('aria-label', `${label}: month`);
    const year = h('input.lt-year', { type: 'text', inputmode: 'numeric', maxlength: 4, 'aria-label': `${label}: year` });
    year.addEventListener('change', () => {
      const y = Number(year.value);
      if (!Number.isInteger(y) || y < born() || y > NOW) { toast(`Type a year between ${born()} and ${NOW}.`); year.value = parts(value()).y; return; }
      set(at(y, parts(value()).m));
    });
    year.addEventListener('keydown', e => { if (e.key === 'Enter') year.blur(); });
    return { el: h('div.lt-date-row', h('span.lt-key', label), month, year), sync: () => { month.value = String(parts(value()).m); if (document.activeElement !== year) year.value = parts(value()).y; } };
  }

  function buildEditor(m) {
    const change = patch => { Object.assign(m, patch); io.save(m); paint(); syncPanel(); };
    const text = h('input.lt-title', { type: 'text', maxlength: 160, 'aria-label': 'What happened', placeholder: 'What happened?', value: m.text });
    text.addEventListener('input', () => { m.text = text.value; io.save(m); paintLanes(); });
    text.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); closeEditor(); } });

    const from = dateField(m.to == null ? 'When' : 'From', () => m.from, value => {
      const start = clamp(value, born(), snap(end() - MONTH));
      change({ from: start, to: m.to == null ? null : Math.max(m.to, snap(start + MONTH)) });
    });
    const until = dateField('Until', () => (m.to ?? m.from + MONTH) - MONTH, value => change({ to: clamp(snap(value + MONTH), snap(m.from + MONTH), end()) }));
    const long = h('button.lt-long', { type: 'button', on: { click: () => { change({ to: m.to == null ? clamp(snap(m.from + 1), snap(m.from + MONTH), end()) : null }); buildEditor(m); } } }, h('i'), h('span', 'It lasted a while'));
    long.setAttribute('aria-pressed', String(m.to != null));
    const toNow = h('button.lt-tonow', { type: 'button', on: { click: () => change({ to: end() }) } }, 'Still going');

    const feelings = FEELINGS.map(([color, word]) => h('button', { type: 'button', style: `--c:${color}`, 'data-color': color, on: { click: () => change({ color }) } }, h('i'), h('span', word)));
    const pictures = ['', ...ICONS].map(name => h('button', { type: 'button', 'data-icon': name, title: name ? name.replace('-', ' ') : 'No picture', 'aria-label': name ? name.replace('-', ' ') : 'No picture', html: name ? picture(name) : icon('x', 16), on: { click: () => change({ icon: name }) } }));
    const lines = h('div.lt-lines');

    panel.replaceChildren(
      h('div.lt-top', h('button.lt-back', { type: 'button', on: { click: closeEditor } }, h('span', { html: icon('chevron-left', 16) }), h('span', 'All moments'))),
      h('div.lt-form', text, from.el, long, m.to == null ? null : until.el, m.to == null ? null : toNow,
        h('span.lt-key', 'How it felt'), h('div.lt-feels', feelings),
        h('span.lt-key', 'On which line'), lines,
        h('span.lt-key', 'Picture'), h('div.lt-pics', pictures)),
      h('div.lt-acts', h('button.lt-done', { type: 'button', on: { click: closeEditor } }, 'Done'), h('button.lt-delete', { type: 'button', on: { click: () => remove(m.id) } }, h('span', { html: icon('trash', 14) }), h('span', 'Delete'))));

    side = { id: m.id, text, sync(rebuild) {
      from.sync(); until.sync();
      for (const b of feelings) b.setAttribute('aria-pressed', String(b.dataset.color === (m.color || COLORS[0])));
      for (const b of pictures) b.setAttribute('aria-pressed', String(b.dataset.icon === (m.icon || '')));
      if (rebuild || lines.children.length !== io.data().lanes) lines.replaceChildren(...Array.from({ length: io.data().lanes }, (_, i) => h('button', { type: 'button', on: { click: () => change({ lane: i }) } }, lineName(i))));
      [...lines.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === m.lane)));
    } };
    side.sync(true);
  }
  const syncPanel = rebuild => { if (side) side.sync(rebuild); else buildList(); };

  const keys = e => {
    if (e.key !== 'Escape' || !el.isConnected || !editing || document.querySelector('.menu')) return;
    e.preventDefault(); e.stopPropagation();
    closeEditor();
  };
  addEventListener('keydown', keys, true);

  let seen = 0;
  const watcher = new ResizeObserver(() => { if (born() && stage.clientWidth !== seen) { seen = stage.clientWidth; paintLanes(); paintAxis(); paintLanes(); } });
  watcher.observe(stage);
  g.onEnd(() => { removeEventListener('keydown', keys, true); watcher.disconnect(); ageButton.remove(); });

  async function arrive() {
    for (const part of [tools, axis, ...lanes.children, panel]) { show(part); await beat(); if (!alive()) return; }
    arrived = true;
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
        if (born()) { buildList(); paint(); } else { main.hidden = true; addButton.hidden = true; }
        start();
        return;
      }
      if (born() && question.hidden && !busy) {
        if (editing && (!find(editing) || find(editing).gone)) { editing = null; side = null; }
        if (!side) buildList(); else side.sync(true);
        paint();
      }
    },
    async leave() {
      busy = true;
      el.style.pointerEvents = 'none'; ageButton.hidden = true;
      await away([['wipe', [back, title, bar]], ['wipe', [tools, axis, ...lanes.children, panel, question]], ['shrink', [...lanes.querySelectorAll('.lt-card')]]]);
    },
    destroy() { g.destroy(); el.remove(); },
  };
}
