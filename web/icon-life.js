// Icons that react. One place decides what moves and when:
//   - an icon makes its small motion when the pointer lands on its button;
//   - a press gets a reaction (REACT below: change a line to try another animation);
//   - the cursor itself turns into a picture (CURSOR): while loading, over an AI or a create button, and when something ends;
//   - <px-clip name="empty-shrug"> plays one of the pack's animations anywhere, shadow roots included.
// Loops run only while something is happening; everything else plays once. Nothing plays if the system asks for less motion.
import { CLIPS, HOVER } from './icon-clips.js';
import { setPose } from './pixel-cursor.js';

// what a press on each icon plays, above the icon. An icon not named here repeats its pointer motion, or gives a nudge.
export const REACT = {
  trash: 'delete-crumple', copy: 'copied-snap', send: 'send-throw', download: 'downloading-pull', undo: 'undo-swipe', redo: 'undo-swipe',
  lock: 'locked-fist', star: 'rate-stars', search: 'search-magnifier', check: 'done-ok', 'st-done': 'done-clap',
  plus: 'pop',
};
// what the cursor wears (change a line to try another animation)
export const CURSOR = {
  loading: 'waiting',   // heart, walking, loading, connected hands, watch: in turn until it is done
  ai: 'look-up',        // the pointer is on an AI button
  make: 'done-clap',    // the pointer is on a button that creates something
  done: 'done-clap', answered: 'ai-translate', failed: 'error-facepalm',
};
const AI = '.sg-toggle, [data-ai]', MAKE = '[data-make], .tab-new, .nv-new';
const FRAME = 160; // the old-system look: no frame is shorter than this

const SVG = 'http://www.w3.org/2000/svg';
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const POP = [[70, 70, 90, 90], ['M3 3H4V4H3Z', 'M3 2H4V3H5V4H4V5H3V4H2V3H3Z', 'M3 0H4V3H7V4H4V7H3V4H0V3H3Z', 'M0 0H1V1H0ZM6 0H7V1H6ZM3 1H4V3H6V4H4V6H3V4H1V3H3ZM0 6H1V7H0ZM6 6H7V7H6Z']];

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
      const clip = this.getAttribute('name') === 'pop' ? POP : CLIPS[this.getAttribute('name')];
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

// ---------- a reaction that floats over the page, so it survives the page redrawing under it ----------
export function burst(name, x, y, { size = 21, plate = true } = {}) {
  const data = name === 'pop' ? POP : CLIPS[name];
  if (!data || calm) return;
  const el = document.createElement('div');
  el.className = 'icon-burst' + (plate ? ' plate' : '');
  el.innerHTML = clip(name, { size });
  document.body.append(el);
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = `${Math.round(Math.max(2, Math.min(innerWidth - w - 2, x - w / 2)))}px`;
  el.style.top = `${Math.round(Math.max(2, Math.min(innerHeight - h - 2, y - h / 2)))}px`;
  setTimeout(() => el.remove(), total(data) + 250);
}

// ---------- an icon's own motion ----------
const running = new WeakMap();
function motion(svg, data) {
  const path = svg.querySelector('path');
  if (!path || running.has(svg) || svg.querySelector('style') || calm) return;
  const was = path.getAttribute('d'), box = svg.getAttribute('viewBox');
  svg.setAttribute('viewBox', '0 0 7 7');
  running.set(svg, play(path, data, { done: () => { path.setAttribute('d', was); svg.setAttribute('viewBox', box); running.delete(svg); } }));
}
function nudge(svg) {
  if (calm) return;
  svg.classList.remove('nudge'); svg.getBoundingClientRect(); svg.classList.add('nudge');
  setTimeout(() => svg.classList.remove('nudge'), 260);
}

