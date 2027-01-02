// The full screen offer, as the app opens (user's drawing, 2026-12-27; redrawn 2027-01-02): a white card between a striped
// block and a field of squares, four corner marks round it. It counts down from five and then goes full screen by itself;
// the X, a click outside or Escape says no. Taken, it all turns green: the corners step out, the block and the strip grow,
// and chevrons march through the squares. A browser only allows full screen from a click, so there the first click after
// the prompt has left takes it. Styles in immerse.css (the corner marks are dialog.css's).
import { h, icon } from './ui.js';
import { build, away, BEAT } from './game.js';
import { isPhone } from './device.js';

export function offerFullscreen() {
  if (isPhone()) return; // a phone keeps its status bar, in the app's colour, and its corners stay clear (user, 2026-12-31)
  const page = document.documentElement;
  if (!page.requestFullscreen || document.fullscreenElement || matchMedia('(display-mode: fullscreen)').matches) return;
  if (document.querySelector('.boot')) { setTimeout(offerFullscreen, 400); return; } // the start-up text first

  const label = h('span', 'Enable Full screen'), hint = h('p.im-hint');
  const WAIT = 5000, STEP = 250;
  let spent = 0, ticking = 0;
  const dot = h('i.im-dot', { 'aria-hidden': 'true' });
  const button = h('button.im-go', { type: 'button', on: { click: take } }, dot, label);
  const no = h('button.im-no', { type: 'button', 'aria-label': 'Stay here', title: 'Stay here', html: icon('x', 14), on: { click: () => close() } });
  const card = h('div.im-card', h('p', { id: 'im-title' }, 'Want to go full screen?'), hint, h('div.im-row', button, no));
  const left = h('i.im-left', { 'aria-hidden': 'true' }), strip = h('i.im-strip', { 'aria-hidden': 'true' });
  // five rows; every tenth column starts the next chevron, lit once the offer is taken
  const CHEVRON = ['11110', '11101', '11011', '11101', '11110'];
  const cells = Array.from({ length: 600 }, (_, n) => h(CHEVRON[n % 5][Math.floor(n / 5) % 10] === '1' ? 'i.a' : 'i'));
  const squares = h('div.im-squares', { 'aria-hidden': 'true' }, h('div.im-run', cells));
  const corners = h('div.corners', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'));
  const root = h('div.immerse', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'im-title' }, left, card, strip, squares, corners);

  let gone = false;
  async function close() {
    if (gone) return; gone = true; clearInterval(ticking);
    removeEventListener('keydown', key, true); removeEventListener('hashchange', close);
    await away([['wipe', root]]);
    root.remove();
  }
  function green() {
    root.classList.add('is-on'); label.textContent = 'Full screen'; hint.textContent = '';
    setTimeout(close, BEAT * 20); // long enough to see it turn green and the chevrons march
  }
  function take() {
    if (gone || root.classList.contains('is-on')) return; clearInterval(ticking);
    page.requestFullscreen().catch(() => {}); // now, while this is still the user's click; some never answer, so no waiting
    green();
  }
  const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  root.addEventListener('click', e => { if (!e.target.closest('.im-card')) close(); });
  function tick() {
    hint.textContent = `Full screen in ${Math.ceil((WAIT - spent) / 1000)}`;
    if (spent < WAIT) { spent += STEP; return; }
    clearInterval(ticking);
    if (window.benchroomWindow?.fullscreen) { window.benchroomWindow.fullscreen(); green(); return; }
    if (navigator.userActivation?.isActive) { page.requestFullscreen().catch(() => {}); green(); return; }
    addEventListener('click', () => page.requestFullscreen().catch(() => {}), { once: true, capture: true });
    close();
  }
  addEventListener('keydown', key, true); addEventListener('hashchange', close);

  document.body.append(root);
  build([root]);
  build([card, left, strip, squares, corners], BEAT * 3);
  button.focus({ preventScroll: true });
  tick(); ticking = setInterval(tick, STEP);
}
