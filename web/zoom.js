// How large the app is drawn (also in Settings > Look and sound).
// The desktop app zooms its window: its default menu only zooms in on Ctrl+Shift+=, so people who zoomed out with
// Ctrl+- could not get back. The keys are taken here, and a small popup says the level and offers the way back.
// A phone or touch tablet is zoomed through the viewport, so the layout itself gets narrower or wider and nothing is
// measured wrong. In a computer's web browser the browser zooms (a page can't) and says so itself.
import { h, icon, vanish } from './ui.js';
import { guardAppZoom } from './canvas-input.js';

const STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const TOUCH_STEPS = [0.8, 0.9, 1, 1.1, 1.25, 1.5];
const KEY = 'benchroom.zoom';

/** The next step up (dir 1) or down (dir -1) from `z`; 0 is back to 100%. */
export function nextZoom(z, dir, steps = STEPS) {
  if (!dir) return 1;
  const next = dir > 0 ? steps.find(s => s > z + 0.01) : steps.findLast(s => s < z - 0.01);
  return next ?? (dir > 0 ? steps.at(-1) : steps[0]);
}

const desktop = () => { try { return window.top.benchroomWindow?.setZoom ? window.top.benchroomWindow : null; } catch { return null; } };
const touch = () => !!globalThis.matchMedia?.('(hover: none) and (pointer: coarse)').matches;
export const canZoom = () => !!desktop() || touch();
const saved = () => Math.min(1.5, Math.max(0.8, Number(localStorage.getItem(KEY)) || 1));
export const zoomLevel = () => desktop()?.getZoom() ?? (touch() ? saved() : 1);

let plain = null;
function viewport(z) {
  const meta = document.querySelector('meta[name="viewport"]');
  if (!meta) return;
  plain ??= meta.content;
  if (z === 1) { meta.content = plain; return; }
  const wide = matchMedia('(orientation: landscape)').matches ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
  meta.content = `width=${Math.round(wide / z)}, initial-scale=${z}, minimum-scale=${z}, maximum-scale=${z}, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-content`;
}

export function changeZoom(dir) {
  const api = desktop(), z = nextZoom(zoomLevel(), dir, api ? STEPS : TOUCH_STEPS);
  if (api) api.setZoom(z);
  else { localStorage.setItem(KEY, z); viewport(z); }
  dispatchEvent(new Event('benchroom-zoom'));
}

export function installZoom() {
  guardAppZoom(); // no pinch ever zooms the app; Ctrl +, - and 0 still do
  const api = desktop();
  if (!api) {
    if (!touch() || window !== window.top) return;
    if (saved() !== 1) viewport(saved());
    matchMedia('(orientation: landscape)').addEventListener('change', () => viewport(saved()));
    return;
  }
  let box = null, timer = 0, shown = api.getZoom();

  function later() { clearTimeout(timer); timer = setTimeout(() => { if (box?.matches(':hover, :focus-within')) return later(); vanish(box); box = null; }, 2200); }
  function show() {
    if (window !== window.top) return; // a pane leaves it to the window it is in
    shown = api.getZoom();
    if (!box) {
      const button = (label, content, dir) => h('button', { type: 'button', title: label, 'aria-label': label, on: { click: () => set(dir) } }, content);
      box = h('div.zoom-pop', { role: 'status' },
        button('Zoom out', h('span', { html: icon('minus', 16) }), -1), h('b'),
        button('Zoom in', h('span', { html: icon('plus', 16) }), 1), button('Back to 100%', 'Reset', 0));
      document.body.append(box);
    }
    box.querySelector('b').textContent = `${Math.round(shown * 100)}%`;
    later();
  }
  function set(dir) { changeZoom(dir); show(); }

  addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const dir = e.key === '=' || e.key === '+' ? 1 : e.key === '-' || e.key === '_' ? -1 : e.key === '0' ? 0 : null;
    if (dir === null) return;
    // an open board takes these keys for its own zoom, unless something is being typed
    const typing = e.target.closest?.('textarea, input, [contenteditable]:not([contenteditable="false"])');
    if (!typing && [...document.querySelectorAll('.cv')].some(el => el.getClientRects().length)) return;
    e.preventDefault();
    set(dir);
  });
  // zoomed some other way (the menu), or left zoomed from last time
  addEventListener('resize', () => { if (Math.abs(api.getZoom() - shown) > 0.001) show(); });
  if (Math.abs(shown - 1) > 0.001) show();
}
