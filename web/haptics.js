// Small vibrations on a phone (user, 2026-12-27): for presses, things arriving and what gets done, at the same moments
// the app makes a sound, with their own switch in Settings. Android has them; iPhone gives a web app no way to vibrate,
// so there it does nothing. A browser only allows it after the first touch.
const KEY = 'benchroom.haptics';
export const canBuzz = () => 'vibrate' in navigator && matchMedia('(pointer: coarse)').matches;
export const hapticsOn = () => localStorage.getItem(KEY) !== 'off';
export const setHaptics = on => { localStorage.setItem(KEY, on ? 'on' : 'off'); if (on) buzz('success'); };

// milliseconds on, or on-off-on. Kept short: a tap under the finger, never a ring.
const TICK = 12;
const PATTERNS = {
  born: 8, tap: TICK,
  lift: 18, drop: 18, expand: 16,
  success: [12, 70, 12], done: [12, 70, 12], complete: [12, 70, 12], add: [12, 70, 12], receive: [12, 70, 12],
  delete: 28, failure: [20, 60, 28], error: [20, 60, 20], warning: [20, 60, 20],
};
const SILENT = new Set(['type', 'word', 'hover']); // the keyboard has its own, and these come too often

let until = 0, strength = 0;
/** Vibrate for a moment, by the name of its sound. A stronger one cuts in; a weaker one waits its turn. */
export function buzz(name) {
  if (SILENT.has(name) || !canBuzz() || !hapticsOn() || !(navigator.userActivation?.hasBeenActive ?? true)) return;
  const pattern = PATTERNS[name] ?? TICK, total = [pattern].flat().reduce((a, b) => a + b, 0), now = performance.now();
  if (now < until && total <= strength) return;
  until = now + total + 60; strength = total;
  navigator.vibrate(pattern);
}

/** Every press answers, once for the whole app. */
export function installHaptics() {
  if (installHaptics.done) return;
  installHaptics.done = true;
  addEventListener('click', e => {
    if (e.composedPath()[0].closest?.('a[href], button:not(:disabled), summary, label, input[type="checkbox"], input[type="radio"], [role="button"], [role="menuitem"], [role="tab"], [role="switch"]')) buzz('tap');
  }, true);
}
