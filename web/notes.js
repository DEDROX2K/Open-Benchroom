// Quick notes (user's design, 2026-12-29): a wall of note cards on a ball. It is drawn flat at rest and close up, rounds
// into a globe as it moves or when seen from further off, coasts after you let go, a step at a
// time (user, 2026-12-30), and goes round for ever once there are enough notes. A note is written in the one writing box, over the wall.
import { h, icon, toast } from './ui.js';
import { play } from './sound.js';
import { build } from './game.js';
import { buzz } from './haptics.js';
import { mountWriter } from './writer.js';
import { wheelMove } from './canvas-input.js';
import { loadNotes, saveNotes, flushNotes } from './notes-store.js';
import { stack, tiles, unlens, ballFor, inkOn, isColour, WIDE, GAP } from './notes-model.js';
import { colorPicker } from './colorpicker.js';
import { PALETTE } from './workbench-model.js';
import { createGlobe } from './notes-globe.js';
import { drawCard } from './notes-card.js';

const NEAR = 1, FAR = 0.62, STEP = 24, BEATS = 3, BEAT_MS = 180; // the wall moves STEP pixels at a time, and settles in three
const snap = v => Math.round(v / STEP) * STEP;
const BEND = 0.3; // how much of a full ball it ever curves (user, 2026-12-30: 70% less)
const when = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const id = () => `q_${crypto.randomUUID()}`;

