// The Habit loop (user's design, 2026-12-26): one habit a row, the lie that keeps it going hung under it in red, then why it
// matters and what to do about it. The flower at the end of a habit says how strong it is, 1 to 5. A plus under the last row opens a
// new one; with nothing written yet, one empty row is there to start in. Rows are lifted and dragged like everything
// else (drag.js). Played with the game-feel kit (docs/GAME-FEEL.md), under the same head as Fear and Calibration.
import { h, icon } from '../ui.js';
import { game, late, show, away } from '../game.js';
import { startDrag } from './drag.js';
import { leftEmpty } from '../rows.js';

export const FIELDS = [
  { id: 'habit', head: 'The habit', example: 'e.g. Late-night scrolling' },
  { id: 'lie', head: 'The lie I tell myself', example: 'The lie I tell myself' },
  { id: 'why', head: 'Why does it matter?', example: 'e.g. Money, status, future' },
  { id: 'solution', head: 'The solution?', example: 'e.g. Phone out of the bedroom' },
];
const LEVELS = 5, NOW = new Date().getFullYear();
// the rounded four-cornered mark at the start of a row, and the flower that holds the number
const MARK = '<svg viewBox="0 0 40 40" aria-hidden="true"><path fill="currentColor" d="M9 0C14 0 16 2 20 2S26 0 31 0C36 0 40 4 40 9C40 14 38 16 38 20S40 26 40 31C40 36 36 40 31 40C26 40 24 38 20 38S14 40 9 40C4 40 0 36 0 31C0 26 2 24 2 20S0 14 0 9C0 4 4 0 9 0Z"/></svg>';
const FLOWER = `<svg viewBox="0 0 32 32" aria-hidden="true"><g fill="currentColor"><circle cx="16" cy="16" r="12"/>${Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return `<circle cx="${(16 + 11 * Math.cos(a)).toFixed(1)}" cy="${(16 + 11 * Math.sin(a)).toFixed(1)}" r="5"/>`; }).join('')}</g></svg>`;
const newId = () => `l${Math.random().toString(36).slice(2, 9)}`;

