// The door to Quotes, bottom right of Home (user's design, 2026-12-27). The quote marks stay put. Pointed at, a halo and
// a bar open into a frame round them, small squares jump out from its corners, a count climbs up, and your newest quote
// is born above the tab: red, black, struck through, then readable. Leaving plays it backwards. Styles in home-fun.css.
import { h, icon as pic } from './ui.js';
import { BEAT, still } from './game.js';
import { play } from './sound.js';
import * as drive from './drive.js';
import { normalizeQuotes, QUOTES_FILE } from './quotes-model.js';
import { BLEEPS } from './bleeps.js';

const LAST = 7;

export function createDoor(onOpen) {
  const tag = h('b.qu-tag', { hidden: true });
  const words = h('span.qu-peek-words', 'Write down one you want to keep.');
  const icon = h('span.qu-icon', h('i.qu-frame'), h('span.qu-marks', { html: pic('quote', 14) }), [0, 1, 2, 3].map(() => h('i.qu-bit')), tag);
  const peek = h('span.qu-peek', { 'aria-hidden': 'true' }, h('span.qu-peek-card', words), h('span.qu-code'));
  const el = h('button.qu-door', { type: 'button', 'aria-label': 'Open Quotes Section', on: { click: onOpen } },
    icon, h('span.qu-tab', h('span', 'Open Quotes Section')), peek);

  let step = 0, spin = null;
  const towards = goal => {
    clearInterval(spin);
    const paint = () => { el.dataset.f = step; };
    if (still()) { step = goal; return paint(); }
    spin = setInterval(() => { if (step === goal) return clearInterval(spin); step += goal > step ? 1 : -1; paint(); }, BEAT);
  };
  el.dataset.ownHover = '1';
  el.addEventListener('pointerenter', () => { play('expand'); towards(LAST); });
  el.addEventListener('click', () => BLEEPS.quote());
  el.addEventListener('pointerleave', () => towards(0));
  el.addEventListener('focus', () => { if (el.matches(':focus-visible')) towards(LAST); });
  el.addEventListener('blur', () => towards(0));

  return {
    el,
    /** How many there are, and the newest one, from your quotes file. */
    async fill(files) {
      const file = files.find(f => f.name === QUOTES_FILE);
      const { quotes } = normalizeQuotes(file ? await drive.readFile(file.id) : null);
      tag.textContent = `x${quotes.length}`; tag.hidden = !quotes.length;
      if (quotes.length) words.textContent = quotes[0].text.replace(/[*_`#>]+/g, '').trim() || quotes[0].by;
    },
    destroy() { clearInterval(spin); },
  };
}
