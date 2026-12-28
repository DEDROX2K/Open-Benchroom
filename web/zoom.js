// The desktop app's zoom. Its default menu only zooms in on Ctrl+Shift+=, so people who zoomed out with Ctrl+- could
// not get back: the keys are taken here, and a small popup says the level and offers the way back to 100%.
// In a browser this does nothing: the browser zooms and says so itself.
import { h, icon, vanish } from './ui.js';

const STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

/** The next step up (dir 1) or down (dir -1) from `z`; 0 is back to 100%. */
export function nextZoom(z, dir) {
  if (!dir) return 1;
  const next = dir > 0 ? STEPS.find(s => s > z + 0.01) : STEPS.findLast(s => s < z - 0.01);
  return next ?? (dir > 0 ? STEPS.at(-1) : STEPS[0]);
}

export function installZoom() {
  let api = null;
  try { api = window.top.benchroomWindow; } catch { /* framed by something else */ }
  if (!api?.setZoom) return;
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
  function set(dir) { api.setZoom(nextZoom(api.getZoom(), dir)); show(); }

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
