// Signed out means nothing can be done (user, 2026-12-30: a bar at the bottom was missed, and a list typed meanwhile
// was lost). The sign-in screen covers everything the moment the session ends, and goes by itself once you're back.
import { h } from './ui.js';
import * as auth from './auth.js';
import { arrive } from './sound.js';

const SOON = 5 * 60e3;
let locked = null;

/** Cover the app until there is a token again. */
export function lock() {
  if (locked) return locked.done;
  const go = h('button.lock-go', { type: 'button' }, 'Sign in with Google');
  const said = h('p.lock-said', { role: 'status' });
  const screen = h('div.lock', { role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'lock-title' },
    h('div.lock-box', h('h2#lock-title', 'You’re signed out'), h('p', 'Sign in to carry on. Nothing can be changed until you do.'), go, said,
      h('button.lock-out', { type: 'button', on: { click: () => auth.signOut() } }, 'Use another account')));
  const under = [...document.body.children].filter(el => !el.inert);
  for (const el of under) el.inert = true;
  document.activeElement?.blur?.();
  document.body.append(screen); arrive(); go.focus();
  go.addEventListener('click', async () => {
    said.textContent = '';
    try { await (auth.isDesktop() ? auth.signInViaBrowser() : auth.signIn({ popup: true })); open(); }
    catch (e) { said.textContent = e.message; }
  });
  // the app's own shortcuts don't reach past it
  const keys = e => { if (!screen.contains(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); } };
  addEventListener('keydown', keys, true);
  let release;
  const done = new Promise(r => { release = r; });
  const watch = setInterval(() => { if (auth.isSignedIn()) open(); }, 500); // signed in here or in another tab
  function open() {
    if (!locked || !auth.isSignedIn()) return;
    clearInterval(watch); removeEventListener('keydown', keys, true);
    for (const el of under) el.inert = false;
    screen.remove(); locked = null; release();
  }
  locked = { done };
  return done;
}

/** While the app is open: get the next token early and quietly, and lock the moment there is none. */
export function watchSignIn() {
  // asking the site for a token is a request it pays for: once a minute at most, unless you have just come back
  let asked = 0;
  const ask = gap => { if (document.hidden || Date.now() - asked < gap) return; asked = Date.now(); auth.refresh().catch(() => {}); };
  const look = (gap = 60e3) => {
    if (!navigator.onLine) return; // no connection is not signed out: you work on your copy
    if (auth.isSignedIn()) { if (auth.keepsSession() && auth.timeLeft() < SOON) ask(gap); return; }
    lock();
    ask(gap); // where the site keeps you signed in, this takes the screen away again
  };
  setInterval(look, 2000);
  addEventListener('focus', () => look(5000));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) look(5000); });
  for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => { if (!auth.isSignedIn() && !locked) look(); }, true);
}
