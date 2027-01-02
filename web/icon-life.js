// Icons that react. One place decides what moves and when:
//   - an icon makes its small motion when the pointer lands on its button;
//   - a press plays that motion in place, or gives a nudge; nothing pops up over the page;
//   - the cursor itself turns into a picture (CURSOR): over an AI or a create button, and when something ends (never while loading);
//   - <px-clip name="empty-shrug"> plays one of the pack's animations anywhere, shadow roots included.
// Loops run only while something is happening; everything else plays once. Nothing plays if the system asks for less motion.
import { CLIPS, HOVER } from './icon-clips.js';
import { HAND_MOTIONS } from './hands.js';
import { FACE_BLINK } from './face.js';
import { setPose } from './pixel-cursor.js';

// what the cursor wears (change a line to try another animation)
export const CURSOR = {
  ai: 'look-up',        // the pointer is on an AI button
  make: 'done-clap',    // the pointer is on a button that creates something
  back: 'hand-point-left', // the pointer is on a button that goes back: the hand points the way, over and over
  answered: 'ai-translate', failed: 'error',
};
const AI = '.sg-toggle, [data-ai]', MAKE = '[data-make], .tab-new, .nv-new';
const FRAME = 160; // the old-system look: no frame is shorter than this

const SVG = 'http://www.w3.org/2000/svg';
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
// ---------- playing frames on a path ----------
function play(path, [times, frames], { loop = false, done } = {}) {
  let i = 0, timer = 0;
  const step = () => {
    path.setAttribute('d', frames[i]);
    const ms = Math.max(FRAME, times[i] ?? times[0]);
    if (++i >= frames.length) { if (!loop) { timer = setTimeout(() => done?.(), ms); return; } i = 0; }
    timer = setTimeout(step, ms);
  };
  step();
  return () => clearTimeout(timer);
}
const total = ([times, frames]) => frames.reduce((a, _, i) => a + Math.max(FRAME, times[i] ?? times[0]), 0);
function picture(size) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 7 7'); svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('fill', 'currentColor'); svg.setAttribute('aria-hidden', 'true');
  svg.append(document.createElementNS(SVG, 'path'));
  return svg;
}

// ---------- <px-clip name size loop> ----------
if (typeof customElements !== 'undefined' && !customElements.get('px-clip')) {
  customElements.define('px-clip', class extends HTMLElement {
    static observedAttributes = ['name'];
    connectedCallback() { this.start(); }
    disconnectedCallback() { this.stop?.(); }
    attributeChangedCallback() { if (this.isConnected) this.start(); }
    start() {
      this.stop?.();
      const clip = CLIPS[this.getAttribute('name')];
      if (!clip) return;
      const size = Number(this.getAttribute('size')) || 21, svg = picture(size), path = svg.firstChild;
      this.style.cssText += `;display:inline-block;line-height:0;vertical-align:middle;width:${size}px;height:${size}px`;
      this.replaceChildren(svg);
      if (calm) path.setAttribute('d', clip[1].at(-1));
      else this.stop = play(path, clip, { loop: this.hasAttribute('loop') });
    }
  });
}
export const clip = (name, { size = 21, loop = false } = {}) => `<px-clip name="${name}" size="${size}"${loop ? ' loop' : ''}></px-clip>`;

