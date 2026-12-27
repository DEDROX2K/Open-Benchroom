// The door to Quotes, bottom right of Home (user's keyframes, 2026-12-27). It arrives as four rings and a stop; after a
// moment it stands them up and grows into its full name; then it draws back to the quote mark. Pointed at, it opens
// again and says how many you have, under a barcode. Every step is in home-fun.css, by data-s.
import { h, icon as pic } from './ui.js';
import { still } from './game.js';
import { play } from './sound.js';
import * as drive from './drive.js';
import { normalizeQuotes, QUOTES_FILE } from './quotes-model.js';
import { BLEEPS } from './bleeps.js';

const WAIT = 2000, HOLD = 3000; // how long it waits before opening, and how long it stays open
const BARCODE = '<svg viewBox="0 0 419 31" width="210" height="16" preserveAspectRatio="none" fill="currentColor" aria-hidden="true"><path d="M0 15h11V31h-11zM17 15h4V31h-4zM23 15h6V31h-6zM32 15h6V31h-6zM44 15h4V31h-4zM55 15h2V31h-2zM59 15h4V31h-4zM67 15h2V31h-2zM72 15h6V31h-6zM80 15h4V31h-4zM88 15h5V31h-5zM95 15h10V31h-10zM109 0h5V31h-5zM116 0h6V31h-6zM124 0h2V31h-2zM131 0h2V31h-2zM135 0h6V31h-6zM143 0h4V31h-4zM152 0h10V31h-10zM164 0h4V31h-4zM173 0h4V31h-4zM179 0h6V31h-6zM187 0h2V31h-2zM194 0h4V31h-4zM200 0h2V31h-2zM208 0h5V31h-5zM219 0h6V31h-6zM227 0h15V31h-15zM244 0h7V31h-7zM253 0h4V31h-4zM261 0h4V31h-4zM267 0h7V31h-7zM276 0h15V31h-15zM293 0h6V31h-6zM305 0h5V31h-5zM316 0h2V31h-2zM320 0h4V31h-4zM328 0h3V31h-3zM333 0h6V31h-6zM341 0h4V31h-4zM350 0h4V31h-4zM356 0h10V31h-10zM371 0h4V31h-4zM377 0h6V31h-6zM385 0h2V31h-2zM390 0h29V31h-29z"/></svg>';

export function createDoor(onOpen) {
  const count = h('b.qd-count', '*00');
  const part = cls => h(`span.${cls}`, { 'aria-hidden': 'true' });
  const el = h('button.qd-door', { type: 'button', 'aria-label': 'Open Quotes Section', 'data-s': 'seed', on: { click: onOpen } },
    part('qd-line'), [0, 1, 2, 3].map(i => part(`qd-ring.r${i}`)), part('qd-under'), part('qd-chip'),
    h('span.qd-body', h('span.qd-mark', { html: pic('quote', 14) }), h('span.qd-label', 'Open Quotes Section')),
    [0, 1, 2].map(i => part(`qd-bump.b${i}`)),
    part('qd-square'), h('span.qd-badge', { 'aria-hidden': 'true' }, count), h('span.qd-code', { 'aria-hidden': 'true', html: BARCODE }));

  const phone = matchMedia('(max-width: 640px)').matches;
  let timer = null;
  const set = state => {
    el.dataset.s = state;
    // the chat button steps out of the way while the door is wide
    document.body.classList.toggle('door-open', state === 'open' || state === 'hover');
  };
  const rest = () => { clearTimeout(timer); set('rest'); };
  if (phone || still()) rest();
  else timer = setTimeout(() => { if (!el.isConnected) return; play('expand'); set('open'); timer = setTimeout(rest, HOLD); }, WAIT);

  const point = () => { if (phone) return; clearTimeout(timer); play('expand'); set('hover'); };
  el.dataset.ownHover = '1';
  el.addEventListener('pointerenter', point);
  el.addEventListener('click', () => BLEEPS.quote());
  el.addEventListener('pointerleave', rest);
  el.addEventListener('focus', () => { if (el.matches(':focus-visible')) point(); });
  el.addEventListener('blur', rest);

  return {
    el,
    /** How many there are, from your quotes file. */
    async fill(files) {
      const file = files.find(f => f.name === QUOTES_FILE);
      const { quotes } = normalizeQuotes(file ? await drive.readFile(file.id) : null);
      count.textContent = `*${String(quotes.length).padStart(2, '0')}`;
    },
    destroy() { clearTimeout(timer); document.body.classList.remove('door-open'); },
  };
}
