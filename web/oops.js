// When a screen won't load (user, 2026-12-29: in the brand, not a bare line of text): the head and the cone, what
// happened in plain words, try again, or go home. Styles in oops.css.
import { h, icon } from './ui.js';
import { build } from './game.js';
import { logoSvg } from './logo-anim.js';
import { cone } from './loading.js';

const UNREACHED = /dynamically imported module|importing a module|failed to fetch|networkerror|load failed/i;

export function oops(title, message = '') {
  const away = UNREACHED.test(message);
  const art = h('div.oo-art', { 'aria-hidden': 'true' }, h('span', { html: logoSvg({ height: 94 }) }), h('span', { html: cone.replaceAll('ld-cone', 'oo-cone') }));
  const head = h('h2.oo-head', title);
  const said = h('p.oo-said', away ? 'Benchroom couldn’t reach its files. Check the connection, then try again.' : message);
  const detail = away ? h('p.oo-detail', message) : null;
  const acts = h('div.oo-acts',
    h('button.oo-again', { type: 'button', on: { click: () => location.reload() } }, h('span', { html: icon('redo', 14) }), 'Try again'),
    h('a.oo-home', { href: '#/' }, h('span', { html: icon('home', 14) }), 'Back to home'));
  const el = h('div.oo', { role: 'alert' }, art, head, said, acts, detail);
  requestAnimationFrame(() => build([art, head, said, acts, detail].filter(Boolean)));
  return el;
}
