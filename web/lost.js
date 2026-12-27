// Not found, as a small game: 404 built of squares. Knock every square out and you are sent home; the button is the
// short way. Styles in lost.css.
import { h, icon } from './ui.js';
import { build, BEAT } from './game.js';
import { play } from './sound.js';

const FOUR = ['101', '101', '111', '001', '001'], NOUGHT = ['111', '101', '101', '101', '111'];

export function renderLost(box, host) {
  let left = 0, timer = 0;
  const count = h('p.lo-count', { role: 'status' });
  const paint = () => { count.textContent = left ? `${left} squares to go` : 'Found the way. Taking you home…'; };

  const square = () => {
    left++;
    return h('button.lo-sq', { type: 'button', 'aria-label': 'Knock out a square', on: { click: e => {
      const b = e.currentTarget; if (b.classList.contains('is-out')) return;
      b.classList.add('is-out'); b.disabled = true; left--; paint();
      if (left) return;
      play('complete'); screen.classList.add('is-won');
      timer = setTimeout(() => host.navigate('#/'), BEAT * 12);
    } } });
  };
  const digit = rows => h('div.lo-digit', rows.flatMap(r => [...r].map(on => (on === '1' ? square() : h('i')))));
  const digits = [FOUR, NOUGHT, FOUR].map(digit);
  const head = h('h1.lo-head', 'This page wandered off');
  const home = h('button.lo-home', { type: 'button', on: { click: () => host.navigate('#/') } }, h('span', { html: icon('home', 14) }), 'Take me home');
  const screen = h('div.screen.lost', head, h('div.lo-digits', digits), count, home);
  paint();
  box.append(screen);
  document.title = 'Not found — Benchroom';
  build([head, ...digits, count, home]);
  return () => clearTimeout(timer);
}
