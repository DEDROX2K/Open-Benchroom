// A plan's wires: every card on the calendar is joined to its task in the list, all the time (user, 2026-12-30).
import { createWires } from './wires.js';

/** createPlanWires({ grid, list, host }) -> { choose(id), hover(id), destroy() }. `list` holds the task list's shadow root. */
export function createPlanWires({ grid, list, host }) {
  const wires = createWires({ thin: true });
  let chosen = null, hovered = null, raf = 0;
  const tag = id => [...list.children].map(n => n.shadowRoot?.querySelector(`.tcol[data-id="${CSS.escape(id)}"]`)).find(Boolean);
  function joined(base) {
    const view = grid.getBoundingClientRect(), room = list.getBoundingClientRect(), out = [];
    const box = r => ({ x: Math.round(r.left - base.left), y: Math.round(r.top - base.top), w: Math.round(r.width), h: Math.round(r.height) });
    for (const card of grid.querySelectorAll('.kal-col .kal-ev')) {
      const id = card.dataset.id, end = tag(id);
      if (!end?.getClientRects().length || card.style.visibility === 'hidden') continue;
      const a = card.getBoundingClientRect(), b = end.getBoundingClientRect(), y1 = a.top + a.height / 2, y2 = b.top + b.height / 2;
      // only while both ends are on show, the list beside the calendar
      if (y1 < view.top + 32 || y1 > view.bottom || a.right > view.right + 1 || y2 < room.top || y2 > room.bottom || b.left < view.right) continue;
      out.push({ id, a: box(a), b: box(b), colour: card.style.getPropertyValue('--c') || '#00C875', lit: id === hovered || id === chosen, gutter: Math.round(view.right - base.left) + 48 });
    }
    return out;
  }
  // looked at every frame: either end may scroll, move or be redrawn
  function watch() {
    const room = host();
    if (room) {
      if (wires.el.parentNode !== room) room.append(wires.el);
      wires.draw(joined(room.getBoundingClientRect()), 80); // room for the upright runs to stand apart
    }
    raf = requestAnimationFrame(watch);
  }
  watch();
  return { choose(id) { chosen = id; }, hover(id) { hovered = id; }, destroy() { cancelAnimationFrame(raf); wires.destroy(); } };
}
