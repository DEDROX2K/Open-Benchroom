// Quick notes (user's design, 2026-12-29): a wall of note cards on a ball. It is drawn flat at rest and close up, rounds
// into a globe as it moves or when seen from further off, coasts after you let go, a step at a
// time (user, 2026-12-30), and goes round for ever once there are enough notes. A note is written in the one writing box, over the wall.
import { h, icon, toast, menu } from './ui.js';
import { play } from './sound.js';
import { build } from './game.js';
import { mountWriter } from './writer.js';
import { wheelMove } from './canvas-input.js';
import { loadNotes, saveNotes, flushNotes } from './notes-store.js';
import { watching } from './live.js';
import { readLink } from './notes-link.js';
import { stack, tiles, lens, unlens, ballFor, wireRoutes, inkOn, isColour, loneLink, siteOf, WIDE, GAP } from './notes-model.js';
import { isPhone } from './device.js';
import { colorPicker } from './colorpicker.js';
import { PALETTE } from './workbench-model.js';
import { createGlobe } from './notes-globe.js';
import { drawCard } from './notes-card.js';

const GLIDE_MS = 320; // coming to rest on a card, and going to another view
const gently = p => 1 - (1 - p) ** 3; // fast, then slowing all the way in
// Three views it snaps between (user, 2026-12-30): close up (flat), a step out (a slight curve), far out (the ball).
const LEVELS = [1, 0.8, 0.62], BENDS = [0, 0.07, 0.15];
const FRAME = 160, ROOMY = 48; // ROOMY: the space between cards on a computer, for the wires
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
  const zoomBtn = h('button.nt-tool', { type: 'button', on: { click: () => setLevel((level + 1) % LEVELS.length) } });
  // the wires run behind the cards, as Throughline's do, so no words are ever crossed out; dots and ends sit on top
  const behind = h('canvas.nt-wires', { 'aria-hidden': 'true' }), over = h('canvas.nt-wires', { 'aria-hidden': 'true' });
  const back2 = behind.getContext('2d'), front = over.getContext('2d');
  const wall = h('div.nt-wall', { 'aria-label': 'Your quick notes' }, behind, canvas, over, empty, keys);
  const page = h('div.screen.nt-screen', probe, wall, h('div.nt-bar', { role: 'toolbar', 'aria-label': 'Notes' }, add, zoomBtn));
  root.append(page);

  const globe = createGlobe(canvas), flat = globe ? null : canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cards = [], shape = stack([]), look = null, back = [0, 0, 0];
  let panX = 0, panY = 0, vx = 0, vy = 0, zoom = 1, goal = null, level = 0, base = 1, k = 0, frame = 0, last = 0, pushed = 0, sheet = null, placed = false;
  let held = false, click = null, wheeled = 0; // click: the short, hard settle onto a card

  const halves = () => ({ halfW: wall.clientWidth / 2, halfH: wall.clientHeight / 2 });
  // ---------- node dots and wires, as in Throughline (user, 2026-12-30) ----------
  let shown = [], wires = [], linking = null, hover = null; // hover: the card under the mouse, the only one with a handle
  // a computer's only (user, 2026-12-30): it takes a mouse
  const mouse = matchMedia('(hover: hover) and (pointer: fine)');
  const dotsOn = () => mouse.matches && !isPhone() && wall.clientWidth >= 700;
  const hovered = () => hover && shown.find(t => t.i === hover.i && Math.abs(t.x - hover.x) < 1 && Math.abs(t.y - hover.y) < 1);
  /** A flat point (from the middle of the screen) as the ball shows it, from the canvas's own corner. */
  const onBall = (x, y) => {
    const { halfW, halfH } = halves(), [px, py] = lens(x, y, ballFor(halfW, halfH) || 1, globe ? k : 0);
    return [px + halfW, py + halfH];
  };
  // the handle sits low on the card, clear of where the wires join, as Throughline's does
  const dotOf = t => onBall(t.x + t.w, t.y + t.h - 16 * zoom);
  function paintWires() {
    const { halfW, halfH } = halves(), d = over.width / (halfW * 2 || 1), tile = new Map();
    for (const p of [back2, front]) { p.setTransform(d, 0, 0, d, 0, 0); p.clearRect(0, 0, halfW * 2, halfH * 2); }
    for (const t of shown) { const key = cards[t.i].note.id; if (!tile.has(key)) tile.set(key, []); tile.get(key).push(t); }
    wires = [];
    if (!dotsOn()) return;
    const walk = still ? null : Math.floor(performance.now() / FRAME);
    const joined = [];
    for (const [, mine] of tile) {
      const note = cards[mine[0].i].note, colour = isColour(note.color) ? note.color : look.ink;
      for (const to of note.links || []) {
        const theirs = tile.get(to);
        if (!theirs) continue;
        for (const a of mine) {
          const far = t => Math.hypot(t.x - a.x, t.y - a.y);
          joined.push({ a, b: theirs.reduce((best, t) => (far(t) < far(best) ? t : best)), note, to, colour });
        }
      }
    }
    wireRoutes(joined, shape.gap * zoom, zoom).forEach((corners, i) => {
      const { note, to, colour } = joined[i], points = [];
      corners.slice(1).forEach(([x2, y2], n) => { // cut into short pieces, so it bends with the ball
        const [x1, y1] = corners[n], parts = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 16));
        for (let p = n ? 1 : 0; p <= parts; p++) points.push(onBall(x1 + (x2 - x1) * p / parts, y1 + (y2 - y1) * p / parts));
      });
      line(back2, points, colour, 4);
      if (walk !== null) { back2.setLineDash([14, 74]); back2.lineDashOffset = -(walk % 11) * 8; line(back2, points, colour, 10); back2.setLineDash([]); }
      front.fillStyle = colour; // a square at each end, just outside its card
      for (const [[x, y], [nx]] of [[points[0], points[1]], [points.at(-1), points.at(-2)]]) front.fillRect(nx >= x ? x : x - 12, y - 6, 12, 12);
      wires.push({ points, note, to });
    });
    if (linking?.at) {
      const [x, y] = dotOf(linking.tile), [tx, ty] = linking.at, mx = (x + tx) / 2;
      front.setLineDash([4, 4]); line(front, [[x, y], [mx, y], [mx, ty], [tx, ty]], look.ink, 4); front.setLineDash([]);
    }
    const handle = linking?.tile || hovered();
    if (!handle) return;
    front.lineWidth = 2; front.strokeStyle = look.ink; front.fillStyle = look.back;
    const [dx, dy] = dotOf(handle); front.beginPath(); front.arc(dx, dy, 7, 0, Math.PI * 2); front.fill(); front.stroke();
  }
  function line(pen, points, colour, width) {
    pen.strokeStyle = colour; pen.lineWidth = width; pen.beginPath();
    points.forEach(([x, y], n) => (n ? pen.lineTo(x, y) : pen.moveTo(x, y)));
    pen.stroke();
  }
  const inWall = e => { const box = wall.getBoundingClientRect(); return [e.clientX - box.x, e.clientY - box.y]; };
  const dotAt = e => { const [x, y] = inWall(e); const t = dotsOn() && hovered(); if (!t) return null; const [dx, dy] = dotOf(t); return Math.hypot(dx - x, dy - y) <= 14 ? t : null; };
  const wireAt = e => {
    const [x, y] = inWall(e);
    if (under(e.clientX, e.clientY)) return null; // the card is in front of it
    return wires.find(w => w.points.slice(1).some(([x2, y2], n) => {
      const [x1, y1] = w.points[n], dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - x1 - t * dx, y - y1 - t * dy) <= 7;
    }));
  };
  const changed = note => { note.updated = Date.now(); saveNotes(); paintWires(); };
  function link(from, to) {
    if (!to || to === from || from.links?.includes(to.id) || to.links?.includes(from.id)) return;
    from.links = [...(from.links || []), to.id]; play('add'); changed(from);
  }
  function unlink({ note, to }) {
    note.links = note.links.filter(x => x !== to); changed(note);
    toast('Link removed', { label: 'Undo', run: () => { note.links = [...(note.links || []), to]; changed(note); } }, 'delete');
  }
  /** The card under the mouse, its handle's reach included. */
  function point(e) {
    const { halfW, halfH } = halves(), [x, y] = inWall(e);
    const p = e.target === canvas && unlens(x - halfW, y - halfH, ballFor(halfW, halfH), globe ? k : 0);
    const t = p && shown.find(t => p[0] >= t.x && p[0] <= t.x + t.w + 16 && p[1] >= t.y && p[1] <= t.y + t.h);
    if ((t?.i) === hover?.i && t?.x === hover?.x && t?.y === hover?.y) return;
    hover = t ? { i: t.i, x: t.x, y: t.y } : null;
    paintWires();
  }
  // the little block walks a whole step at a time, as Throughline's does
  const walking = still ? 0 : setInterval(() => { if (!frame && !document.hidden && wires.length) paintWires(); }, FRAME);

  function paint() {
    const { halfW, halfH } = halves(), R = ballFor(halfW, halfH) || 1, reach = R * (1 + 0.75 * k);
    const list = tiles(shape, panX, panY, zoom, Math.min(reach, halfW * (1 + k)), Math.min(reach, halfH * (1 + k)));
    for (const t of list) t.texture = cards[t.i].texture;
    shown = list;
    if (globe) { globe.draw(list, { halfW, halfH, R, k, back }); return paintWires(); }
    const d = canvas.width / (halfW * 2 || 1); // no WebGL: the same wall, flat
    flat.setTransform(d, 0, 0, d, halfW * d, halfH * d); flat.clearRect(-halfW, -halfH, halfW * 2, halfH * 2);
    for (const t of list) flat.drawImage(t.texture, t.x, t.y, t.w, t.h);
    paintWires();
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
    const next = Math.max(0.2, Math.min(1.5, to));
    panX = px - (px - panX) * next / zoom; panY = py - (py - panY) * next / zoom; zoom = next;
    clamp();
  }
  /** To another of the three views, keeping (px, py) under the fingers or the pointer. */
  function setLevel(n, px = 0, py = 0) {
    const to = Math.max(0, Math.min(LEVELS.length - 1, n));
    if (to === level) return;
    level = to; click = null; vx = vy = 0; goal = base * LEVELS[to]; hover = null;
    step0 = { from: zoom, bent: k, t: performance.now(), px, py };
    paintZoom(); run();
  }
  /** Frames run only while something is still on its way: coasting, settling or changing view. */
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
      if (click) { // it glides home and slows, as smoothly as the push that sent it
        const done = still ? 1 : Math.min(1, (now - click.t) / GLIDE_MS), at = gently(done);
        panX = click.x + (click.toX - click.x) * at; panY = click.y + (click.toY - click.y) * at;
        if (done >= 1) { click = null; play('drop'); }
      }
      if (goal !== null) { // to the other view the same way, the curve with it
        const done = still ? 1 : Math.min(1, (now - step0.t) / GLIDE_MS), part = gently(done);
        zoomTo(step0.from + (goal - step0.from) * part, step0.px, step0.py);
        k = still ? 0 : step0.bent + (BENDS[level] - step0.bent) * part;
        if (done >= 1) { goal = null; play('drop'); }
      }
      paint();
      frame = vx || vy || click || goal !== null || pushed > now ? requestAnimationFrame(step) : 0;
    };
    frame = requestAnimationFrame(step);
  }
  function paintZoom() {
    const near = level < LEVELS.length - 1, label = near ? 'See more notes' : 'Read them closer';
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
    canvas.width = over.width = behind.width = Math.round(wall.clientWidth * d); canvas.height = over.height = behind.height = Math.round(wall.clientHeight * d);
  };
  function lay() {
    const list = live();
    empty.hidden = !!list.length;
    for (const c of cards) if (globe) globe.drop(c.texture);
    readLook();
    const sharp = Math.min(2, devicePixelRatio || 1) * 1.25;
    cards = list.map(note => {
      const { canvas: picture, height } = drawCard(note, when(note.updated), look, sharp, shot(note.link?.image));
      return { note, height, texture: globe ? globe.card(picture) : picture };
    });
    shape = stack(cards.map(c => c.height), dotsOn() ? ROOMY : GAP);
    keys.replaceChildren(...list.map((note, i) => h('button.nt-face', { type: 'button', on: { click: () => write(note), focus: () => show(i) } }, note.link?.title || note.text.slice(0, 200))));
    for (const note of list) if (note.link && !note.link.got) fill(note);
    if (!placed && wall.clientHeight) { // two across on a phone
      placed = true;
      if (wall.clientWidth < 2 * WIDE + GAP * 3) { base = zoom = (wall.clientWidth - GAP * 3) / (2 * WIDE + GAP); }
    }
    size(); clamp(); paint(); run();
  }
  /** Brings a card to the middle (the keyboard has reached it). */
  function show(i) {
    const c = shape.cols.findIndex(col => col.items.some(x => x.i === i)), it = shape.cols[c]?.items.find(x => x.i === i);
    if (!it) return;
    panX = (shape.w / 2 - c * (WIDE + shape.gap) - WIDE / 2) * zoom;
    panY = ((shape.endless ? shape.cols[c].period : shape.h) / 2 - it.y - it.h / 2) * zoom;
    vx = vy = 0; paint();
  }
  /** The note under a point of the screen, seen back through the lens. */
  function under(x, y) {
    const box = wall.getBoundingClientRect(), { halfW, halfH } = halves(), R = ballFor(halfW, halfH);
    const p = unlens(x - box.x - halfW, y - box.y - halfH, R, globe ? k : 0);
    const t = p && tiles(shape, panX, panY, zoom, halfW * 2, halfH * 2).find(t => p[0] >= t.x && p[0] <= t.x + t.w && p[1] >= t.y && p[1] <= t.y + t.h);
    return t && cards[t.i].note;
  }

  // ---------- pushing it about ----------
  const pointers = new Map();
  let start = null, dragged = false, caught = false, pinch = 0, trail = [], rolled = 1, rolledAt = 0;
  wall.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    const dot = dotAt(e);
    if (dot) { vx = vy = 0; click = null; linking = { tile: dot, note: cards[dot.i].note, at: null }; play('lift'); return; }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    caught = Math.hypot(vx, vy) > 60; // a press on a coasting wall stops it, and opens nothing
    vx = vy = 0; click = null; held = false; dragged = false; pinch = 0;
    start = { x: e.clientX, y: e.clientY, panX, panY }; trail = [];
  });
  const onMove = e => {
    if (linking) { linking.at = inWall(e); return paintWires(); }
    const p = pointers.get(e.pointerId);
    if (!p) {
      if (e.pointerType === 'mouse' && dotsOn() && !frame) { point(e); wall.style.cursor = e.target === canvas && (dotAt(e) || wireAt(e)) ? 'var(--cur-pointer, pointer)' : ''; }
      return;
    }
    p.x = e.clientX; p.y = e.clientY;
    if (pointers.size > 1) { // two fingers: pinch
      const [a, b] = [...pointers.values()], far = Math.hypot(a.x - b.x, a.y - b.y), box = wall.getBoundingClientRect();
      // the fingers have to travel a fair way for each view, and then it snaps there
      if (!pinch) pinch = far;
      else if (far / pinch > 1.25 || far / pinch < 0.8) { setLevel(level + (far > pinch ? -1 : 1), (a.x + b.x) / 2 - box.x - box.width / 2, (a.y + b.y) / 2 - box.y - box.height / 2); pinch = far; }
      dragged = true;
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
    if (linking) {
      const { note } = linking; linking = null;
      if (e.type === 'pointerup') link(note, under(e.clientX, e.clientY));
      return paintWires();
    }
    if (!pointers.delete(e.pointerId) || pointers.size) return;
    wall.classList.remove('is-held');
    const a = trail[0], b = trail.at(-1);
    if (held && !still && b && b.t > a.t && performance.now() - b.t < 80) { // it carries on the way it was going
      vx = (b.x - a.x) * 1000 / (b.t - a.t); vy = (b.y - a.y) * 1000 / (b.t - a.t);
    }
    held = false;
    if ((dragged && !vx && !vy) || (caught && !dragged)) settle(); // let go at a standstill, or caught mid-glide
    if (!dragged && !caught && e.type === 'pointerup' && e.target === canvas) {
      const wire = wireAt(e), note = !wire && under(e.clientX, e.clientY);
      if (wire) unlink(wire); else if (note) write(note);
    }
    run();
  };
  wall.addEventListener('pointerleave', () => { if (hover && !linking) { hover = null; paintWires(); } });
  addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', onUp);
  wall.addEventListener('wheel', e => {
    e.preventDefault();
    const move = wheelMove(e), box = wall.getBoundingClientRect();
    vx = vy = 0; hover = null;
    if (move.zoom) { // one view at a time, however fast the wheel is turned
      const now = performance.now();
      if (now - rolledAt > 250) rolled = 1;
      rolledAt = now; rolled *= move.zoom;
      if (goal === null && Math.abs(Math.log(rolled)) > Math.log(1.1)) { setLevel(level + (rolled > 1 ? -1 : 1), e.clientX - box.x - box.width / 2, e.clientY - box.y - box.height / 2); rolled = 1; }
    }
    else {
      click = null; panX -= move.dx; panY -= move.dy; clamp(); pushed = performance.now() + 160;
      clearTimeout(wheeled); wheeled = setTimeout(settle, 170);
    }
    run();
  }, { passive: false });

  // ---------- link tiles (notes-link.js) ----------
  const shots = new Map(); // a tile's picture, loaded once; the wall is laid again when it arrives
  function shot(src) {
    if (!src) return null;
    let img = shots.get(src);
    if (!img) { img = new Image(); img.onload = () => page.isConnected && lay(); img.src = src; shots.set(src, img); }
    return img.complete && img.naturalWidth ? img : null;
  }
  const reading = new Set(); // one try a visit: a computer without the Benchroom app leaves it for one that has it
  async function fill(note) {
    const url = note.link.url;
    if (reading.has(url)) return;
    reading.add(url);
    const link = await readLink(url);
    if (!link || note.deleted || note.link?.url !== url) return;
    note.link = link; note.updated = Date.now(); saveNotes(); play('drop');
    if (page.isConnected) lay();
  }
  /** What the words are now decides what the note is: nothing but an address is a tile. */
  function tile(note) {
    const url = loneLink(note.text);
    if (!url) { delete note.link; return; }
    if (note.link?.url !== url) note.link = { url, site: siteOf(url) };
    note.text = url;
  }
  const open = url => window.open(url, '_blank', 'noopener');
  function onLink(note) {
    menu({ x: innerWidth / 2 - 90, y: innerHeight / 2 - 60 }, [
      { label: 'Open link', icon: 'link', run: () => open(note.link.url) },
      { label: 'Edit', icon: 'edit', run: () => write(note, true) },
      { label: 'Delete', icon: 'trash', danger: true, run: () => {
        const was = { text: note.text, link: note.link };
        Object.assign(note, { deleted: true, text: '', link: undefined, updated: Date.now() }); saveNotes(); lay();
        toast('Link deleted', { label: 'Undo', run: () => { Object.assign(note, was, { deleted: false, updated: Date.now() }); saveNotes(); if (page.isConnected) lay(); } }, 'delete');
      } },
    ]);
  }
  // a link pasted straight onto the wall becomes a tile there and then
  const onPaste = e => {
    if (sheet || e.target.closest?.('input, textarea, [contenteditable]')) return;
    const url = loneLink(e.clipboardData?.getData('text/plain'));
    if (!url) return;
    e.preventDefault();
    all.unshift({ id: id(), text: url, link: { url, site: siteOf(url) }, created: Date.now(), updated: Date.now() });
    play('add'); saveNotes(); lay();
  };
  addEventListener('paste', onPaste);

  // ---------- one note ----------
  async function write(note, asWords = false) {
    if (sheet) return;
    if (note?.link && !asWords) return onLink(note);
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
      else if (!deleted && note.text.trim()) { tile(note); saveNotes(); }
      else {
        const kept = note.text;
        Object.assign(note, { deleted: true, text: '', link: undefined, updated: Date.now() }); saveNotes();
        if (kept.trim()) toast('Note deleted', { label: 'Undo', run: () => { Object.assign(note, { deleted: false, text: kept, updated: Date.now() }); tile(note); saveNotes(); if (page.isConnected) lay(); } }, 'delete');
      }
      // only while Notes is still the address: closing because you went elsewhere must not take you back
      if (location.hash.startsWith('#/notes')) history.replaceState(history.state, '', '#/notes');
      if (page.isConnected) lay();
    };
    const onKey = e => { if (e.key === 'Escape' && !document.querySelector('.menu, .bn-suggestion-menu')) { e.stopPropagation(); if (picker) closePicker(); else close(); } };
    remove.onclick = () => close(true); done.onclick = () => close();
    scrim.addEventListener('pointerdown', e => { if (e.target === scrim) close(); });
    // Enter after a link and nothing else: it is done, and becomes a tile
    panel.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.shiftKey || !writer || !loneLink(writer.value)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      note.text = writer.value; note.updated = Date.now(); close();
    }, true);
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

  const cleanup = () => {
    removeEventListener('paste', onPaste);
    sheet?.close(); flushNotes(); sized.disconnect(); themed.disconnect(); cancelAnimationFrame(frame); clearTimeout(wheeled); clearInterval(walking);
    removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onUp);
  };
  cleanup.onPoll = watching(f => f.name === 'Quick notes.json', async () => {
    if (sheet || held) return false;
    await loadNotes(); // merged into the same list
    lay();
  });
  return cleanup;
}
