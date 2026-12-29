// Throughline's two questions of time (user, 2026-12-29): when you were born, asked once, and "when was it?", answered
// by pressing or dragging along your own years. The maths is in map-data.js; what is kept is data.map.born and n.when.
import { h, icon } from '../ui.js';
import { build } from '../game.js';
import { play as sound } from '../sound.js';
import { whenText, yearsOf } from './map-data.js';
import { ARROW } from '../target.js';

const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'long' }));

/** The first screen: the year, then the month, one at a time. done({ y, m }) or done(null) for "not now". */
export function createBirth({ today, done }) {
  const now = Number(today.slice(0, 4));
  const title = h('h3.ni-title'), grid = h('div.nm-born-grid');
  const back = h('button.ci-back', { type: 'button', on: { click: () => askYear() } }, h('span.ci-arrow', { html: ARROW }), h('span', 'Back'));
  const skip = h('button.nm-later', { type: 'button', on: { click: () => done(null) } }, h('span', { html: icon('right', 14) }), h('span', 'Not now'));
  const el = h('div.ni.nm-born', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'When were you born?' },
    h('div.ni-say.nm-born-box', title, h('p.ni-text', 'Your childhood, teens and the years after fill themselves in from this. It stays in your own Compass file.'), grid, h('div.nm-born-nav.ci-nav', back, skip)));
  const cell = (text, run) => h('button.nm-cell', { type: 'button', on: { click: run } }, text);
  function askYear() {
    title.textContent = 'Which year were you born?';
    back.hidden = true;
    grid.className = 'nm-born-grid years';
    grid.replaceChildren(...Array.from({ length: 83 }, (_, i) => now - 8 - i).map(y => cell(String(y), () => askMonth(y))));
    grid.scrollTop = 0;
  }
  function askMonth(y) {
    title.textContent = `And the month, in ${y}?`;
    back.hidden = false;
    grid.className = 'nm-born-grid months';
    grid.replaceChildren(...MONTHS.map((name, i) => cell(name, () => done({ y, m: i + 1 }))));
    build(grid.children);
  }
  askYear();
  return { el, start: () => { build([el.firstChild]); grid.firstChild?.focus({ preventScroll: true }); }, destroy: () => el.remove() };
}

/**
 * Every year of a life, and a few ahead, as one strip: press a year, or drag across several. `value` is the card's
 * words; onPick gets the new ones.
 */
export function yearStrip({ born, today, value, onPick }) {
  const now = Number(today.slice(0, 4));
  let [from, to] = yearsOf(value) || [0, 0];
  const last = Math.max(now + 5, to);
  const cells = Array.from({ length: last - born.y + 1 }, (_, i) => {
    const year = born.y + i, age = year - born.y;
    return h(`button.nm-year${age <= 12 ? '.child' : age <= 17 ? '.teen' : ''}${year > now ? '.ahead' : ''}${year === now ? '.now' : ''}`, { type: 'button', 'data-year': year, 'data-sound': 'none', 'aria-label': `${year}, age ${age}` },
      h('b', `’${String(year).slice(2)}`), h('small', String(age)));
  });
  const said = h('p.nm-quiet');
  const paint = () => {
    for (const c of cells) c.classList.toggle('on', from && c.dataset.year >= from && c.dataset.year <= to);
    said.textContent = from ? whenText(born, from, to, today) : 'Press a year, or drag across several';
  };
  const grid = h('div.nm-years', cells);
  let start = 0;
  const yearAt = e => Number(document.elementFromPoint(e.clientX, e.clientY)?.closest('.nm-year')?.dataset.year) || 0;
  const take = year => {
    const a = Math.min(start, year), b = Math.max(start, year);
    if (a === from && b === to) return;
    [from, to] = [a, b]; sound('type', { gain: 0.5 }); paint();
  };
  grid.addEventListener('pointerdown', e => {
    const year = yearAt(e);
    if (e.button || !year) return;
    e.preventDefault(); grid.setPointerCapture(e.pointerId);
    start = year; from = to = 0; take(year);
  });
  grid.addEventListener('pointermove', e => { const year = start && yearAt(e); if (year) take(year); });
  grid.addEventListener('pointerup', () => { if (!start) return; start = 0; onPick(whenText(born, from, to, today)); });
  grid.addEventListener('pointercancel', () => { start = 0; });
  // from the keyboard: a press is that one year
  grid.addEventListener('click', e => {
    const year = Number(e.target.closest('.nm-year')?.dataset.year);
    if (e.detail || !year) return;
    from = to = year; paint(); onPick(whenText(born, from, to, today));
  });
  paint();
  return h('div.nm-strip', said, grid);
}
