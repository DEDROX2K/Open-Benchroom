// Throughline's two questions of time (user, 2026-12-29): when you were born, asked once, and "when was it?", answered
// by pressing or dragging along your own years. The maths is in map-data.js; what is kept is data.map.born and n.when.
import { h } from '../ui.js';
import { game, late, show, build } from '../game.js';
import { play as sound } from '../sound.js';
import { whenText, yearsOf } from './map-data.js';

const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'long' }));

/**
 * The first screen, played as the way into Compass is (intro.js): the question on its card, the squares, the answer
 * underneath. The year is written, then the month is pressed. done({ y, m }) or done(null) for "not now".
 */
export function createBirth({ today, done }) {
  const g = game(), { beat, alive } = g;
  const now = Number(today.slice(0, 4)), first = now - 100, latest = now - 8;
  const sliver = late(h('div.gm-sliver', { 'aria-hidden': 'true' }));
  const words = h('div'), card = late(h('div.gm-card', words)), squares = g.squares();
  const input = late(h('input.gm-input', { type: 'text', inputmode: 'numeric', maxlength: 4, placeholder: 'Enter the year', 'aria-label': 'The year you were born', autocomplete: 'off', on: { input: () => { input.value = input.value.replace(/\D/g, ''); } } }));
  const send = g.button('button.gm-send', 'send', 'Send', { type: 'submit' });
  const form = h('form.gm-form', { on: { submit: e => {
    e.preventDefault();
    const y = Number(input.value);
    if (y < first || y > latest) return input.focus();
    askMonth(y);
  } } }, input, send);
  const months = h('div.nm-months', { hidden: true });
  const back = g.button('button.nm-back', 'back', 'Back', { on: { click: () => askYear() } });
  const skip = g.button('button.nm-later', 'right', 'Not now', { on: { click: () => done(null) } });
  const nav = h('div.nm-born-nav', back, skip);
  const el = h('div.gm-stage.nm-way.nm-born', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'When were you born?' },
    h('div.gm-strip', sliver, card, squares.el), h('div.gm-answers', form, months, nav));

  const ask = text => { const line = g.say('h2', text); words.replaceChildren(line); return line; };
  async function askYear() {
    back.hidden = true; months.hidden = true; form.hidden = false;
    const line = ask('Which year were you born? Your childhood and teens fill themselves in from it.');
    await line.enter(); if (!alive()) return;
    show(input); input.focus({ preventScroll: true }); await send.enter();
  }
  async function askMonth(y) {
    form.hidden = true; back.hidden = false; months.hidden = false;
    months.replaceChildren(...MONTHS.map((name, i) => h('button.nm-month', { type: 'button', on: { click: () => done({ y, m: i + 1 }) } }, name)));
    build(months.children);
    squares.fill();
    ask(`And the month, in ${y}?`).enter();
    await back.enter();
  }

  return {
    el,
    async start() {
      await beat(); if (!alive()) return;
      show(sliver); await beat(); show(card); await beat(2);
      squares.pattern(); skip.enter();
      await askYear();
    },
    destroy() { g.destroy(); el.remove(); },
  };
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
