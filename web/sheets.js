// The pages of a file (user, 2026-12-27), up to four, for page files and boards alike. Bottom right: a small pile of
// sheets, one for each page. Press it and the pages lie side by side, the open one raised, with arrows, its name and a
// bin underneath. Press anywhere else (or Escape) and they pile up again. The screen keeps the pages; this only shows
// them and reports picks. Styles in sheets.css.
import { h } from './ui.js';
import { build, away } from './game.js';
import { play } from './sound.js';

export const MAX_SHEETS = 4;
const NTH = ['1st', '2nd', '3rd', '4th'];
const arrowSvg = d => `<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ARROW = { left: arrowSvg('M17 6H1M6 1 1 6l5 5'), right: arrowSvg('M1 6h16M12 1l5 5-5 5') };
const BIN = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M1 1h14v2H1zM2 5h12l-1.5 10h-9z" fill="currentColor"/></svg>';
const BEHIND = [[0, 0], [2, 2], [4, 4], [6, 2]]; // where each sheet of the pile sits, front first

const rect = (cls, x, y, w, ht, rx = 0) => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${ht}"${rx ? ` rx="${rx}"` : ''}/>`;
const svg = (w, ht, body) => `<svg width="${w}" height="${ht}" viewBox="0 0 ${w} ${ht}" aria-hidden="true">${body}</svg>`;
// in the pile: half the size, drawn for it (not scaled down), so its text lines stay sharp
const SMALL = svg(28, 36, rect('sh-shadow', 1, 1, 27, 35) + rect('sh-face', 0.5, 0.5, 26, 34) + rect('sh-ink', 3, 3, 21, 5)
  + [11, 15, 19, 23, 27].map(y => rect('sh-ink', 3, y, 21, 1)).join(''));
const SHEET = svg(55, 71, rect('sh-shadow', 2, 2, 53, 69, 1) + rect('sh-face', 0.5, 0.5, 52, 68, 1) + rect('sh-ink', 5, 6, 43, 9)
  + [20, 26, 32, 38, 44, 50].map(y => rect('sh-ink', 5, y, 43, 1)).join(''));
const NEW = svg(55, 71, rect('sh-slot', 0.5, 0.5, 52, 68, 1) + rect('sh-plus', 20, 34, 13, 1) + rect('sh-plus', 26, 28, 1, 13));

/** opts: { count(), current(), pick(i), add(), remove(i), surface() (what shows the open page) }. Call paint() whenever the pages change. */
export function pageSheets(opts) {
  const el = h('nav.sheets', { 'aria-label': 'Pages of this file' });
  let open = false, leaving = false;

  // nothing blips (user, 2026-12-28): the open sheet and what it shows are born again; a deleted one shuts first
  const surface = () => [...(opts.surface?.() || [])];
  const arrive = () => build([el.querySelector('.sheets-page.on'), ...surface()].filter(Boolean));
  const turn = async i => { if (leaving) return; await opts.pick(i); arrive(); }; // a board turns its page in its own time
  async function drop() {
    if (leaving) return;
    leaving = true; play('delete');
    const back = await away([['wipe', [el.querySelector('.sheets-page.on'), ...surface()]]]);
    back(); leaving = false; await opts.remove(opts.current()); arrive();
  }

  const stack = () => h('button.sheets-pile', { type: 'button', title: opts.count() > 1 ? `${opts.count()} pages` : 'Pages', 'aria-label': 'Show the pages', 'aria-expanded': 'false', on: { click: () => show() } },
    BEHIND.slice(0, opts.count()).map(([x, y], i) => h('span', { style: { left: `${x}px`, top: `${y}px`, zIndex: 4 - i }, html: SMALL })));

  const spread = () => {
    const n = opts.count(), at = opts.current();
    const thumbs = Array.from({ length: n }, (_, i) => h(`button.sheets-page${i === at ? '.on' : ''}`, { type: 'button', title: `${NTH[i]} page`, 'aria-label': `${NTH[i]} page`, 'aria-current': i === at ? 'page' : null, html: SHEET, on: { click: () => { if (i !== opts.current()) turn(i); } } }));
    if (n < MAX_SHEETS) thumbs.push(h('button.sheets-page.new', { type: 'button', title: 'New page', 'aria-label': 'New page', html: NEW, on: { click: async () => { play('add'); await opts.add(); arrive(); } } }));
    const arrow = (dir, to, label) => h(`button.sheets-${dir}`, { type: 'button', title: label, 'aria-label': label, disabled: to < 0 || to >= n, html: ARROW[dir], on: { click: () => turn(to) } });
    return [h('div.sheets-row', thumbs), h('div.sheets-bar',
      arrow('left', at - 1, 'Page before'),
      h('b', { role: 'status' }, `${NTH[at]} page`),
      h('button.sheets-bin', { type: 'button', title: n > 1 ? 'Delete this page' : 'A file keeps at least one page', 'aria-label': 'Delete this page', disabled: n < 2, html: BIN, on: { click: drop } }),
      arrow('right', at + 1, 'Page after'))];
  };

  function paint() {
    el.classList.toggle('open', open);
    el.replaceChildren(...(open ? spread() : [stack()]));
  }
  function show() {
    open = true; paint(); play('open');
    build([...el.querySelectorAll('.sheets-page'), el.querySelector('.sheets-bar')]);
  }
  async function hide() {
    if (!open || leaving) return;
    leaving = true;
    const back = await away([['wipe', [...el.querySelectorAll('.sheets-page'), el.querySelector('.sheets-bar')]]]);
    back(); leaving = false; open = false; paint();
    build([el.firstChild]);
  }
  const onScreen = () => el.getClientRects().length > 0;
  // a press that redrew the pager has a target that is no longer in it, so look at where the press went
  const outside = e => { if (open && onScreen() && !e.composedPath().includes(el) && !e.target.closest?.('#toast')) hide(); };
  const onKey = e => { if (open && onScreen() && e.key === 'Escape') hide(); };
  addEventListener('pointerdown', outside, true);
  addEventListener('keydown', onKey);
  paint();
  return { el, paint, hide, destroy() { removeEventListener('pointerdown', outside, true); removeEventListener('keydown', onKey); el.remove(); } };
}
