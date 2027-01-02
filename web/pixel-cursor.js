// The mouse pointer: the Pixel Icons cursors, drawn as a negative of whatever is under them.
// The app's styles keep saying `cursor: var(--cur-grab)` and so on. While this runs, those values hide the system
// pointer (cursors-native.css) and keep the keyword, which is read here to pick the shape. A style that still shows
// a system cursor (a vendored editor, say) gets that one alone, so there are never two. If this script fails, or
// there is no mouse, the system cursors stay.
import { CURSORS } from './pixel-cursor-shapes.js';

const CELLS = 16, CELL = 1.5; // size of one cursor pixel, rounded to whole screen pixels

// What web/icon-life.js wants shown instead of the arrow or the pointing hand, or nothing: a path and the grid it is on.
// Ours are pictures on 7x7, clicked in the middle, at 3px a square (21px). A hand brings its own grid.
const PICTURE = { w: 7, h: 7, dx: 0, spot: [3.5, 3.5], cell: 3 };
let pose = null, grid = PICTURE, redraw = () => {};
export function setPose(d, on = PICTURE) { pose = d; grid = on; redraw(); }

function install() {
  const root = document.documentElement;
  // Inside a frame of a page that draws the pointer (the website's live demos), that page draws it: one pointer, not
  // one here and another left behind at the frame's edge.
  let outer = null;
  try { if (window !== parent && parent.pixelCursorAt) outer = parent; } catch { /* another site's page */ }
  if (outer) {
    root.classList.add('pixel-cursor');
    const tell = e => { const r = frameElement.getBoundingClientRect(); outer.pixelCursorAt(e.clientX + r.left, e.clientY + r.top, e.pointerType); };
    for (const t of ['pointermove', 'pointerdown', 'pointerup']) addEventListener(t, tell, { capture: true, passive: true });
    return;
  }
  const box = document.createElement('canvas'), ink = box.getContext('2d');
  box.id = 'pixel-cursor'; box.hidden = true; box.setAttribute('aria-hidden', 'true');
  root.classList.add('pixel-cursor');
  let x = -1, y = -1, shown = '', ratio = 0, cell = 1, queued = false, hx = 0, hy = 0, at = { left: 0, top: 0 };
  const hide = () => { box.hidden = true; };
  // what is really under the pointer: through shadow roots, and into frames of our own
  const under = () => {
    let px = x, py = y, e = document.elementFromPoint(px, py);
    for (;;) {
      let next = e?.shadowRoot?.elementFromPoint(px, py);
      if (!next && e?.tagName === 'IFRAME' && e.contentDocument) {
        const r = e.getBoundingClientRect();
        next = e.contentDocument.elementFromPoint(px - r.left, py - r.top);
        if (next) { px -= r.left; py -= r.top; }
      }
      if (!next || next === e) return e;
      e = next;
    }
  };
  // moving only writes; what is under the pointer is read once a frame. Reading on every move made the browser lay the
  // page out again each time, which crawled over a page's text.
  const place = () => {
    const snap = (v, h) => Math.round(v * ratio - h * cell) / ratio; // land on a whole screen pixel
    box.style.transform = `translate(${snap(x, hx) - at.left}px, ${snap(y, hy) - at.top}px)`;
  };
  function update() {
    queued = false;
    const e = x < 0 ? null : under(); if (!e) return hide();
    const ours = /^url\("data:image\/svg\+xml.*,\s*([a-z-]+)$/.exec(getComputedStyle(e).cursor);
    if (!ours) return hide();
    const name = CURSORS[ours[1]] ? ours[1] : 'default';
    const home = (e.ownerDocument === document && e.closest('dialog:modal, :popover-open')) || document.body; // open dialogs sit above everything else
    if (box.parentNode !== home) home.append(box);
    const dressed = pose && !/^(text|vertical-text)$|grab|resize|move/.test(name); // a text box comes first; drag and resize shapes stay themselves
    const [rows, spotX, spotY] = dressed ? [null, ...grid.spot] : CURSORS[name];
    hx = spotX; hy = spotY;
    if (dressed) {
      ratio = devicePixelRatio; cell = Math.max(1, Math.round(grid.cell * ratio));
      const key = pose + ratio;
      if (shown !== key) {
        shown = key;
        box.width = grid.w * cell; box.height = grid.h * cell; box.style.width = `${grid.w * cell / ratio}px`; box.style.height = `${grid.h * cell / ratio}px`;
        ink.setTransform(cell, 0, 0, cell, grid.dx * cell, 0); ink.fillStyle = '#fff'; ink.fill(new Path2D(pose));
      }
    } else if (shown !== name || ratio !== devicePixelRatio) {
      shown = name; ratio = devicePixelRatio; cell = Math.max(1, Math.round(CELL * ratio));
      box.width = box.height = CELLS * cell; box.style.width = box.style.height = `${CELLS * cell / ratio}px`;
      ink.fillStyle = '#fff';
      rows.forEach((r, j) => { for (let i = 0; i < CELLS; i++) if (r >> (CELLS - 1 - i) & 1) ink.fillRect(i * cell, j * cell, cell, cell); });
    }
    box.hidden = false;
    // not 0,0 inside a dialog that has a transform; the body never has one
    if (home === document.body) at = { left: 0, top: 0 };
    else { box.style.transform = 'none'; at = box.getBoundingClientRect(); }
    place();
  }
  redraw = update;
  window.pixelCursorAt = (clientX, clientY, pointerType) => move({ clientX, clientY, pointerType });
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  const move = e => { if (e.pointerType === 'touch') return hide(); x = e.clientX; y = e.clientY; if (box.hidden) return update(); place(); queue(); };
  for (const t of ['pointermove', 'pointerdown', 'pointerup']) addEventListener(t, move, { capture: true, passive: true });
  for (const t of ['scroll', 'keyup', 'transitionend']) addEventListener(t, () => { if (!box.hidden) queue(); }, { capture: true, passive: true });
  root.addEventListener('pointerleave', hide); addEventListener('blur', hide);
  // a class or style change can change the cursor without the mouse moving
  new MutationObserver(l => { if (!box.hidden && l.some(m => m.target !== box)) queue(); }).observe(root, { subtree: true, attributes: true, attributeFilter: ['class', 'style', 'disabled', 'open'] });
}

if (typeof matchMedia === 'function' && matchMedia('(any-pointer: fine)').matches) install();
