// The daily review without AI (user's design, 2026-12-28): four counts, a ring of statuses and bars of priorities,
// worked out from the task lists. Pressing a card, a status or a priority names its tasks. Styles in home-progress.css.
import { h, icon, ago } from './ui.js';
import { build, still, BEAT } from './game.js';
import { bootIn, bootOut } from './opening.js';
import { linkLine } from './link-line.js';
import { play } from './sound.js';
import * as drive from './drive.js';
import { progress, scale } from './progress-model.js';

const CARDS = [['completed', 'completed', 'check', 'in the last 7 days'], ['updated', 'updated', 'edit', 'in the last 7 days'],
  ['created', 'created', 'plus', 'in the last 7 days'], ['due', 'due soon', 'calendar', 'in the next 7 days']];

async function read(files) {
  const lists = files.filter(f => drive.kindOf(f.name) === 'workbench').slice(0, 60);
  const got = await Promise.all(lists.map(async f => { try { return { fileId: f.id, title: drive.titleOf(f.name), raw: await drive.readFile(f.id) }; } catch { return null; } }));
  return progress(got.filter(Boolean));
}

/** `files()` gives Home's file list; `open(fileId)` goes to a task list. */
export function createProgress({ files, open }) {
  const el = h('div.home-progress', { hidden: true });
  let turn = 0, at = 0;

  // one list of names is open at a time, under whatever was pressed
  let shown = null;
  const beat = n => new Promise(done => setTimeout(done, still() ? 0 : BEAT * n));
  /** The Boot Sequence: the box opens from its middle, each row is born in four frames (a sliver, a blank, struck
   * through, there), two frames after the one above, and the dots at its end fill one by one. */
  async function bootRows(list, rows, dots) {
    if (still()) { for (const r of rows) r.dataset.f = 4; for (const d of dots) d.classList.add('on'); return; }
    bootIn(list);
    for (let frame = 0; frame < rows.length * 2 + 2; frame++) {
      rows.forEach((row, i) => { const at = frame - i * 2; if (at >= 0 && at < 4) row.dataset.f = at + 1; });
      dots.forEach((d, i) => d.classList.toggle('on', i === frame % dots.length)); // one runs along while rows arrive
      await beat(1);
      if (!list.isConnected || list.dataset.leaving) return;
    }
    for (const d of dots) d.classList.remove('on');
    for (const d of dots) { d.classList.add('on'); await beat(2); }
  }
  /** Leaving is arriving backwards: the last row goes first, then the box shuts. */
  async function leave(list) {
    list.dataset.leaving = 'true'; list.inert = true;
    list.wire?.classList.add('leaving');
    for (const d of list.querySelectorAll('.hp-tail i')) d.classList.remove('on');
    for (const row of [...list.querySelectorAll('[data-f]')].reverse()) { if (still()) break; delete row.dataset.f; await beat(1); }
    await bootOut(list);
    list.wire?.remove();
    list.remove();
  }
  const close = () => { if (!shown) return; leave(shown.list); shown.by.setAttribute('aria-expanded', 'false'); shown = null; };
  // Where there is room beside the column, the names go there and a link line runs to them; else they go underneath.
  const GAP = 40, NARROW = 200, WIDE = 280;
  const room = () => { const main = el.closest('.home-main'); return main ? (main.clientWidth - el.offsetWidth) / 2 - GAP - 8 : 0; };
  let wide = 0;
  const resized = new ResizeObserver(([e]) => { if (shown && Math.round(e.contentRect.width) !== wide) close(); });
  function beside(list, by, colour) {
    const box = el.getBoundingClientRect(), at = x => { const r = x.getBoundingClientRect(); return { left: r.left - box.left, right: r.right - box.left, top: r.top - box.top, bottom: r.bottom - box.top }; };
    const r = at(by), W = box.width, cx = (r.left + r.right) / 2, right = cx > W / 2, edge = right ? W : 0;
    const width = Math.min(WIDE, Math.floor(room())), end = right ? W + GAP : -GAP;
    let points;
    if (by.classList.contains('hp-bar')) { const y = at(by.closest('.hp-chart')).bottom; points = [[cx, y], [end, y]]; }
    else if (by.classList.contains('hp-row')) points = [[right ? r.right : r.left, (r.top + r.bottom) / 2], [end, (r.top + r.bottom) / 2]];
    else if (Math.abs((right ? r.right : r.left) - edge) < 2) points = [[edge, (r.top + r.bottom) / 2], [end, (r.top + r.bottom) / 2]];
    else points = [[cx, r.bottom], [cx, r.bottom + 4], [end, r.bottom + 4]]; // an inner card: down into the gap, then out
    const y = points.at(-1)[1];
    list.classList.add('hp-side');
    Object.assign(list.style, { width: `${width}px`, left: `${right ? W + GAP : -GAP - width}px`, top: `${Math.max(0, y - 22)}px` });
    list.wire = linkLine(points, colour);
    el.append(list.wire, list);
  }
  function names(by, after, tasks, label, colour) {
    const again = shown?.by === by;
    close();
    if (again || !tasks.length) return;
    const rows = tasks.slice(0, 12).map(t => h('button.hp-name', { type: 'button', on: { click: () => open(t.fileId) } }, h('span', t.name), h('small', t.list)));
    if (tasks.length > 12) rows.push(h('p.hp-note', `and ${tasks.length - 12} more`));
    const side = room() >= NARROW;
    if (side) rows.unshift(h('p.hp-head', label));
    const dots = Array.from({ length: 5 }, () => h('i'));
    const list = h('div.hp-names', ...rows, h('div.hp-tail', { 'aria-hidden': 'true' }, dots));
    if (side) { wide = Math.round(el.closest('.home-main').clientWidth); beside(list, by, colour); resized.disconnect(); resized.observe(el.closest('.home-main')); }
    else after.after(list);
    by.setAttribute('aria-expanded', 'true'); shown = { by, list };
    play('expand'); bootRows(list, rows, dots);
  }

  function ring(p) {
    let from = 0;
    const arcs = p.status.map(s => {
      const size = 100 * s.tasks.length / p.total, arc = `<circle r="40" cx="50" cy="50" pathLength="100" stroke="${s.color}" stroke-dasharray="${size} ${100 - size}" stroke-dashoffset="${-from}"/>`;
      from += size; return arc;
    });
    return h('div.hp-ring', h('span', { 'aria-hidden': 'true', html: `<svg viewBox="0 0 100 100" fill="none" stroke-width="14" transform="rotate(-90)">${arcs.join('')}</svg>` }),
      h('div.hp-total', h('b', String(p.total)), h('span', p.total === 1 ? 'task' : 'tasks')));
  }

  function paint(p) {
    close();
    const cards = h('div.hp-cards', CARDS.map(([key, word, pic, when]) => {
      const card = h(`button.hp-card.is-${key}`, { type: 'button', 'aria-expanded': 'false', on: { click: e => names(e.currentTarget, cards, p.cards[key], `${p.cards[key].length} ${word}`, getComputedStyle(e.currentTarget).getPropertyValue('--hp')) } },
        h('i', { html: icon(pic, 16) }), h('b', `${p.cards[key].length} ${word}`), h('span', when));
      return card;
    }));
    const statuses = p.status.map(s => h('button.hp-row', { type: 'button', 'aria-expanded': 'false', on: { click: e => names(e.currentTarget, e.currentTarget, s.tasks, s.name, s.color) } },
      h('i', { style: `background:${s.color}` }), h('span', s.name), h('b', String(s.tasks.length)), h('span.hp-go', { html: icon('chevron-right', 14) })));
    const { top, lines } = scale(Math.max(...p.priority.map(l => l.tasks.length)));
    const chart = h('div.hp-chart', lines.map(n => h('span.hp-line', { style: `bottom:${100 * n / top}%` }, h('small', String(n)))),
      h('div.hp-bars', p.priority.map(l => h('button.hp-bar', { type: 'button', 'aria-label': `${l.name}: ${l.tasks.length}`, title: `${l.name}: ${l.tasks.length}`, 'aria-expanded': 'false', on: { click: e => names(e.currentTarget, legend, l.tasks, l.name, l.color) } },
        h('i', { style: `height:${100 * l.tasks.length / top}%;background:${l.color}` })))));
    const legend = h('div.hp-legend', p.priority.map(l => h('span', h('i', { style: `background:${l.color}` }), l.name)));
    el.replaceChildren(cards,
      h('div.hp-pair',
        h('section.hp-box', h('h2', 'Status overview'), h('p.hp-note', 'across all your task lists'), ...(p.total ? [ring(p), ...statuses] : [h('p.hp-note', 'No tasks yet.')])),
        h('section.hp-box', h('h2', 'Priority breakdown'), h('p.hp-note', p.unranked === p.total ? 'No task has a priority yet. Set one in a list and it shows here.' : p.unranked ? `${p.unranked} without a priority` : 'across all your task lists'), ...(p.unranked < p.total ? [chart, legend] : []))),
      h('div.hp-foot', h('button.hp-again', { type: 'button', on: { click: () => load() } }, h('span', { html: icon('refresh', 14) }), h('span', ago(new Date(at).toISOString())))));
  }

  async function load() {
    const mine = ++turn;
    if (!el.firstChild) el.replaceChildren(h('p.hp-note', 'Adding up your tasks…'));
    const p = await read(files() || []);
    if (mine !== turn || el.hidden) return;
    at = Date.now(); paint(p);
    build(el.querySelectorAll('.hp-card, .hp-box, .hp-foot'));
  }

  return {
    el,
    get isOpen() { return !el.hidden; },
    show() { if (!el.hidden) return; el.hidden = false; play('expand'); load(); },
    hide() { turn++; close(); resized.disconnect(); el.hidden = true; el.replaceChildren(); },
    refresh() { if (!el.hidden) load(); },
  };
}
