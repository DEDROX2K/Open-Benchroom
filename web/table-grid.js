// The size grid under the Table button in Pages: point at a cell to choose columns × rows, click to insert.
import { h, vanish } from './ui.js';

const COLS = 10, ROWS = 5;

export function pickTable(anchor, done) {
  const open = document.querySelector('.tblg:not([data-closing])');
  if (open) return vanish(open); // the button again closes it
  let c = 1, r = 1;
  const label = h('div.tblg-size', { 'aria-live': 'polite' });
  const cells = Array.from({ length: COLS * ROWS }, (_, i) => h('button.tblg-cell', { type: 'button', tabindex: '-1',
    on: { pointerenter: () => mark(i % COLS + 1, Math.floor(i / COLS) + 1), click: () => take(i % COLS + 1, Math.floor(i / COLS) + 1) } }));
  const el = h('div.tblg', { role: 'dialog', 'aria-label': 'Table size', tabindex: '-1', on: { pointerdown: e => e.preventDefault() } }, h('div.tblg-grid', cells), label);
  function mark(cols, rows) {
    c = cols; r = rows;
    cells.forEach((cell, i) => cell.classList.toggle('on', i % COLS < c && Math.floor(i / COLS) < r));
    cells.forEach((cell, i) => cell.setAttribute('aria-label', `${i % COLS + 1} columns by ${Math.floor(i / COLS) + 1} rows`));
    label.textContent = `${c} × ${r}`;
  }
  function close() { vanish(el); removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onDown, true); removeEventListener('hashchange', close); }
  function take(cols, rows) { close(); done(cols, rows); }
  const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  function onKey(e) {
    if (!el.isConnected) return close();
    if (e.key === 'Escape') close();
    else if (e.key === 'Enter') take(c, r);
    else if (STEP[e.key]) mark(Math.max(1, Math.min(COLS, c + STEP[e.key][0])), Math.max(1, Math.min(ROWS, r + STEP[e.key][1])));
    else return;
    e.preventDefault(); e.stopPropagation();
  }
  const onDown = e => { if (!el.contains(e.target) && !anchor.contains(e.target)) close(); };
  mark(1, 1);
  document.body.append(el);
  const box = anchor.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, box.left))}px`;
  const floor = window.visualViewport?.height || innerHeight;
  el.style.top = `${box.bottom + 4 + el.offsetHeight > floor ? Math.max(8, box.top - el.offsetHeight - 4) : box.bottom + 4}px`;
  addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', onDown, true);
  addEventListener('hashchange', close);
}