// ---------- an icon's own motion ----------
// (the large face is drawn at twice the grid: face.js)
// The pack draws none for the three kinds of file, so theirs are ours: a page gets written, a list fills, a board's cards light.
const TICKS = 'M0 1H1V2H0ZM0 3H1V4H0ZM0 5H1V6H0Z', LINE = y => `M2 ${y}H7V${y + 1}H2Z`;
const CARDS = ['M0 0H3V7H0Z', 'M4 0H7V3H4Z', 'M4 4H7V7H4Z'], HOLES = ['M2 1H1V6H2Z', 'M6 1H5V2H6Z', 'M6 5H5V6H6Z'];
const board = lit => CARDS.map((card, i) => card + (i === lit ? '' : HOLES[i])).join('');
const MOTIONS = {
  ...HOVER,
  ...HAND_MOTIONS,
  'benchroom-face': FACE_BLINK,
  list: [[160, 160, 160], [TICKS + LINE(1), TICKS + LINE(1) + LINE(3), TICKS + LINE(1) + LINE(3) + LINE(5)]],
  canvas: [[160, 160, 160], [board(0), board(1), board(2)]],
};
const running = new WeakMap();
function motion(svg, data) {
  const path = svg.querySelector('path');
  if (!path || running.has(svg) || svg.querySelector('style') || calm) return;
  const was = path.getAttribute('d'), box = svg.getAttribute('viewBox');
  svg.setAttribute('viewBox', data[2] || '0 0 7 7');
  running.set(svg, play(path, data, { done: () => { path.setAttribute('d', was); svg.setAttribute('viewBox', box); running.delete(svg); } }));
}
/** Play an icon's own motion now, without a pointer (the Blindspot game shows its buttons off). */
export const moveIcon = svg => { const data = MOTIONS[svg?.dataset.i]; if (data) motion(svg, data); };
function nudge(svg) {
  if (calm) return;
  svg.classList.remove('nudge'); svg.getBoundingClientRect(); svg.classList.add('nudge');
  setTimeout(() => svg.classList.remove('nudge'), 260);
}

// ---------- the cursor: "it ended" beats loading, loading beats hovering (and in a text box none of them shows: pixel-cursor.js) ----------
const want = { end: null, hover: null, loading: false };
let playing = '', stopCursor = null, endTimer = 0, waitTimer = 0;
const jobs = new Set();
function dress() {
  const name = want.end || want.hover || '';
  if (name === playing) return;
  playing = name; stopCursor?.(); stopCursor = null;
  const hand = name === CURSOR.back ? HAND : undefined, data = hand ? HAND_MOTIONS[name] : CLIPS[name];
  if (!data) return setPose(null);
  if (calm) return setPose(data[1].at(-1), hand);
  stopCursor = play({ setAttribute: (_, d) => setPose(d, hand) }, data, { loop: !want.end });
}
/** Something ended: play it once. how: 'done' | 'answered' | 'failed'. */
export function finished(how = 'done') {
  const name = CURSOR[how];
  if (!name) return; // something plainly finishing says nothing on the cursor (user, 2027-01-02: no sparkle)
  clearTimeout(endTimer);
  if (want.end === name) { want.end = null; dress(); }
  want.end = name; dress();
  endTimer = setTimeout(() => { want.end = null; dress(); }, total(CLIPS[name]) + 400);
}
/** Something is being waited for, and the cursor says so at once. Returns done(ok): call it once, when it ends. */
const LEAST = 480; // once shown, long enough to be read as loading rather than a flicker
let since = 0;
export function busy(kind = 'load', { asked = true } = {}) {
  const job = { at: performance.now() };
  clearTimeout(waitTimer);
  if (!want.loading) { since = job.at; want.loading = true; }
  jobs.add(job); dress();
  return (ok = true) => {
    if (!jobs.delete(job)) return;
    const now = performance.now();
    if (!jobs.size) waitTimer = setTimeout(() => { want.loading = false; dress(); }, Math.max(0, LEAST - (now - since)));
    if (!ok) finished('failed');
    else if (kind === 'ai' && asked) finished('answered');
    else if (!jobs.size) finished('done');
  };
}
/** Going to another screen: loading from the click until it is there, over whatever the pointer was on. */
export function navigating() { want.hover = null; want.end = null; return busy('load'); }

// the hand is on a 16 grid and reaches 2 squares left of it; it is clicked with its fingertip, the size of the drawn cursor
const HAND = { w: 19, h: 16, dx: 2, spot: [2, 6], cell: 1.5 };
const BACK = '.tc-home, .fr-back, .wl-back, .qu-back, .gh-back, .ld-home, .pg-home, .hf-back, .ob-prev, .ci-back, .nm-back, .cm-back, [aria-label="Back"], [aria-label="Back to Home"]';

