// Lift and drag, the app's one way of moving things (docs/DESIGN-SYSTEM.md, "Moving things"), for Compass's cards.
const EASE = 'cubic-bezier(.2, .8, .2, 1)';

function flip(list, skip, change) {
  const els = [...list.children].filter(x => x !== skip);
  const first = new Map(els.map(x => [x, x.getBoundingClientRect().top]));
  els.forEach(x => x.getAnimations().forEach(a => a.cancel()));
  change();
  for (const x of els) { const dy = first.get(x) - x.getBoundingClientRect().top; if (Math.abs(dy) >= .5) x.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 190, easing: EASE }); }
}

/**
 * e: the pointerdown on a handle. item: the thing being carried. list: where it can land. scroller: scrolls near its edges.
 * fromOutside: the item comes from the library, so it stays there and a gap is made in `list` once the pointer reaches it.
 * onDrop(index): called when it lands, with its place among the list's cards.
 */
export function startDrag(e, { item, list, scroller, fromOutside = false, onDrop, host = document.body }) {
  if (e.button !== 0) return;
  e.preventDefault();
  const rect = item.getBoundingClientRect(), home = item.nextSibling;
  const d = { x: e.clientX, y: e.clientY, dx: e.clientX - rect.left, dy: e.clientY - rect.top, ghost: null, gap: null, raf: 0 };
  const paint = () => { d.ghost.style.transform = `translate3d(${d.x - d.dx}px, ${d.y - d.dy}px, 0) scale(1.015) rotate(.35deg)`; };
  const place = () => {
    const s = scroller.getBoundingClientRect(), edge = 72;
    if (d.y < s.top + edge) scroller.scrollTop -= Math.ceil((s.top + edge - d.y) / 5);
    else if (d.y > s.bottom - edge) scroller.scrollTop += Math.ceil((d.y - s.bottom + edge) / 5);
    const box = list.getBoundingClientRect();
    if (fromOutside && (d.x < box.left || d.x > box.right)) { if (d.gap.parentNode) flip(list, d.gap, () => d.gap.remove()); return; }
    const cy = d.y - d.dy + Math.min(rect.height, 80) / 2;
    const others = [...list.children].filter(x => x !== d.gap && x.dataset.card);
    const before = others.find(x => { const b = x.getBoundingClientRect(); return cy < b.top + b.height / 2; }) || null;
    const ref = before || others[others.length - 1]?.nextSibling || null;
    if (d.gap.parentNode === list && (ref === d.gap || ref === d.gap.nextSibling)) return;
    flip(list, d.gap, () => list.insertBefore(d.gap, ref));
  };
  const lift = () => {
    d.ghost = item.cloneNode(true);
    const from = item.querySelectorAll('textarea, input'); d.ghost.querySelectorAll('textarea, input').forEach((x, i) => { x.value = from[i].value; x.tabIndex = -1; });
    d.ghost.classList.add('cm-ghost'); d.ghost.style.width = `${rect.width}px`;
    host.append(d.ghost); play('lift');
    d.gap = fromOutside ? item.cloneNode(false) : item;
    if (fromOutside) { d.gap.style.height = `${Math.min(rect.height, 80)}px`; d.gap.dataset.card = ''; }
    d.gap.classList.add('cm-gap');
    document.body.classList.add('cm-dragging'); document.activeElement?.blur?.();
    const tick = () => { paint(); place(); d.raf = requestAnimationFrame(tick); };
    tick();
  };
  const move = ev => {
    d.x = ev.clientX; d.y = ev.clientY;
    if (!d.ghost && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 4) lift();
  };
  const end = commit => {
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true);
    removeEventListener('pointercancel', up, true); removeEventListener('keydown', key, true);
    cancelAnimationFrame(d.raf);
    if (!d.ghost) return;
    play('drop');
    const landed = commit && d.gap.parentNode === list;
    if (!landed) { if (fromOutside) d.gap.remove(); else list.insertBefore(item, home); }
    const to = (landed || !fromOutside ? d.gap : item).getBoundingClientRect();
    const done = () => {
      d.ghost.remove(); document.body.classList.remove('cm-dragging');
      const index = landed ? [...list.children].filter(x => x.dataset.card !== undefined).indexOf(d.gap) : -1;
      if (fromOutside) d.gap.remove(); else item.classList.remove('cm-gap');
      if (landed) onDrop(index);
    };
    d.ghost.animate([{ transform: d.ghost.style.transform }, { transform: `translate3d(${to.left}px, ${to.top}px, 0)` }], { duration: 200, easing: EASE }).finished.then(done, done);
  };
  const up = ev => end(ev.type !== 'pointercancel');
  const key = ev => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(false); } };
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true);
  addEventListener('pointercancel', up, true); addEventListener('keydown', key, true);
}import { play } from '../sound.js';

