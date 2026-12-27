// The website's sounds for what happens on its own (user, 2026-12-27: heard here first, then in the app). Every element
// that appears gives one soft tick as it arrives, words being written a quieter one now and then, and the pointer a
// touch as it reaches a button. A browser stays silent until the first click or key press, so nothing plays before that.
import { BLEEPS } from './kit/bleeps.js';

export const heard = () => navigator.userActivation?.hasBeenActive ?? true;

export function installAppearSounds() {
  const last = {};
  const often = (name, ms) => {
    const now = performance.now();
    if (!heard() || now - (last[name] || 0) < ms) return;
    last[name] = now;
    BLEEPS[name]();
  };
  // whatever appears does it by losing gm-later, so this one place hears all of it
  new MutationObserver(changes => {
    for (const { target, oldValue } of changes) {
      if (!oldValue?.includes('gm-later') || target.classList.contains('gm-later') || !target.getClientRects().length) continue;
      const box = target.getBoundingClientRect();
      if (box.bottom < 0 || box.top > innerHeight) continue;   // only what can be seen
      if (target.classList.contains('gm-word')) often('word', 320);
      else often('born', target.tagName === 'I' ? 240 : 80);   // the little squares come in crowds
    }
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });

  if (!matchMedia('(hover: hover)').matches) return;
  let over = null;
  addEventListener('pointerover', e => {
    const el = e.target.closest?.('a[href], button, summary, [role="button"]') || null;
    if (el && el !== over) often('hover', 90);
    over = el;
  });
}