// ---------- wiring ----------
const PRESS = 'button, a[href], [role="button"], [role="menuitem"], summary, label';
const nearest = path => path.find(n => n instanceof Element && n.matches(PRESS));
let installed = false;
export function installIconLife() {
  if (installed) return;
  installed = true;
  let acted = -1e9, asked = -1e9, over = null;
  addEventListener('pointerover', e => {
    // (column headers, drag handles and the like are not buttons, and a lone icon counts too)
    const path = e.composedPath(), b = path.find(n => n instanceof Element && n.matches(PRESS + ', .tab, .home-row, .ic-title, .ch, .ggrip, .grip, .addplus, [data-tip]'))
      || path.find(n => n instanceof Element && n.matches('svg.ic[data-i]')), on = sel => path.some(n => n instanceof Element && n.matches(sel));
    want.hover = on(BACK) ? CURSOR.back : on(AI) ? CURSOR.ai : on(MAKE) ? CURSOR.make : null; dress();
    if (b === over) return;
    over = b;
    if (b?.matches('svg')) moveIcon(b); else b?.querySelectorAll('svg.ic[data-i]').forEach(moveIcon);
  }, { capture: true, passive: true });

  // A finger can't point at anything, so where there is no hover the buttons that are only a picture play their
  // motion every few seconds by themselves (user, 2026-12-30). Shadow roots (the task list) are looked into too.
  if (matchMedia('(hover: none)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const play = root => {
      for (const b of root.querySelectorAll('button, a.btn, [role="button"]')) {
        if (b.textContent.trim() || !b.checkVisibility?.({ visibilityProperty: true })) continue;
        const r = b.getBoundingClientRect();
        if (r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth) b.querySelectorAll('svg.ic[data-i]').forEach(moveIcon);
      }
      for (const el of root.querySelectorAll('*')) if (el.shadowRoot) play(el.shadowRoot);
    };
    setInterval(() => { if (!document.hidden) play(document); }, 3000);
  }

  document.documentElement.addEventListener('pointerleave', () => { want.hover = null; dress(); });
  addEventListener('pointerdown', e => { acted = asked = performance.now(); }, { capture: true, passive: true });
  addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.ctrlKey || e.metaKey) acted = performance.now();
    if (e.key === 'Enter' && /^(INPUT|TEXTAREA)$/.test(e.composedPath()[0]?.tagName)) asked = performance.now(); // Enter in the document is just typing
  }, { capture: true, passive: true });
  addEventListener('click', e => {
    const b = nearest(e.composedPath());
    const svg = b?.querySelector('svg.ic[data-i]') || e.composedPath().find(n => n instanceof Element && n.matches('svg.ic[data-i]'));
    if (!svg) return;
    const name = svg.dataset.i;
    if (MOTIONS[name]) motion(svg, MOTIONS[name]);
    else nudge(svg);
  }, true);

  // Anything fetched because of something just done brings the hand out, if it takes long enough to notice.
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = String(input?.url || input);
    if (performance.now() - acted > 1500 || /\/api\/(status|events|heartbeat|log|telemetry|run|runs|canvases|scratch)\b|accounts\.google/.test(url)) return real(input, init);
    const done = busy(/suggest|chat|complet|generate|rewrite|\/ask/.test(url) ? 'ai' : 'load', { asked: performance.now() - asked < 1500 });
    try { const res = await real(input, init); done(res.ok); return res; } catch (e) { done(e?.name === 'AbortError'); throw e; }
  };

  const runs = new Map(); // the model's own requests report themselves (see app.js)
  addEventListener('benchroom-run', e => {
    const { id, state } = e.detail;
    if (state === 'started') { runs.get(id)?.(true); const end = busy('ai', { asked: performance.now() - asked < 1500 }); runs.set(id, end);
      setTimeout(() => { if (runs.get(id) === end) { end(true); runs.delete(id); } }, 6 * 60000); } // never loop for good if the end is lost (a server restart)
    else { runs.get(id)?.(state === 'done'); runs.delete(id); }
  });
}
