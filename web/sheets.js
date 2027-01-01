// The pages of a file (user, 2026-12-27), up to four, for page files and boards alike. Bottom right: a small pile of
// sheets, one for each page. Press it and the pages lie side by side, the open one raised, with arrows, its name and a
// bin underneath. Press anywhere else (or Escape) and they pile up again. The screen keeps the pages; this only shows
// them and reports picks. Styles in sheets.css.
import { h, icon } from './ui.js';
import { build, away } from './game.js';
import { play, tune } from './sound.js';

export const MAX_SHEETS = 4;
const NTH = ['1st', '2nd', '3rd', '4th'];
const ARROW = { left: icon('back', 14), right: icon('right', 14) };
const BEHIND = [[0, 0], [2, 2], [4, 4], [6, 2]]; // where each sheet of the pile sits, front first

const rect = (cls, x, y, w, ht, rx = 0) => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${ht}"${rx ? ` rx="${rx}"` : ''}/>`;
const svg = (w, ht, body) => `<svg width="${w}" height="${ht}" viewBox="0 0 ${w} ${ht}" aria-hidden="true">${body}</svg>`;
// Each kind of file has paper that looks like what is on it (user, 2026-12-30): writing for a page, ticked lines for
// a task list, joined cards for a board. The pile's sheets are drawn at half the size (not scaled down), so they stay sharp.
const lines = (ys, x, w, ht = 1) => ys.map(y => rect('sh-ink', x, y, w, ht)).join('');
/** A task's box and its name; a ticked one is filled. */
const task = (y, box, x, w, ht, done) => rect('sh-ink', box, y, x, x) + (done ? '' : rect('sh-hole', box + 1, y + 1, x - 2, x - 2)) + rect('sh-ink', box + x + 2, y + Math.floor((x - ht) / 2), w, ht);
const INK = {
  page: [rect('sh-ink', 3, 3, 21, 5) + lines([11, 15, 19, 23, 27], 3, 21), rect('sh-ink', 5, 6, 43, 9) + lines([20, 26, 32, 38, 44, 50], 5, 43)],
  tasks: [[4, 11, 18, 25].map((y, i) => task(y, 3, 5, i % 2 ? 11 : 14, 1, i < 2)).join(''), [7, 19, 31, 43, 55].map((y, i) => task(y, 6, 7, i % 2 ? 24 : 30, 3, i < 2)).join('')],
  board: [rect('sh-ink', 3, 4, 10, 8) + rect('sh-ink', 15, 13, 9, 8) + rect('sh-ink', 5, 24, 11, 8) + lines([8], 13, 7) + rect('sh-ink', 19, 8, 1, 5) + rect('sh-ink', 19, 21, 1, 7) + lines([28], 16, 4),
    rect('sh-ink', 6, 7, 20, 15) + rect('sh-ink', 30, 26, 17, 15) + rect('sh-ink', 10, 47, 22, 15) + lines([14], 26, 13) + rect('sh-ink', 38, 14, 1, 12) + rect('sh-ink', 38, 41, 1, 14) + lines([54], 32, 7)],
};
const paper = kind => ({
  small: svg(28, 36, rect('sh-shadow', 1, 1, 27, 35) + rect('sh-face', 0.5, 0.5, 26, 34) + INK[kind][0]),
  big: svg(55, 71, rect('sh-shadow', 2, 2, 53, 69, 1) + rect('sh-face', 0.5, 0.5, 52, 68, 1) + INK[kind][1]),
});
const NEW = svg(55, 71, rect('sh-slot', 0.5, 0.5, 52, 68, 1) + rect('sh-plus', 20, 34, 13, 1) + rect('sh-plus', 26, 28, 1, 13));

/** opts: { count(), current(), pick(i), add(), remove(i), surface() (what shows the open page),
 * kind: 'page' | 'tasks' | 'board', name(i) (the page's own name, or ''), rename(i, name) }. Call paint() whenever the pages change. */