// ---------- the cursor: "it ended" beats hovering, hovering beats loading, loading beats the arrow ----------
const want = { end: null, hover: null, loading: false };
let playing = '', stopCursor = null, endTimer = 0, waitTimer = 0;
const jobs = new Set();
function dress() {
  const name = want.end || want.hover || (want.loading ? CURSOR.loading : '');
  if (name === playing) return;
  playing = name; stopCursor?.(); stopCursor = null;
  const data = CLIPS[name];
  if (!data) return setPose(null);
  if (calm) return setPose(data[1].at(-1));
  stopCursor = play({ setAttribute: (_, d) => setPose(d) }, data, { loop: !want.end });
}
/** Something ended: play it once. how: 'done' | 'answered' | 'failed'. */
export function finished(how = 'done') {
  const name = CURSOR[how];
  clearTimeout(endTimer);
  if (want.end === name) { want.end = null; dress(); }
  want.end = name; dress();
  endTimer = setTimeout(() => { want.end = null; dress(); }, total(CLIPS[name]) + 400);
}
/** Something is being waited for. Returns done(ok): call it once, when it ends. */
export function busy(kind = 'load', { asked = true } = {}) {
  const job = {};
  if (!jobs.size) waitTimer = setTimeout(() => { want.loading = true; dress(); }, 500); // quick things don't flicker
  jobs.add(job);
  return (ok = true) => {
    if (!jobs.delete(job)) return;
    const waited = want.loading;
    if (!jobs.size) { clearTimeout(waitTimer); want.loading = false; }
    if (!ok) finished('failed');
    else if (kind === 'ai' && asked) finished('answered');
    else if (waited && !jobs.size) finished('done');
    dress();
  };
}

// ---------- wiring ----------
const PRESS = 'button, a[href], [role="button"], [role="menuitem"], summary, label';
const nearest = path => path.find(n => n instanceof Element && n.matches(PRESS));
let installed = false;
export function installIconLife() {
  if (installed) return;
  installed = true;
  let acted = -1e9, asked = -1e9, over = null;
  addEventListener('pointerover', e => {
    const path = e.composedPath(), b = nearest(path), on = sel => path.some(n => n instanceof Element && n.matches(sel));
    want.hover = on(AI) ? CURSOR.ai : on(MAKE) ? CURSOR.make : null; dress();
    if (b === over) return;
    over = b;
    b?.querySelectorAll('svg.ic[data-i]').forEach(svg => HOVER[svg.dataset.i] && motion(svg, HOVER[svg.dataset.i]));
  }, { capture: true, passive: true });

  let down = null;
  document.documentElement.addEventListener('pointerleave', () => { want.hover = null; dress(); });
  addEventListener('pointerdown', e => { acted = asked = performance.now(); down = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });
  addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.ctrlKey || e.metaKey) acted = performance.now();
    if (e.key === 'Enter' && /^(INPUT|TEXTAREA)$/.test(e.composedPath()[0]?.tagName)) asked = performance.now(); // Enter in the document is just typing
  }, { capture: true, passive: true });
  addEventListener('pointerup', e => { // a row, section or chip that was lifted and set down
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) < 12) return;
    const root = e.composedPath()[0]?.getRootNode?.();
    if (root?.querySelector?.('.is-placeholder, .is-colph')) burst('grab-release', e.clientX + 18, e.clientY - 18);
  }, { capture: true, passive: true });

  addEventListener('click', e => {
    const b = nearest(e.composedPath());
    const svg = b?.querySelector('svg.ic[data-i]') || e.composedPath().find(n => n instanceof Element && n.matches('svg.ic[data-i]'));
    if (!svg) return;
    const r = svg.getBoundingClientRect(), name = svg.dataset.i, react = REACT[name];
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (react === 'pop') burst('pop', x, y, { size: 28, plate: false });
    else if (react) burst(react, x, y < 56 ? y + 26 : y - 26);
    else if (HOVER[name]) motion(svg, HOVER[name]);
    else nudge(svg);
  }, true);
  addEventListener('change', e => { // ticking something off
    const t = e.composedPath()[0];
    if (t?.type !== 'checkbox' || !t.checked) return;
    const r = t.getBoundingClientRect();
    burst('done-clap', r.right + 18, r.top + r.height / 2);
  }, true);

  // Anything fetched because of something just done brings the hand out, if it takes long enough to notice.
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = String(input?.url || input);
    if (performance.now() - acted > 1500 || /\/api\/(status|events|heartbeat|log|telemetry)|accounts\.google/.test(url)) return real(input, init);
    const done = busy(/suggest|chat|complet|generate|rewrite|\/ask/.test(url) ? 'ai' : 'load', { asked: performance.now() - asked < 1500 });
    try { const res = await real(input, init); done(res.ok); return res; } catch (e) { done(e?.name === 'AbortError'); throw e; }
  };

  const runs = new Map(); // the model's own requests report themselves (see app.js)
  addEventListener('benchroom-run', e => {
    const { id, state } = e.detail;
    if (state === 'started') { runs.get(id)?.(true); runs.set(id, busy('ai', { asked: performance.now() - asked < 1500 })); }
    else { runs.get(id)?.(state === 'done'); runs.delete(id); }
  });
}
