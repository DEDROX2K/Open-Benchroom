// The Loop map (user's picture, 2026-12-24): a habit, what triggers it, and the lie told to keep it, one loop a row.
// Played with the game-feel kit (docs/GAME-FEEL.md). Rows are lifted and dragged like everything else (drag.js).
import { h, icon } from '../ui.js';
import { game, late, show, away } from '../game.js';
import { startDrag } from './drag.js';

export const FIELDS = [
  { id: 'habit', head: 'The habit', example: 'e.g. Late-night scrolling' },
  { id: 'trigger', head: 'The trigger', example: 'e.g. Feeling behind at 9pm' },
  { id: 'lie', head: 'The lie I tell myself', example: 'e.g. ‘I earned a break today’' },
];
// the four-leaf mark at the start of a row
const LEAF = '<svg viewBox="0 0 40 40" aria-hidden="true"><g fill="currentColor"><circle cx="13" cy="13" r="13"/><circle cx="27" cy="13" r="13"/><circle cx="13" cy="27" r="13"/><circle cx="27" cy="27" r="13"/></g></svg>';

/** `io`: { rows(), add(), change(id, field, text), remove(id), reorder(ids), back(), scroller, host }. Returns { el, update(), destroy() }. */
export function createLoopMap(io) {
  const g = game(), { beat, alive } = g;
  let query = '', folded = false, shape = null, arrived = false, blank = null;

  const back = late(h('button.lm-back', { type: 'button', 'aria-label': 'Back to Compass', html: icon('chevron-left', 16), on: { click: () => io.back() } }));
  const title = late(h('h2.lm-title', 'Loop map'));
  const count = late(h('p.lm-count', { role: 'status' }));
  const search = h('input', { type: 'text', placeholder: 'Search', 'aria-label': 'Search your loops', autocomplete: 'off', on: { input: e => { query = e.target.value.trim().toLowerCase(); filter(); } } });
  const searchBox = late(h('label.lm-search', h('span', { html: icon('search', 16) }), search));
  const foldIcon = h('span', { html: icon('collapse', 16) }), foldWord = h('span', 'Collapse');
  const fold = late(h('button.lm-fold', { type: 'button', 'aria-pressed': 'false', on: { click: async () => {
    const closing = !folded;
    folded = closing;
    const gone = closing ? await away([['wipe', [...el.querySelectorAll('.lm-trigger, .lm-lie')]]]) : null;
    el.classList.toggle('folded', folded);
    gone?.();
    fold.setAttribute('aria-pressed', String(folded));
    foldWord.textContent = folded ? 'Expand' : 'Collapse';
    foldIcon.innerHTML = icon(folded ? 'expand' : 'collapse', 16);
  } } }, foldIcon, foldWord));
  const heads = FIELDS.map(f => late(h(`div.lm-th.lm-${f.id}`, f.head)));
  const list = h('div.lm-rows');
  const more = late(h('button.lm-add', { type: 'button', 'aria-label': 'Add a loop', title: 'Add a loop', html: icon('plus', 16), on: { click: () => add() } }));
  const el = h('div.lm',
    h('header.lm-top', back, title, count, h('span.lm-space'), searchBox, fold),
    h('div.lm-grid.lm-heads', heads), list, h('div.lm-grid', more));

  function add() {
    if (blank) { io.change(blank, 'habit', ''); blank = null; } // the empty first row becomes a real one
    const id = io.add();
    search.value = query = '';
    update();
    list.querySelector(`[data-id="${id}"] input`)?.focus();
  }

  function row(data) {
    const id = data.id;
    const inputs = FIELDS.map((f, i) => {
      const input = h('input', { type: 'text', maxlength: 200, value: data[f.id] || '', placeholder: f.example, 'aria-label': f.head, autocomplete: 'off' });
      input.dataset.field = f.id;
      input.addEventListener('input', () => { if (blank === id) blank = null; io.change(id, f.id, input.value); tally(); });
      // Enter walks along the loop, and at its end starts the next one
      input.addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); if (inputs[i + 1]) inputs[i + 1].focus(); else add(); });
      return input;
    });
    const grip = h('button.lm-grip', { type: 'button', 'aria-label': 'Move this loop. Drag, or use the up and down arrows', title: 'Drag to move', html: icon('grip', 16) });
    const node = h('div.lm-grid.lm-row', { 'data-card': id, 'data-id': id },
      grip, h('i.lm-leaf', { html: LEAF }),
      FIELDS.map((f, i) => late(h(`label.lm-cell.lm-${f.id}`, h('span.lm-tag', f.head), inputs[i]))),
      h('button.lm-drop', { type: 'button', 'aria-label': 'Remove this loop', title: 'Remove', html: icon('x', 16), on: { click: async () => { node.style.pointerEvents = 'none'; await away([['wipe', node]]); io.remove(id); update(); } } }));
    grip.addEventListener('pointerdown', e => { if (!query && blank !== id) startDrag(e, { item: node, list, scroller: io.scroller, host: io.host, onDrop: save }); });
    grip.addEventListener('keydown', e => {
      const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      const other = step && (step < 0 ? node.previousElementSibling : node.nextElementSibling);
      if (!other || query) return;
      e.preventDefault();
      list.insertBefore(node, step < 0 ? other : other.nextSibling);
      save(); grip.focus();
    });
    return node;
  }
  const save = () => { const ids = [...list.children].map(n => n.dataset.id); shape = ids.join(); io.reorder(ids); };

  function tally() {
    const n = io.rows().filter(r => r.habit?.trim()).length;
    count.textContent = `// ${n} ${n === 1 ? 'habit' : 'habits'} recorded`;
  }
  function filter() {
    for (const node of list.children) node.hidden = !!query && ![...node.querySelectorAll('input')].some(x => x.value.toLowerCase().includes(query));
    el.classList.toggle('searching', !!query);
  }

  /** Follow the data without disturbing whoever is typing. */
  function update() {
    let rows = io.rows();
    if (!rows.length) { blank ||= `l${Math.random().toString(36).slice(2, 9)}`; rows = [{ id: blank }]; } else if (rows.some(r => r.id === blank)) blank = null;
    const next = rows.map(r => r.id).join();
    if (next !== shape) {
      shape = next;
      list.replaceChildren(...rows.map(row));
      if (arrived) list.querySelectorAll('.gm-later').forEach(show);
    } else rows.forEach((r, i) => { for (const input of list.children[i].querySelectorAll('input')) if (input !== document.activeElement) input.value = r[input.dataset.field] || ''; });
    tally(); filter();
  }

  async function play() {
    for (const part of [back, title, count, searchBox, fold, ...heads]) { if (!alive()) return; show(part); await beat(); }
    for (const cell of list.querySelectorAll('.gm-later')) { if (!alive()) return; show(cell); await beat(); }
    arrived = true;
    list.querySelectorAll('.gm-later').forEach(show);
    show(more);
    g.showOff(el);
  }

  update();
  play();
  async function leave() {
    el.style.pointerEvents = 'none';
    await away([['wipe', [back, title, count, searchBox, fold]], ['wipe', [...heads, ...list.querySelectorAll('.lm-cell')]], ['shrink', more]]);
  }
  return { el, update, leave, destroy() { g.destroy(); el.remove(); } };
}