export function pageSheets(opts) {
  const el = h('nav.sheets', { 'aria-label': 'Pages of this file' });
  let open = false, leaving = false;
  const { small: SMALL, big: SHEET } = paper(opts.kind || 'page');
  const titleOf = i => opts.name?.(i) || `${NTH[i]} page`;

  // nothing blips (user, 2026-12-28): the open sheet and what it shows are born again; a deleted one shuts first
  const surface = () => [...(opts.surface?.() || [])];
  const arrive = () => build([el.querySelector('.sheets-page.on'), ...surface()].filter(Boolean));
  const turn = async i => { if (leaving) return; document.activeElement?.matches?.('.sheets-name') && document.activeElement.blur(); tune('Flick'); await opts.pick(i); arrive(); }; // a board turns its page in its own time
  async function drop() {
    if (leaving) return;
    leaving = true; tune('Swept away', 'delete');
    const back = await away([['wipe', [el.querySelector('.sheets-page.on'), ...surface()]]]);
    back(); leaving = false; await opts.remove(opts.current()); arrive();
  }

  const stack = () => h('button.sheets-pile', { type: 'button', title: opts.count() > 1 ? `${opts.count()} pages` : 'Pages', 'aria-label': 'Show the pages', 'aria-expanded': 'false', on: { click: () => show() } },
    BEHIND.slice(0, opts.count()).map(([x, y], i) => h('span', { style: { left: `${x}px`, top: `${y}px`, zIndex: 4 - i }, html: SMALL })));

  const spread = () => {
    const n = opts.count(), at = opts.current();
    const thumbs = Array.from({ length: n }, (_, i) => h(`button.sheets-page${i === at ? '.on' : ''}`, { type: 'button', title: titleOf(i), 'aria-label': titleOf(i), 'aria-current': i === at ? 'page' : null, html: SHEET, on: { click: () => { if (i !== opts.current()) turn(i); } } }));
    if (n < MAX_SHEETS) thumbs.push(h('button.sheets-page.new', { type: 'button', title: 'New page', 'aria-label': 'New page', html: NEW, on: { click: async () => { tune('Cards dealt', 'add'); await opts.add(); arrive(); } } }));
    const arrow = (dir, to, label) => h(`button.sheets-${dir}`, { type: 'button', title: label, 'aria-label': label, disabled: to < 0 || to >= n, html: ARROW[dir], on: { click: () => turn(to) } });
    return [h('div.sheets-row', thumbs), h('div.sheets-bar',
      arrow('left', at - 1, 'Page before'),
      nameTag(at),
      h('button.sheets-bin', { type: 'button', title: n > 1 ? 'Delete this page' : 'A file keeps at least one page', 'aria-label': 'Delete this page', disabled: n < 2, html: icon('trash', 14), on: { click: drop } }),
      arrow('right', at + 1, 'Page after'))];
  };

  /** The name under the sheets is written in place; left empty it is "1st page" again. */
  function nameTag(i) {
    const input = h('input.sheets-name', { value: titleOf(i), maxlength: 40, 'aria-label': 'Name of this page', autocomplete: 'off', spellcheck: false });
    const keep = () => {
      const typed = input.value.trim(), name = typed === `${NTH[i]} page` ? '' : typed;
      if (name !== (opts.name?.(i) || '')) { opts.rename?.(i, name); play('success'); }
      input.value = titleOf(i);
      const sheet = el.querySelectorAll('.sheets-page:not(.new)')[i];
      sheet?.setAttribute('aria-label', titleOf(i)); if (sheet) sheet.title = titleOf(i);
    };
    input.addEventListener('focus', () => input.select());
    input.addEventListener('blur', keep);
    input.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') input.blur();
      else if (e.key === 'Escape') { input.value = titleOf(i); input.blur(); }
    });
    return input;
  }

  function paint() {
    if (el.contains(document.activeElement) && document.activeElement.matches('.sheets-name')) return; // being written
    el.classList.toggle('open', open);
    el.replaceChildren(...(open ? spread() : [stack()]));
  }
  function show(quiet) {
    open = true; paint(); if (!quiet) tune('Fan out'); // the pile slides apart; the pointer alone makes no sound
    build([...el.querySelectorAll('.sheets-page'), el.querySelector('.sheets-bar')]);
  }
  async function hide() {
    if (!open || leaving) return;
    leaving = true;
    const back = await away([['wipe', [...el.querySelectorAll('.sheets-page'), el.querySelector('.sheets-bar')]]]);
    back(); leaving = false; open = false; paint();
    build([el.firstChild]);
  }
  // With a mouse the pointer is enough (user, 2026-12-31): over the pile the pages lie out, and they stay out while the
  // pointer is anywhere near them, so a slip past an edge closes nothing. Touch and keys press it, as before.
  const NEAR = 64, LINGER = 400;
  let leaveSoon = 0;
  const stay = () => { clearTimeout(leaveSoon); leaveSoon = 0; };
  el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !open && !leaving) show(true); });
  const near = e => {
    if (!open || e.pointerType !== 'mouse') return;
    const r = el.getBoundingClientRect();
    if (e.clientX > r.left - NEAR && e.clientX < r.right + NEAR && e.clientY > r.top - NEAR && e.clientY < r.bottom + NEAR) return stay();
    leaveSoon ||= setTimeout(() => { leaveSoon = 0; if (!el.querySelector('.sheets-name:focus')) hide(); }, LINGER);
  };
  addEventListener('pointermove', near);
  const onScreen = () => el.getClientRects().length > 0;
  // a press that redrew the pager has a target that is no longer in it, so look at where the press went
  const outside = e => { if (open && onScreen() && !e.composedPath().includes(el) && !e.target.closest?.('#toast')) hide(); };
  const onKey = e => { if (open && onScreen() && e.key === 'Escape') hide(); };
  addEventListener('pointerdown', outside, true);
  addEventListener('keydown', onKey);
  paint();
  return { el, paint, hide, destroy() { removeEventListener('pointerdown', outside, true); removeEventListener('keydown', onKey); removeEventListener('pointermove', near); stay(); el.remove(); } };
}
