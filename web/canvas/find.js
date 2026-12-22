// Find on a board (Ctrl+F): matching cards are visited one by one, each selected and brought to the middle.
import { h, icon } from '../ui.js';

export function createBoardFind(screen) {
  let hits = [], at = 0;
  const input = h('input', { type: 'text', placeholder: 'Find on board', 'aria-label': 'Find on board', spellcheck: false });
  const count = h('span.cv-find-n', { role: 'status' });
  const button = (label, ic, run) => h('button.icon-btn', { type: 'button', title: label, 'aria-label': label, html: icon(ic, 14), on: { click: run } });
  const bar = h('div.cv-find', { hidden: true }, input, count,
    button('Previous', 'chevron-left', () => go(at - 1)), button('Next', 'chevron-right', () => go(at + 1)), button('Close', 'x', () => close()));
  screen.el.append(bar);

  function go(i) {
    if (!hits.length) return;
    at = (i + hits.length) % hits.length;
    const n = hits[at];
    screen.select(n.id);
    screen.centerOn(n.x + n.w / 2, n.y + (screen.els.get(n.id)?.offsetHeight || n.h || 120) / 2, Math.max(screen.view.z, .8));
    count.textContent = `${at + 1} of ${hits.length}`;
  }
  function search() {
    const q = input.value.trim().toLowerCase();
    hits = q ? screen.c.nodes.filter(n => String(n.text || '').toLowerCase().includes(q)).sort((a, b) => a.y - b.y || a.x - b.x) : [];
    count.textContent = q && !hits.length ? 'Nothing found' : '';
    go(0);
  }
  const open = () => { bar.hidden = false; input.focus(); input.select(); };
  const close = () => { bar.hidden = true; hits = []; input.value = ''; count.textContent = ''; };
  input.addEventListener('input', search);
  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); go(at + (e.shiftKey ? -1 : 1)); }
    if (e.key === 'Escape') close();
  });
  const onKey = e => {
    if (!screen.el.getClientRects().length) return; // this tab is in the background
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') { e.preventDefault(); open(); }
  };
  addEventListener('keydown', onKey);

  return { open, destroy() { removeEventListener('keydown', onKey); bar.remove(); } };
}
