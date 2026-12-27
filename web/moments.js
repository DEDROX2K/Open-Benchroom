// The sounds for what happens on its own, app-wide (user, 2026-12-27; heard on the website first): an element appearing,
// a word forming, the pointer reaching a button, a text box, a paste, the end of a scroll. Soft ones from bleeps.js.
// Screens that know more (a menu shutting, a model loading) call their own. Only that something happened is heard;
// nothing typed, pasted or written is read.
import { BLEEPS } from './bleeps.js';
import { buzz } from './haptics.js';

const TEXT = 'input:not([type=range], [type=checkbox], [type=radio], [type=button], [type=submit], [type=color], [type=file]), textarea, [contenteditable="true"], .ProseMirror';

export function installMoments() {
  if (installMoments.done) return; installMoments.done = true;
  const last = {};
  const often = (name, ms = 80) => {
    const now = performance.now();
    if (now - (last[name] || 0) < ms) return;
    last[name] = now;
    if (name === 'born') buzz(name); // each thing that arrives taps once
    BLEEPS[name]();
  };
  const seen = el => { if (!el.getClientRects().length) return false; const b = el.getBoundingClientRect(); return b.bottom > 0 && b.top < innerHeight; };

  // whatever is built by the game kit appears by losing gm-later, so this one place hears all of it
  new MutationObserver(changes => {
    for (const { target, oldValue } of changes) {
      if (!oldValue?.includes('gm-later') || target.classList.contains('gm-later') || !seen(target)) continue;
      if (target.classList.contains('gm-word')) often('word', 320);
      else often('born', target.tagName === 'I' ? 240 : 80);   // the little squares come in crowds
    }
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  // files the website shares (game.js, tooltip.js) only say what happened, and are heard here
  addEventListener('ob-sound', e => often(e.detail));

  const target = e => e.composedPath()[0];
  if (matchMedia('(hover: hover)').matches) {
    let over = null;
    addEventListener('pointerover', e => {
      const el = target(e).closest?.('a[href], button, summary, [role="button"], [role="menuitem"]') || null;
      if (el && el !== over && !el.dataset.ownHover) often('hover', 90);
      over = el;
    }, true);
  }
  addEventListener('pointerdown', e => { if (target(e).closest?.(':disabled, [aria-disabled="true"]')) often('disabled', 200); }, true);
  addEventListener('focusin', e => { if (target(e).matches?.(TEXT)) often('focus', 400); }, true);
  addEventListener('paste', () => often('paste', 200), true);
  addEventListener('keydown', e => {
    if (!target(e).matches?.(TEXT)) return;
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (key === 'y' || (key === 'z' && e.shiftKey))) often('redo', 160);
    else if (e.key === 'Enter') often('enter', 80);
  }, true);
  // a number's up and down arrows change it without typing
  addEventListener('input', e => { if (target(e).type === 'number' && !e.inputType) often('stepper', 60); }, true);
  const ended = new WeakMap();
  addEventListener('scroll', e => {
    const el = e.target === document ? document.scrollingElement : e.target, room = el.scrollHeight - el.clientHeight;
    if (room < 80) return;
    const at = el.scrollTop <= 0 || el.scrollTop >= room - 1;
    if (at && ended.get(el) === false) often('scrollEnd', 600);
    ended.set(el, at);
  }, { capture: true, passive: true });
}
