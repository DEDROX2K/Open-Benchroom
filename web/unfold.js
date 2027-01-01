// A button opens into more buttons (docs/BOOT-SEQUENCE.md): each row is born in four frames (a sliver, a blank, struck
// through, done), one frame after the row above it; closing takes them back, last first. Styles in unfold.css.
import { h, icon } from './ui.js';
import { BEAT, still } from './game.js';
import { tune } from './sound.js';

const wait = () => new Promise(done => setTimeout(done, still() ? 0 : BEAT));
const DONE = 4;

/** One row: a button with its picture and words. `colour` is what it flashes. */
export function unfoldRow({ label, icon: pic, colour, run }) {
  return h('button.uf-row', { type: 'button', ...(colour ? { style: `--uf:${colour}` } : {}), on: { click: run } },
    h('span.uf-plus', { 'aria-hidden': 'true' }, '+'),
    h('span.uf-text', pic ? h('span.uf-pic', { html: icon(pic, 14) }) : null, h('span', label)));
}

/** The rows as one thing that opens and closes. `onFrame(n)` says how many rows are there, so neighbours can move. */
export function unfold(rows, { onFrame = () => {}, sound = true } = {}) {
  let turn = 0, open = false;
  const count = () => rows.filter(r => r.dataset.f).length;
  return {
    get isOpen() { return open; },
    async open() {
      if (open) return;
      open = true;
      const mine = ++turn;
      if (sound) tune('Menu blooms');
      for (let frame = 0; frame < DONE + rows.length - 1; frame++) {
        rows.forEach((row, i) => { const at = frame - i; if (at >= 0 && at < DONE) row.dataset.f = at + 1; });
        onFrame(count());
        await wait();
        if (mine !== turn) return;
      }
    },
    async close() {
      if (!open) return;
      open = false;
      const mine = ++turn;
      for (const row of [...rows].reverse()) {
        if (!row.dataset.f) continue;
        delete row.dataset.f;
        onFrame(count());
        await wait();
        if (mine !== turn) return;
      }
    },
  };
}
