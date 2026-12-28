// A small calculator in the bottom left corner (user, 2026-12-28), from their drawing. Opened from a file's ⋯ menu; it
// stays while you move around, until the same menu item, its ×, or Escape while you are in it. Styles in calculator.css.
import { h, icon } from './ui.js';
import { build, away } from './game.js';
import { play } from './sound.js';
import { fresh, press, shown } from './calc-model.js';

// the drawn shapes behind the four special keys, each in a 44px square
const SHAPE = {
  '+': ['#00C875', '<circle cx="22" cy="22" r="22"/>'],
  '−': ['#F7A3CF', '<path d="M19 1q3-2 6 0l12 7q4 2 4 7v14q0 5-4 7l-12 7q-3 2-6 0L7 36q-4-2-4-7V15q0-5 4-7Z"/>'],
  '×': ['#8E37D7', '<rect x="6.5" y="6.5" width="31" height="31" rx="5" transform="rotate(45 22 22)"/>'],
  'C': ['#FF5A5A', '<path d="M22 0c4 0 6 4 10 5s9 1 9 6 3 6 3 11-3 6-3 11-5 5-9 6-6 5-10 5-6-4-10-5-9-1-9-6-3-6-3-11 3-6 3-11 5-5 9-6 6-5 10-5Z"/>'],
};
const KEYS = ['1', '2', '3', '+', '4', '5', '6', '−', '7', '8', '9', '×', 'C', '0', '='];
const NAMES = { '+': 'Plus', '−': 'Minus', '×': 'Times', '=': 'Equals', C: 'Clear' };
const TYPED = { '-': '−', '*': '×', x: '×', Enter: '=', Delete: 'C', Backspace: 'back', ',': '.' };

let el = null, state = fresh(), leaving = false; // the sum is kept while it is put away
export const calculatorOpen = () => !!el && !leaving;

function open() {
  const sum = h('span.calc-sum'), figure = h('output.calc-now', { 'aria-live': 'polite' });
  const paint = () => { sum.textContent = state.sum; figure.textContent = shown(state); figure.classList.toggle('is-long', figure.textContent.length > 9); };
  const hit = key => { state = press(state, key); paint(); };
  const key = k => h(`button.calc-key${SHAPE[k] ? '.is-shape' : ''}${k === '0' ? '.is-wide' : ''}${k === '=' ? '.is-equals' : ''}${k === '×' ? '.is-times' : ''}`, {
    type: 'button', 'aria-label': NAMES[k] || k,
    html: `${SHAPE[k] ? `<svg viewBox="0 0 44 44" aria-hidden="true" fill="${SHAPE[k][0]}">${SHAPE[k][1]}</svg>` : ''}<span>${k}</span>`,
    on: { click: () => hit(k) },
  });
  el = h('section.calc', { 'aria-label': 'Calculator', tabindex: -1 },
    h('div.calc-screen', h('button.calc-x', { type: 'button', title: 'Close', 'aria-label': 'Close the calculator', html: icon('x', 14), on: { click: () => close() } }), sum, figure),
    h('div.calc-keys', KEYS.map(key)));
  // the keyboard works it only while you are in it, so typing elsewhere is never taken
  el.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { e.stopPropagation(); return close(); }
    if (e.key === 'Enter' && e.target.matches('.calc-x')) return;
    const k = TYPED[e.key] || e.key;
    if (!/^([\d.+−×=C]|back)$/.test(k)) return;
    e.preventDefault(); e.stopPropagation(); play('tap'); hit(k);
  });
  paint();
  document.body.append(el);
  play('open'); build([el]); el.focus({ preventScroll: true });
}

async function close() {
  if (!el || leaving) return;
  leaving = true;
  await away([['wipe', el]]);
  el.remove(); el = null; leaving = false;
}

export const toggleCalculator = () => (el ? close() : open());