export async function renderNotes(root, host, fresh) {
  document.title = 'Quick notes — Benchroom';
  const all = await loadNotes();
  const live = () => all.filter(n => !n.deleted);
  const canvas = h('canvas.nt-canvas', { 'aria-hidden': 'true' }), empty = h('p.nt-empty', 'No notes yet. Press + to write one.');
  // the same notes as real buttons, for the keyboard and screen readers: the picture on the canvas is silent to both
  const keys = h('div.vh');
  const probe = h('div.nt-probe', { 'aria-hidden': 'true' }, h('span'), h('h2'));
  const add = h('button.nt-tool.nt-new', { type: 'button', title: 'New note', 'aria-label': 'New note', html: icon('plus', 14), on: { click: () => write() } });
  const zoomBtn = h('button.nt-tool', { type: 'button', on: { click: () => { goal = zoom > (NEAR + FAR) / 2 ? FAR : NEAR; paintZoom(); run(); } } });
  const wall = h('div.nt-wall', { 'aria-label': 'Your quick notes' }, canvas, empty, keys);
  const page = h('div.screen.nt-screen', probe, wall, h('div.nt-bar', { role: 'toolbar', 'aria-label': 'Notes' }, add, zoomBtn));
  root.append(page);

  const globe = createGlobe(canvas), flat = globe ? null : canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cards = [], shape = stack([]), look = null, back = [0, 0, 0];
  let panX = 0, panY = 0, vx = 0, vy = 0, zoom = NEAR, goal = NEAR, k = 0, frame = 0, last = 0, pushed = 0, sheet = null, placed = false;
  let held = false, click = null, wheeled = 0; // click: the short, hard settle onto a card

  const halves = () => ({ halfW: wall.clientWidth / 2, halfH: wall.clientHeight / 2 });
  /** How round it should be now: a globe while moving, a gentle one from far off, flat close up and at rest. */
  const roundness = () => (still ? 0 : Math.max(Math.min(1, Math.hypot(vx, vy) / 500), held || pushed > performance.now() ? 1 : 0, zoom < (NEAR + FAR) / 2 ? 0.55 : 0));

  // While it moves it is drawn a step at a time, each with a tick and a touch, as a card carried in Throughline is
  // (user, 2026-12-30). At rest it is drawn exactly where it is.
  let at = '';
  const bend = () => BEND * Math.round(k * BEATS) / BEATS; // in thirds, like everything else here
  function paint() {
    const { halfW, halfH } = halves(), R = ballFor(halfW, halfH) || 1, reach = R * (1 + 0.75 * k);
    const moving = held || vx || vy || pushed > performance.now(), x = moving ? snap(panX) : panX, y = moving ? snap(panY) : panY;
    const here = `${snap(x)},${snap(y)}`;
    if (at && here !== at && (moving || click)) { play('type', { gain: 0.4 }); buzz('born'); }
    at = here;
    const list = tiles(shape, x, y, zoom, Math.min(reach, halfW * (1 + k)), Math.min(reach, halfH * (1 + k)));
    for (const t of list) t.texture = cards[t.i].texture;
    if (globe) return globe.draw(list, { halfW, halfH, R, k: bend(), back });
    const d = canvas.width / (halfW * 2 || 1); // no WebGL: the same wall, flat
    flat.setTransform(d, 0, 0, d, halfW * d, halfH * d); flat.clearRect(-halfW, -halfH, halfW * 2, halfH * 2);
    for (const t of list) flat.drawImage(t.texture, t.x, t.y, t.w, t.h);
  }
  const clamp = () => { // a wall that doesn't go round keeps some of itself in the middle
    if (shape.endless) return;
    const x = shape.w * zoom / 2, y = shape.h * zoom / 2;
    panX = Math.max(-x, Math.min(x, panX)); panY = Math.max(-y, Math.min(y, panY));
  };
  /** The card nearest the middle: { i, x, y } with x, y its own middle, from the screen's. */
  function nearest() {
    const { halfW, halfH } = halves();
    let best = null, far = Infinity;
    for (const t of tiles(shape, panX, panY, zoom, halfW * 2, halfH * 2)) {
      const x = t.x + t.w / 2, y = t.y + t.h / 2, d = Math.hypot(x, y);
      if (d < far) { far = d; best = { i: t.i, x, y }; }
    }
    return best;
  }
  /** It never rests between two cards: the nearest one comes into the middle, heard and felt. */
  function settle() {
    vx = vy = 0;
    const c = nearest();
    if (!c || Math.hypot(c.x, c.y) < 1) { play('drop'); return; }
    click = { x: panX, y: panY, toX: panX - c.x, toY: panY - c.y, t: performance.now() };
    run();
  }
  function zoomTo(to, px = 0, py = 0) { // (px, py): the point that stays put, from the middle of the screen
    const next = Math.max(0.4, Math.min(1.5, to));
    panX = px - (px - panX) * next / zoom; panY = py - (py - panY) * next / zoom; zoom = next;
    clamp();
  }
  /** Frames run only while something is still on its way: coasting, zooming, rounding or flattening. */
  let step0 = null;
  function run() {
    if (frame) return;
    last = performance.now();
    const step = now => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!held && (vx || vy)) {
        panX += vx * dt; panY += vy * dt; const slow = Math.exp(-dt * 4); vx *= slow; vy *= slow;
        clamp();
        if (Math.hypot(vx, vy) < 260) settle();
      }
      if (click) { // three hard steps home
        const done = still ? 1 : Math.min(1, (now - click.t) / BEAT_MS), at = Math.ceil(done * BEATS) / BEATS;
        panX = click.x + (click.toX - click.x) * at; panY = click.y + (click.toY - click.y) * at;
        if (done >= 1) { click = null; play('drop'); }
      }
      if (goal === null) step0 = null;
      if (goal !== null) { // to the other view in three steps too
        if (step0?.to !== goal) step0 = { from: zoom, to: goal, t: now };
        const done = still ? 1 : Math.min(1, (now - step0.t) / BEAT_MS);
        zoomTo(step0.from + (step0.to - step0.from) * Math.ceil(done * BEATS) / BEATS);
        if (done >= 1) { if (step0.from !== step0.to) play('drop'); goal = null; step0 = null; }
      }
      const want = roundness();
      k += (want - k) * (1 - Math.exp(-dt * 8));
      if (Math.abs(want - k) < 0.002) k = want;
      paint();
      frame = vx || vy || click || goal !== null || k !== want || pushed > now ? requestAnimationFrame(step) : 0;
    };
    frame = requestAnimationFrame(step);
  }
  function paintZoom() {
    const near = (goal ?? zoom) > (NEAR + FAR) / 2, label = near ? 'See more notes' : 'Read them closer';
    zoomBtn.title = label; zoomBtn.setAttribute('aria-label', label);
    zoomBtn.innerHTML = icon(near ? 'grid' : 'search', 14);
  }

  /** The page's own colours and type (dark mode has already turned them), read off a hidden card. */
  function readLook() {
    const c = getComputedStyle(probe), m = getComputedStyle(probe.firstChild);
    look = { back: c.backgroundColor, ink: c.color, mute: m.color, mono: c.fontFamily, head: getComputedStyle(probe.lastChild).fontFamily };
    back = getComputedStyle(page).backgroundColor.match(/[\d.]+/g).slice(0, 3).map(n => n / 255);
  }
  const size = () => {
    const d = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(wall.clientWidth * d); canvas.height = Math.round(wall.clientHeight * d);
  };
  function lay() {
    const list = live();
    empty.hidden = !!list.length;
    for (const c of cards) if (globe) globe.drop(c.texture);
    readLook();
    const sharp = Math.min(2, devicePixelRatio || 1) * 1.25;
    cards = list.map(note => {
      const { canvas: picture, height } = drawCard(note, when(note.updated), look, sharp);
      return { note, height, texture: globe ? globe.card(picture) : picture };
    });
    shape = stack(cards.map(c => c.height));
    keys.replaceChildren(...list.map((note, i) => h('button.nt-face', { type: 'button', on: { click: () => write(note), focus: () => show(i) } }, note.text.slice(0, 200))));
    if (!placed && wall.clientHeight) { // two across on a phone
      placed = true;
      if (wall.clientWidth < 2 * WIDE + GAP * 3) { zoom = goal = (wall.clientWidth - GAP * 3) / (2 * WIDE + GAP); paintZoom(); }
    }
    size(); clamp(); paint(); run();
  }
  /** Brings a card to the middle (the keyboard has reached it). */
  function show(i) {
    const c = shape.cols.findIndex(col => col.items.some(x => x.i === i)), it = shape.cols[c]?.items.find(x => x.i === i);
    if (!it) return;
    panX = (shape.w / 2 - c * (WIDE + GAP) - WIDE / 2) * zoom;
    panY = ((shape.endless ? shape.cols[c].period : shape.h) / 2 - it.y - it.h / 2) * zoom;
    vx = vy = 0; paint();
  }
  /** The note under a point of the screen, seen back through the lens. */
  function under(x, y) {
    const box = wall.getBoundingClientRect(), { halfW, halfH } = halves(), R = ballFor(halfW, halfH);
    const p = unlens(x - box.x - halfW, y - box.y - halfH, R, globe ? bend() : 0);
    const t = p && tiles(shape, panX, panY, zoom, halfW * 2, halfH * 2).find(t => p[0] >= t.x && p[0] <= t.x + t.w && p[1] >= t.y && p[1] <= t.y + t.h);
    return t && cards[t.i].note;
  }

  // ---------- pushing it about ----------
  const pointers = new Map();
  let start = null, dragged = false, caught = false, pinch = 0, trail = [];
  wall.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    caught = Math.hypot(vx, vy) > 60; // a press on a coasting wall stops it, and opens nothing
    vx = vy = 0; click = null; held = false; dragged = false; pinch = 0;
    start = { x: e.clientX, y: e.clientY, panX, panY }; trail = [];
  });
  const onMove = e => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (pointers.size > 1) { // two fingers: pinch
      const [a, b] = [...pointers.values()], far = Math.hypot(a.x - b.x, a.y - b.y), box = wall.getBoundingClientRect();
      if (pinch) { goal = null; zoomTo(zoom * far / pinch, (a.x + b.x) / 2 - box.x - box.width / 2, (a.y + b.y) / 2 - box.y - box.height / 2); paintZoom(); }
      pinch = far; dragged = true; run();
      return;
    }
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!dragged && Math.hypot(dx, dy) < 6) return;
    if (!dragged) { dragged = held = true; wall.classList.add('is-held'); play('lift'); }
    panX = start.panX + dx; panY = start.panY + dy; clamp();
    trail.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    while (trail.length > 2 && trail.at(-1).t - trail[0].t > 90) trail.shift();
    run();
  };
  const onUp = e => {
    if (!pointers.delete(e.pointerId) || pointers.size) return;
    wall.classList.remove('is-held');
    const a = trail[0], b = trail.at(-1);
    if (held && !still && b && b.t > a.t && performance.now() - b.t < 80) { // it carries on the way it was going
      vx = (b.x - a.x) * 1000 / (b.t - a.t); vy = (b.y - a.y) * 1000 / (b.t - a.t);
    }
    held = false;
    if ((dragged && !vx && !vy) || (caught && !dragged)) settle(); // let go at a standstill, or caught mid-glide
    if (!dragged && !caught && e.type === 'pointerup' && e.target === canvas) {
      const note = under(e.clientX, e.clientY);
      if (note) write(note);
    }
    run();
  };
  addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', onUp);
  wall.addEventListener('wheel', e => {
    e.preventDefault();
    const move = wheelMove(e), box = wall.getBoundingClientRect();
    vx = vy = 0; goal = null;
    if (move.zoom) { zoomTo(zoom * move.zoom, e.clientX - box.x - box.width / 2, e.clientY - box.y - box.height / 2); paintZoom(); }
    else {
      click = null; panX -= move.dx; panY -= move.dy; clamp(); pushed = performance.now() + 160;
      clearTimeout(wheeled); wheeled = setTimeout(settle, 170);
    }
    run();
  }, { passive: false });

  // ---------- one note ----------
  async function write(note) {
    if (sheet) return;
    vx = vy = 0;
    const made = !note;
    if (made) { note = { id: id(), text: '', created: Date.now(), updated: Date.now() }; all.unshift(note); play('add'); }
    const box = h('div.nt-writer');
    const remove = h('button.nt-tool', { type: 'button', title: 'Delete this note', 'aria-label': 'Delete this note', html: icon('trash', 14) });
    const done = h('button.nt-tool.nt-done', { type: 'button', title: 'Done (Esc)', 'aria-label': 'Done', html: icon('check', 14) });
    const panel = h('div.nt-sheet', { role: 'dialog', 'aria-label': 'Quick note' }, box, h('div.nt-acts', remove, done));
    const scrim = h('div.nt-scrim', panel);
    let writer = null, shut = false, picker = null;
    // the colour sits beside Done, on the right (user, 2026-12-30)
    const swatch = h('button.nt-tool.nt-colour', { type: 'button', title: 'Colour of this note', 'aria-label': 'Colour of this note', 'aria-expanded': 'false', html: icon('droplet', 14) });
    const right = h('div.nt-right', swatch);
    done.before(right); right.append(done);
    const tint = () => {
      const on = isColour(note.color);
      panel.classList.toggle('tinted', on);
      if (on) { panel.style.setProperty('--nt', note.color); panel.style.setProperty('--nt-ink', inkOn(note.color)); }
    };
    const paintWith = hex => {
      if (hex) note.color = hex; else delete note.color;
      note.updated = Date.now(); saveNotes(); tint();
    };
    const closePicker = () => { picker?.cp.destroy(); picker?.el.remove(); picker = null; swatch.setAttribute('aria-expanded', 'false'); };
    swatch.onclick = () => {
      if (picker) return closePicker();
      const cp = colorPicker({ value: note.color || PALETTE[0], presets: PALETTE, onInput: paintWith, onCommit: paintWith });
      const el = h('div.nt-pick', cp.el, h('button.nt-plain', { type: 'button', on: { click: () => { paintWith(''); closePicker(); } } }, 'No colour'));
      picker = { el, cp }; panel.append(el); swatch.setAttribute('aria-expanded', 'true'); build([el]);
    };
    panel.addEventListener('pointerdown', e => { if (picker && !picker.el.contains(e.target) && !swatch.contains(e.target)) closePicker(); });
    tint();
    const close = (deleted = false) => {
      if (shut) return;
      shut = true; sheet = null; closePicker(); scrim.remove(); writer?.destroy(); removeEventListener('keydown', onKey, true);
      const at = all.indexOf(note);
      if (made && !note.text.trim()) all.splice(at, 1); // never saved, so no marker is needed
      else if (deleted || !note.text.trim()) {
        const kept = note.text;
        Object.assign(note, { deleted: true, text: '', updated: Date.now() }); saveNotes();
        if (kept.trim()) toast('Note deleted', { label: 'Undo', run: () => { Object.assign(note, { deleted: false, text: kept, updated: Date.now() }); saveNotes(); if (page.isConnected) lay(); } }, 'delete');
      }
      history.replaceState(history.state, '', '#/notes');
      if (page.isConnected) lay();
    };
    const onKey = e => { if (e.key === 'Escape' && !document.querySelector('.menu, .bn-suggestion-menu')) { e.stopPropagation(); if (picker) closePicker(); else close(); } };
    remove.onclick = () => close(true); done.onclick = () => close();
    scrim.addEventListener('pointerdown', e => { if (e.target === scrim) close(); });
    addEventListener('keydown', onKey, true);
    sheet = { close };
    page.append(scrim);
    build([panel]);
    writer = await mountWriter(box, { value: note.text, toolbar: false, placeholder: 'Write a note', onChange: md => { note.text = md; note.updated = Date.now(); saveNotes(); } });
    if (shut) return writer.destroy();
    writer.focus();
  }

  paintZoom();
  lay();
  document.fonts?.ready.then(() => page.isConnected && lay()); // the cards are pictures: drawn again once the type is in
  const sized = new ResizeObserver(() => { if (page.isConnected && wall.clientWidth) { size(); paint(); } });
  sized.observe(wall);
  const themed = new MutationObserver(() => setTimeout(() => page.isConnected && lay(), 120)); // and again in the other theme
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  build([page.querySelector('.nt-bar')]);
  if (fresh === 'new') write();

  return () => {
    sheet?.close(); flushNotes(); sized.disconnect(); themed.disconnect(); cancelAnimationFrame(frame); clearTimeout(wheeled);
    removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onUp);
  };
}
