// "Immerse it?": as the app opens, it offers full screen (user's drawing, 2026-12-27). A circle fills for five seconds
// and then it goes full screen by itself and the prompt leaves; the X, a click outside or Escape says no. A browser only
// allows full screen from a click, so there the first click after the prompt has left takes it. Styles in immerse.css.
import { h, icon } from './ui.js';
import { build, away, BEAT } from './game.js';
import { isPhone } from './device.js';

export function offerFullscreen() {
  if (isPhone()) return; // a phone keeps its status bar, in the app's colour, and its corners stay clear (user, 2026-12-31)
  const page = document.documentElement;
  if (!page.requestFullscreen || document.fullscreenElement || matchMedia('(display-mode: fullscreen)').matches) return;
  if (document.querySelector('.boot')) { setTimeout(offerFullscreen, 400); return; } // the start-up text first

  const label = h('span', 'Enable Full screen'), hint = h('p.im-hint', 'We suggest it.');
  const WAIT = 5000, STEP = 250; // the circle moves four times a second
  let spent = 0, ticking = 0;
  const dot = h('i.im-dot', { 'aria-hidden': 'true' });
  const button = h('button.im-go', { type: 'button', on: { click: take } }, dot, label);
  const no = h('button.im-no', { type: 'button', 'aria-label': 'Stay here', title: 'Stay here', html: icon('x', 24), on: { click: () => close() } });
  const head = h('header.im-head', h('b', { id: 'im-title' }, 'Immerse it?'), h('span', { 'aria-hidden': 'true' }, '*^^'));
  const card = h('div.im-card', h('p', 'Want to go full screen?'), hint, h('div.im-row', button, no));
  const left = h('i.im-left', { 'aria-hidden': 'true' });
  const squares = h('div.im-squares', { 'aria-hidden': 'true' }, Array.from({ length: 200 }, () => h('i')));
  const root = h('div.immerse', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'im-title' }, h('i.im-band', { 'aria-hidden': 'true' }), head, left, card, squares);

  let gone = false;
  async function close() {
    if (gone) return; gone = true; clearInterval(ticking);
    removeEventListener('keydown', key, true); removeEventListener('hashchange', close);
    await away([['wipe', root]]);
    root.remove();
  }
  function take() {
    if (gone) return; clearInterval(ticking);
    page.requestFullscreen().catch(() => {}); // now, while this is still the user's click; some never answer, so no waiting
    root.classList.add('is-on'); label.textContent = 'Full screen'; hint.textContent = 'Enjoy.';
    setTimeout(close, BEAT * 10); // long enough to see it turn green
  }
  const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  root.addEventListener('click', e => { if (!e.target.closest('.im-head, .im-card')) close(); });
  function tick() {
    dot.style.setProperty('--p', spent / WAIT);
    hint.textContent = `Full screen in ${Math.ceil((WAIT - spent) / 1000)}`;
    if (spent < WAIT) { spent += STEP; return; }
    clearInterval(ticking);
    if (window.benchroomWindow?.fullscreen) { window.benchroomWindow.fullscreen(); close(); return; }
    if (navigator.userActivation?.isActive) { page.requestFullscreen().catch(() => {}); close(); return; }
    addEventListener('click', () => page.requestFullscreen().catch(() => {}), { once: true, capture: true });
    close();
  }
  addEventListener('keydown', key, true); addEventListener('hashchange', close);

  document.body.append(root);
  build([root]);
  build([head, card, left, squares], BEAT * 3);
  button.focus({ preventScroll: true });
  tick(); ticking = setInterval(tick, STEP);
}
