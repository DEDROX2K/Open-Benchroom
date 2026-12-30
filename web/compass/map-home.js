// Throughline's home (user's tester, 2026-12-30: "a home page where I can create a new flow and write it all again").
// Each flow is a board of its own: open one, name it, start another, or delete one (with Undo).
import { h, icon, toast } from '../ui.js';
import { game, late, show, away, build } from '../game.js';
import { play as sound } from '../sound.js';
import { backButton } from './back.js';
import { liveNodes } from './map-data.js';

const written = n => ['title', 'text', 'alt'].some(f => String(n[f] ?? '').trim());
const when = at => new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** `io`: { list() -> [{ id, name, map }], open(id), create(), rename(id, name), remove(id, gone), back() }. */
export function createFlows(io) {
  const g = game(), { beat, alive } = g;
  const back = late(backButton(() => io.back()));
  const title = late(h('h2.tc-title', 'Throughline'));
  const fresh = late(h('button.nm-tool.go.nm-new', { type: 'button', 'data-sound': 'none', on: { click: () => { sound('add'); io.create(); } } }, h('span.nm-ic', { html: icon('plus', 14) }), h('span', 'New flow')));
  const rows = h('div.nm-flows');
  const el = h('div.tc.nm.nm-homepage', h('header.tc-top', back, title), h('div.nm-sheet', fresh, rows));

  function row(f) {
    const done = liveNodes(f.map).filter(written), last = Math.max(0, ...done.map(n => n.at || 0));
    const name = h('input.nm-flowname', { type: 'text', maxlength: 60, autocomplete: 'off', 'aria-label': 'Name of this flow', value: f.name });
    name.addEventListener('change', () => { if (name.value.trim()) io.rename(f.id, name.value.trim()); else name.value = f.name; });
    name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); name.blur(); } });
    return h('div.nm-flow', { 'data-id': f.id },
      h('div.nm-flowwords', name, h('p', done.length ? `${done.length} answered · last written ${when(last)}` : 'Nothing written yet')),
      h('button.nm-tool', { type: 'button', on: { click: () => io.open(f.id) } }, h('span', 'Open'), h('span.nm-ic', { html: icon('right', 14) })),
      h('button.nm-tool.nm-square', { type: 'button', 'data-sound': 'none', 'aria-label': `Delete ${f.name}`, title: 'Delete', html: icon('trash', 14), on: { click: () => {
        io.remove(f.id, true); sound('delete'); paint();
        toast(`“${f.name}” deleted`, { label: 'Undo', run: () => { io.remove(f.id, false); if (alive()) paint(); } }, '');
      } } }));
  }
  function paint() {
    const list = io.list();
    rows.replaceChildren(...list.map(row));
    if (!list.length) rows.append(h('p.nm-quiet', 'No flows. Start a new one.'));
  }

  return {
    el,
    async update() {
      paint();
      for (const part of [back, title, fresh]) { if (!alive()) return; show(part); await beat(); }
      if (alive()) build([...rows.children]);
    },
    async leave() { el.style.pointerEvents = 'none'; await away([['wipe', [back, title, fresh]], ['wipe', rows]]); },
    destroy() { g.destroy(); el.remove(); },
  };
}
