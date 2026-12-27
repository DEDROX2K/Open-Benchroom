// "Immerse it?": as the app opens, it offers full screen (user's drawing, 2026-12-27). Red until it is taken, green as
// it is. A click anywhere else, or Escape, says no. Full screen can only be asked for from a click, so it can't be on
// by itself. Styles in immerse.css.
import { h } from './ui.js';
import { build, away, BEAT } from './game.js';

export function offerFullscreen() {
  const page = document.documentElement;
  if (!page.requestFullscreen || document.fullscreenElement || matchMedia('(display-mode: fullscreen)').matches) return;
  if (document.querySelector('.boot')) { setTimeout(offerFullscreen, 400); return; } // the start-up text first

  const label = h('span', 'Enable Full screen');
  const button = h('button.im-go', { type: 'button', on: { click: take } }, h('i.im-dot', { 'aria-hidden': 'true' }), label);
  const head = h('header.im-head', h('b', { id: 'im-title' }, 'Immerse it?'), h('span', { 'aria-hidden': 'true' }, '*^^'));
  const card = h('div.im-card', h('p', 'Want to go full screen?'), h('p.im-hint', 'We suggest it.'), button);
  const left = h('i.im-left', { 'aria-hidden': 'true' });
  const squares = h('div.im-squares', { 'aria-hidden': 'true' }, Array.from({ length: 200 }, () => h('i')));
  const root = h('div.immerse', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'im-title' }, h('i.im-band', { 'aria-hidden': 'true' }), head, left, card, squares);

  let gone = false;
  async function close() {
    if (gone) return; gone = true;
    removeEventListener('keydown', key, true); removeEventListener('hashchange', close);
    await away([['wipe', root]]);
    root.remove();
  }
  async function take() {
    if (gone) return;
    const asked = page.requestFullscreen().catch(() => false); // now, while this is still the user's click
    root.classList.add('is-on'); label.textContent = 'Full screen';
    if (await asked === false) label.textContent = 'Not allowed here';
    setTimeout(close, BEAT * 10); // long enough to see it turn green
  }
  const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  root.addEventListener('click', e => { if (!e.target.closest('.im-head, .im-card')) close(); });
  addEventListener('keydown', key, true); addEventListener('hashchange', close);

  document.body.append(root);
  build([root]);
  build([head, card, left, squares], BEAT * 3);
  button.focus({ preventScroll: true });
}
