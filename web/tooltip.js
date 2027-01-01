// Hints: anything with a title="..." (or data-tip="...") shows our own small bubble in the mono font instead of the browser's.
// Its background wraps the words line by line (text-tag.js), as all floating words do. The words land one every 40ms,
// left to right, each already in its place, so nothing jumps and the bubble never grows from its middle (user, 2027-01-01).
// One listener for the whole page; it also sees into the shadow roots (the task list lives in one).

import { textTag } from './text-tag.js';

const BEAT = 40;

let bubble = null, words = null, timer = 0, landing = 0, current = null;

const textOf = el => {
  const t = el.getAttribute('title');
  if (t) { el.setAttribute('data-tip', t); el.removeAttribute('title'); }       // taking the title away stops the browser's own hint
  return el.getAttribute('data-tip') || '';
};
const holder = e => {
  for (const n of e.composedPath()) {
    if (n === document || n === window) break;
    if (n instanceof Element && (n.hasAttribute('title') || n.hasAttribute('data-tip'))) return n;
  }
  return null;
};

function hide() {
  clearTimeout(timer); clearTimeout(landing); current = null;
  if (bubble) bubble.classList.remove('on');
}
function show(el) {
  const text = textOf(el);
  if (!text || !el.isConnected) return;
  if (!bubble) { bubble = document.createElement('div'); bubble.className = 'ob-tip'; bubble.setAttribute('role', 'tooltip'); words = textTag(); bubble.append(words); document.body.append(bubble); }
  // the whole hint is laid out at once and placed; only then do its words show, one by one
  clearTimeout(landing);
  const parts = text.split(/(\s+)/).filter(Boolean).map(part => {
    if (!part.trim()) return document.createTextNode(part);
    const word = document.createElement('span'); word.textContent = part; word.className = 'tt-wait';
    return word;
  });
  words.text.replaceChildren(...parts);
  bubble.style.left = '0px'; bubble.style.top = '0px';
  const r = el.getBoundingClientRect(), b = bubble.getBoundingClientRect(), gap = 8, m = 8;
  const below = r.bottom + gap + b.height <= innerHeight - m;
  const x = Math.min(innerWidth - b.width - m, Math.max(m, r.left + r.width / 2 - b.width / 2));
  bubble.style.left = `${Math.round(x)}px`;
  bubble.style.top = `${Math.round(below ? r.bottom + gap : Math.max(m, r.top - gap - b.height))}px`;
  bubble.classList.add('on');
  const waiting = parts.filter(p => p.className === 'tt-wait'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  (function land() {
    do waiting.shift()?.classList.remove('tt-wait'); while (still && waiting.length);
    if (waiting.length) landing = setTimeout(land, BEAT);
  })();
  dispatchEvent(new CustomEvent('ob-sound', { detail: 'tooltip' }));
}

export function installTooltips() {
  if (installTooltips.done) return; installTooltips.done = true;
  let pressed = null; // what was just pressed keeps quiet until the pointer has left it: its menu is what matters now
  document.addEventListener('pointerdown', e => { pressed = holder(e); }, true);
  document.addEventListener('pointerover', e => {
    if (e.pointerType === 'touch') return;
    const el = holder(e);
    if (el && el === pressed) return;
    pressed = null;
    if (el) textOf(el);                                   // take the title away at once, before the browser can show its own hint
    if (el === current) return;
    hide();
    if (!el) return;
    current = el;
    timer = setTimeout(() => { if (current === el) show(el); }, 380);
  }, true);
  // titles set later (menus, rows drawn after a click) are converted as they appear, so a native hint never gets a chance
  new MutationObserver(list => { for (const m of list) { if (m.type === 'attributes') textOf(m.target); else m.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.hasAttribute('title')) textOf(n); n.querySelectorAll?.('[title]').forEach(textOf); } }); } })
    .observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });
  document.querySelectorAll('[title]').forEach(textOf);
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('keydown', hide, true);
  document.addEventListener('scroll', hide, true);
  document.addEventListener('pointerleave', hide, true);
  document.documentElement.addEventListener('mouseleave', hide);
  document.addEventListener('focusin', e => {                                   // keyboard users get the hint too
    const el = holder(e);
    if (el && el.matches(':focus-visible')) { hide(); current = el; show(el); }
  }, true);
}