/** `io`: { rows(), born(), change(id, field, value), remove(id), reorder(ids), back(), scroller, host }. Returns { el, update(), leave(), destroy() }. */
export function createLoopMap(io) {
  const g = game(), { beat, alive } = g;
  let arrived = false, blank = null, under = null; // the one empty row, only when there is one, and the row it sits under (user, 2026-12-27)

  const back = late(h('button.tc-home', { type: 'button', 'aria-label': 'Back to Compass', html: icon('chevron-left', 16), on: { click: () => io.back() } }));
  const title = late(h('h2.tc-title', 'Habit Loop'));
  const count = late(h('p.fr-bar', { role: 'status' }));
  const pixels = late(h('div.tc-pixels', { 'aria-hidden': 'true' }, Array.from({ length: 24 }, (_, i) => h('i' + ('110011001100001100110011'[i] === '1' ? '' : '.no'), { style: `animation-delay:${(i * 7 % 11) * 320}ms` }))));
  const age = h('div.lt-age', { hidden: true });
  document.body.append(age);

  const heads = [['habit', 'The habit'], ['why', 'Why does it matter?'], ['solution', 'The solution?']].map(([id, text]) => late(h(`div.lm-th.lm-th-${id}`, h('span', text))));
  const list = h('div.lm-rows');
  /** The empty row, under row `id` or at the bottom. */
  function open(id = null) {
    if (!blank) { blank = newId(); under = id; update(); }
    const row = list.querySelector(`[data-id="${blank}"]`);
    row.querySelectorAll('.gm-later').forEach(show);
    row.querySelector('.lm-box').focus();
  }
  const add = late(h('button.lm-add', { type: 'button', on: { click: () => open() } }, h('span', { html: icon('plus', 14) }), 'Add a habit'));
  const el = h('div.tc.lt.lm', h('header.tc-top', back, title, count, pixels),
    h('div.lm-main', h('div.lm-sheet', h('div.lm-grid.lm-heads', heads), list, add)));

  /** A box for a few words. It wraps, takes no line breaks, and Enter walks on. */
  function field(f, value) {
    const box = h('div.lm-box', { contenteditable: 'plaintext-only', role: 'textbox', 'aria-label': f.head, 'data-field': f.id, 'data-example': f.example, spellcheck: 'true' });
    box.textContent = value || '';
    return box;
  }

  function flower(node) {
    const badge = h('button.lm-level', { type: 'button', 'data-sound': 'progress', on: { click: () => { const n = (Number(node.dataset.level) + 1) % (LEVELS + 1); level(node, n); io.change(node.dataset.id, 'level', n); } } },
      h('span', { html: FLOWER }), h('b'));
    return badge;
  }
  function level(node, n) {
    node.dataset.level = n || 0;
    const badge = node.querySelector('.lm-level'), label = n ? `Strength ${n} of ${LEVELS}. Press to change` : 'How strong is it? Press to rate';
    badge.querySelector('b').textContent = n || '';
    badge.title = label; badge.setAttribute('aria-label', label);
  }

  function row(data) {
    const id = data.id;
    const [habit, lie, why, solution] = FIELDS.map(f => field(f, data[f.id]));
    const grip = h('button.lm-grip', { type: 'button', 'aria-label': 'Move this loop. Drag, or use the up and down arrows', title: 'Drag to move', html: icon('grip', 16) });
    const node = h('div.lm-grid.lm-row', { 'data-id': id });
    const drop = h('button.lm-drop', { type: 'button', 'aria-label': 'Remove this loop', title: 'Remove', html: icon('trash', 14), on: { click: async () => { node.style.pointerEvents = 'none'; await away([['wipe', node]]); io.remove(id); node.remove(); update(); } } });
    node.append(grip, h('i.lm-mark', { html: MARK }),
      h('div.lm-mine', late(h('div.lm-cell.lm-habit', habit, flower(node))), late(h('div.lm-lie', lie))),
      late(h('div.lm-cell.lm-why', h('span.lm-tag', FIELDS[2].head), why)),
      late(h('div.lm-cell.lm-solution', h('span.lm-tag', FIELDS[3].head), solution)),
      drop);
    level(node, data.level);
    if (id !== blank) node.dataset.card = id;

    const boxes = [habit, lie, why, solution];
    node.addEventListener('input', e => {
      const box = e.target, text = box.textContent.replace(/[\r\n]+/g, ' ').slice(0, 200);
      if (box.textContent !== text) box.textContent = text;
      if (!text) box.replaceChildren(); // so the example comes back
      if (id === blank) { // the empty row is a loop now
        if (!text) return;
        blank = under = null;
        node.dataset.card = id;
        io.change(id, box.dataset.field, text);
        save(); // it stays where it was written
        update();
        return;
      }
      io.change(id, box.dataset.field, text);
      tally();
    });
    node.addEventListener('keydown', e => {
      const i = boxes.indexOf(e.target);
      if (e.key !== 'Enter' || i < 0) return;
      e.preventDefault();
      if (boxes[i + 1]) boxes[i + 1].focus();
      else if (node.dataset.card) open(node.dataset.card); // the next one, right underneath
    });
    // left with nothing in it, the row goes; the only one stays
    leftEmpty(node, () => boxes.every(b => !b.textContent.trim()) && list.children.length > 1, async () => {
      await away([['wipe', node]]);
      if (!node.isConnected || node.contains(document.activeElement) || boxes.some(b => b.textContent.trim())) return node.getAnimations().forEach(a => a.cancel());
      if (node.dataset.id === blank) blank = under = null; else io.remove(node.dataset.id);
      node.remove(); update();
    });
    grip.addEventListener('pointerdown', e => { if (node.dataset.card) startDrag(e, { item: node, parts: () => node.children, list, scroller: el.querySelector('.lm-main'), host: io.host, onDrop: save }); });
    grip.addEventListener('keydown', e => {
      const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      const other = step && (step < 0 ? node.previousElementSibling : node.nextElementSibling);
      if (!other?.dataset.card || !node.dataset.card) return;
      e.preventDefault();
      list.insertBefore(node, step < 0 ? other : other.nextSibling);
      save(); grip.focus();
    });
    return node;
  }
  const save = () => {
    const last = list.querySelector(`[data-id="${blank}"]`);
    if (last) { list.append(last); under = null; } // after a move, the empty row waits at the bottom
    io.reorder([...list.children].filter(n => n.dataset.card).map(n => n.dataset.id));
  };

  function tally() {
    const n = io.rows().filter(r => r.habit?.trim()).length;
    count.textContent = `// ${n} ${n === 1 ? 'habit' : 'habits'} recorded`;
  }

  /** Follow the data without disturbing whoever is typing: rows are kept, only what changed is touched. */
  function update() {
    const born = io.born();
    age.hidden = !born; age.textContent = born ? `Age ${NOW - born} · Are you happy now?` : '';
    if (!io.rows().length) blank ||= newId(); // nothing yet: one row to write in
    const rows = [...io.rows()];
    if (blank) { const i = rows.findIndex(r => r.id === under); rows.splice(i < 0 ? rows.length : i + 1, 0, { id: blank }); }
    const have = new Map([...list.children].map(n => [n.dataset.id, n]));
    rows.forEach((r, i) => {
      let node = have.get(r.id);
      if (!node) { node = row(r); if (arrived) node.querySelectorAll('.gm-later').forEach(show); }
      else if (r.id !== blank) {
        level(node, r.level);
        for (const box of node.querySelectorAll('.lm-box')) if (box !== document.activeElement && box.textContent !== (r[box.dataset.field] || '')) box.textContent = r[box.dataset.field] || '';
      }
      have.delete(r.id);
      if (list.children[i] !== node) list.insertBefore(node, list.children[i] || null);
    });
    have.forEach(n => n.remove());
    tally();
  }

  async function play() {
    for (const part of [back, title, count, pixels, ...heads]) { if (!alive()) return; show(part); await beat(); }
    for (const part of list.querySelectorAll('.gm-later')) { if (!alive()) return; show(part); await beat(); }
    show(add); arrived = true;
    list.querySelectorAll('.gm-later').forEach(show);
    g.showOff(el);
  }

  update();
  play();
  async function leave() {
    el.style.pointerEvents = 'none'; age.hidden = true;
    await away([['wipe', [back, title, count, pixels, add]], ['wipe', [...heads, ...list.querySelectorAll('.lm-cell, .lm-lie')]]]);
  }
  return { el, update, leave, destroy() { g.destroy(); age.remove(); el.remove(); } };
}
