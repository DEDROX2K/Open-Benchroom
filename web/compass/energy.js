// Energy Ledger (web/compass/energy-data.js): one day at a time, what drained you on the left and what restored you on the
// right, each with how much of you it took or gave (one to three squares, never pre-rated). Days run along the top;
// anything written before can be pressed in again, and what keeps coming back is listed underneath. No score, no advice,
// and nothing is sent to the AI. Played with the game-feel kit (docs/GAME-FEEL.md), under the same head as the Habit loop.
import { h, icon, toast } from '../ui.js';
import { backButton } from './back.js';
import { game, late, show, away } from '../game.js';
import { play as sound } from '../sound.js';
import { leftEmpty } from '../rows.js';
import { SIDES, SIZES, RECENT, shiftDay, weight, entriesOn, daysUpTo, comesBack, picks } from './energy-data.js';

const STRIP = 14; // days shown at once; a phone shows the last seven of them (compass.css)
const BAR = 9;    // the most a day's bar holds: three things of the largest size
const newId = () => `e${Math.random().toString(36).slice(2, 9)}`;
const date = (day, as) => new Date(`${day}T12:00`).toLocaleDateString('en-GB', as);

/** `io`: { list(), today(), save(entry), remove(id) -> undo, back() }. Returns { el, update(), leave(), destroy() }. */
export function createEnergy(io) {
  const g = game(), { beat, alive } = g;
  let day = io.today(), end = day, arrived = false;
  const blanks = new Map(); // the empty row waiting in each column, never saved: side -> { id, under }

  const back = late(backButton(() => io.back()));
  const title = late(h('h2.tc-title', 'Energy Ledger'));
  const pixels = late(h('div.tc-pixels', { 'aria-hidden': 'true' }, Array.from({ length: 24 }, (_, i) => h('i' + ('110011001100001100110011'[i] === '1' ? '' : '.no'), { style: `animation-delay:${(i * 7 % 11) * 320}ms` }))));

  // ---------- the days ----------
  const strip = h('div.en-days', { role: 'group', 'aria-label': 'Days' });
  const older = h('button.en-turn', { type: 'button', title: 'Earlier days', 'aria-label': 'Earlier days', html: icon('chevron-left', 16), on: { click: () => turn(-7) } });
  const newer = h('button.en-turn', { type: 'button', title: 'Later days', 'aria-label': 'Later days', html: icon('chevron-right', 16), on: { click: () => turn(7) } });
  const week = late(h('div.en-week', older, strip, newer));
  const named = h('h3.en-day', { role: 'status' });
  const key = h('p.en-key', 'Squares: how much of you it took or gave, one to three.');

  function turn(n) {
    const today = io.today();
    end = shiftDay(end, n) > today ? today : shiftDay(end, n);
    paintDays();
  }
  function pick(d) {
    if (d === day) return;
    day = d; blanks.clear();
    for (const c of columns) c.list.replaceChildren();
    update();
  }
  function paintDays() {
    for (const c of columns) { // each column's total for the day, kept up as you write
      const n = entriesOn(io.list(), day, c.side.id).reduce((t, e) => t + weight(e), 0);
      c.el.querySelector('header span').textContent = n ? `${c.side.head} ${n}` : c.side.head;
    }
    const today = io.today();
    newer.disabled = end >= today;
    strip.replaceChildren(...daysUpTo(io.list(), end, STRIP).map(d => {
      const label = `${date(d.day, { weekday: 'long', day: 'numeric', month: 'long' })}: drained ${d.drain}, restored ${d.restore}`;
      const bar = (cls, n) => h(`i.${cls}`, { style: `height:${Math.round(Math.min(n, BAR) / BAR * 32)}px` });
      return h('button.en-d', { type: 'button', title: label, 'aria-label': label, 'aria-pressed': String(d.day === day), on: { click: () => pick(d.day) } },
        h('span.en-up', bar('restore', d.restore)), h('span.en-down', bar('drain', d.drain)), h('small', date(d.day, { weekday: 'narrow' })), h('b', date(d.day, { day: 'numeric' })));
    }));
  }

  // ---------- the two columns ----------
  const columns = SIDES.map(side => {
    const list = h('div.en-rows');
    const chips = h('div.en-picks');
    const add = h('button.en-add', { type: 'button', on: { click: () => open(side.id) } }, h('span', { html: icon('plus', 14) }), h('span', 'Add'));
    const el = late(h(`section.en-col.en-${side.id}`, { 'aria-label': side.head },
      h('header', h('h3', side.ask), h('span', side.head)), list, add, chips));
    return { side, list, chips, el };
  });
  const column = id => columns.find(c => c.side.id === id);

  /** The empty row of a column, under row `under` or at the bottom. */
  function open(id, under = null) {
    if (!blanks.has(id)) { blanks.set(id, { id: newId(), under }); update(); }
    column(id).list.querySelector(`[data-id="${blanks.get(id).id}"] input`).focus();
  }
  const stored = id => io.list().find(e => e.id === id && !e.gone);

  function row(data, side) {
    const id = data.id;
    const input = h('input.en-text', { type: 'text', value: data.text || '', maxlength: 120, autocomplete: 'off', placeholder: side.example, 'aria-label': side.ask });
    const sizes = h('div.en-size', { role: 'radiogroup', 'aria-label': 'How much of you' }, SIZES.map((label, i) =>
      h('button', { type: 'button', role: 'radio', title: label, 'aria-label': label, on: { click: () => {
        const e = stored(id);
        if (!e) return input.focus(); // nothing to rate yet
        const size = e.size === i + 1 ? 0 : i + 1; // pressed again, it is not rated
        io.save({ ...e, size, at: Date.now() });
        paintSize(node, size); paintDays();
      } } }, h('i'))));
    const bin = h('button.en-bin', { type: 'button', title: 'Remove', 'aria-label': 'Remove this', 'data-sound': 'delete', html: icon('trash', 14), on: { click: async () => {
      node.style.pointerEvents = 'none';
      await away([['wipe', node]]);
      if (blanks.get(side.id)?.id === id) blanks.delete(side.id);
      const undo = stored(id) ? io.remove(id) : null;
      node.remove(); update();
      if (undo) toast('Removed', { label: 'Undo', run: () => { undo(); if (alive()) update(); } });
    } } });
    const node = h('div.en-row', { 'data-id': id }, input, sizes, bin);
    paintSize(node, data.size);

    input.addEventListener('input', () => {
      const e = stored(id);
      if (!e && !input.value.trim()) return;
      if (blanks.get(side.id)?.id === id) blanks.delete(side.id);
      io.save({ ...(e || { id, day, side: side.id, size: 0 }), text: input.value, at: Date.now() });
      paintDays();
    });
    input.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.isComposing || !input.value.trim()) return;
      e.preventDefault();
      const next = node.nextElementSibling;
      if (next && !next.querySelector('input').value.trim()) return next.querySelector('input').focus();
      blanks.delete(side.id);
      open(side.id, id); // the next one, right underneath
    });
    // left with nothing in it, the row goes; a column's only one stays
    leftEmpty(node, () => !input.value.trim() && column(side.id).list.children.length > 1, async () => {
      await away([['wipe', node]]);
      if (!node.isConnected || node.contains(document.activeElement) || input.value.trim()) return node.getAnimations().forEach(a => a.cancel());
      if (blanks.get(side.id)?.id === id) blanks.delete(side.id); else if (stored(id)) io.remove(id);
      node.remove(); update();
    });
    return node;
  }
  function paintSize(node, size) {
    node.querySelectorAll('.en-size button').forEach((b, i) => {
      b.setAttribute('aria-checked', String(size === i + 1));
      b.classList.toggle('on', i < size);
    });
  }

  /** Follow the data without disturbing whoever is typing: rows are kept, only what changed is touched. */
  function rows({ side, list }) {
    // a row emptied of its words is still on screen until it is left
    const mine = io.list().filter(e => !e.gone && e.day === day && e.side === side.id);
    if (!mine.length && !blanks.has(side.id)) blanks.set(side.id, { id: newId(), under: null });
    const blank = blanks.get(side.id);
    const all = [...mine];
    if (blank) { const i = all.findIndex(e => e.id === blank.under); all.splice(i < 0 ? all.length : i + 1, 0, { id: blank.id }); }
    // what is already on screen keeps its place
    const have = new Map([...list.children].map(n => [n.dataset.id, n]));
    let before = null;
    for (const data of all) {
      let node = have.get(data.id);
      if (!node) {
        node = row(data, side);
        list.insertBefore(node, before ? before.nextSibling : list.firstChild);
      } else {
        const input = node.querySelector('input');
        if (data.id !== blank?.id && input !== document.activeElement && input.value !== (data.text || '')) input.value = data.text || '';
        if (data.id !== blank?.id) paintSize(node, data.size);
      }
      have.delete(data.id);
      before = node;
    }
    have.forEach(n => n.remove());
  }

  function paintPicks({ side, chips }) {
    const list = picks(io.list(), side.id, day, io.today());
    chips.replaceChildren(...(list.length ? [h('small', 'Again today?'), ...list.map(p => h('button.en-pick', { type: 'button', 'data-sound': 'none', on: { click: () => {
      blanks.delete(side.id);
      io.save({ id: newId(), day, side: side.id, text: p.text, size: p.size, at: Date.now() });
      sound('add'); update();
    } } }, h('span', { html: icon('plus', 14) }), h('span', p.text)))] : []));
    if (day !== io.today() && list.length) chips.firstChild.textContent = 'Also that day?';
  }

  // ---------- what comes back ----------
  const repeats = late(h('section.en-back', { 'aria-label': 'What comes back' }));
  function paintRepeats() {
    const found = SIDES.map(side => ({ side, list: comesBack(io.list(), side.id, io.today()) }));
    repeats.hidden = !found.some(f => f.list.length);
    repeats.replaceChildren(h('h3', `Comes back, last ${RECENT} days`), h('div.en-two', found.map(({ side, list }) =>
      h(`ul.en-${side.id}`, list.map(p => h('li', h('i', { 'aria-hidden': 'true' }), h('span', p.text), h('b', `${p.days} days`)))))));
  }

  const el = h('div.tc.en', h('header.tc-top', back, title, pixels),
    h('div.tc-main', h('div.en-sheet', week, named, key, h('div.en-two', columns.map(c => c.el)), repeats)));

  /** What depends on every entry, not on the rows being typed in. */
  function totals() {
    paintDays();
    columns.forEach(paintPicks);
    paintRepeats();
  }
  function update() {
    named.textContent = day === io.today() ? 'Today' : date(day, { weekday: 'long', day: 'numeric', month: 'long' });
    columns.forEach(rows);
    totals();
  }
  // the chips and the list of repeats wait for the writing to be left, so nothing jumps while a word is half typed
  el.addEventListener('focusout', () => setTimeout(() => { if (alive() && !el.querySelector('.en-text:focus')) totals(); }, 200));

  async function start() {
    for (const part of [back, title, pixels, week, ...columns.map(c => c.el), repeats]) { if (!alive()) return; show(part); await beat(); }
    arrived = true;
    g.showOff(el);
  }

  update();
  start();
  return {
    el,
    update() {
      update();
      if (arrived) el.querySelectorAll('.gm-later').forEach(show);
    },
    async leave() {
      el.style.pointerEvents = 'none';
      await away([['wipe', [back, title, pixels]], ['wipe', [week, named, key]], ['wipe', [...columns.map(c => c.el), repeats]]]);
    },
    destroy() { g.destroy(); el.remove(); },
  };
}
