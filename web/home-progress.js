// The daily review without AI (user's design, 2026-12-28): four counts, a ring of statuses and bars of priorities,
// worked out from the task lists. Pressing a card, a status or a priority names its tasks. Styles in home-progress.css.
import { h, icon, ago } from './ui.js';
import { build } from './game.js';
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
  const close = () => { shown?.list.remove(); shown?.by.setAttribute('aria-expanded', 'false'); shown = null; };
  function names(by, after, tasks) {
    const again = shown?.by === by;
    close();
    if (again || !tasks.length) return;
    const list = h('div.hp-names', tasks.slice(0, 12).map(t => h('button.hp-name', { type: 'button', on: { click: () => open(t.fileId) } }, h('span', t.name), h('small', t.list))),
      tasks.length > 12 ? h('p.hp-note', `and ${tasks.length - 12} more`) : null);
    after.after(list); by.setAttribute('aria-expanded', 'true'); shown = { by, list };
    play('expand'); build(list.children);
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
      const card = h(`button.hp-card.is-${key}`, { type: 'button', 'aria-expanded': 'false', on: { click: e => names(e.currentTarget, cards, p.cards[key]) } },
        h('i', { html: icon(pic, 16) }), h('b', `${p.cards[key].length} ${word}`), h('span', when));
      return card;
    }));
    const statuses = p.status.map(s => h('button.hp-row', { type: 'button', 'aria-expanded': 'false', on: { click: e => names(e.currentTarget, e.currentTarget, s.tasks) } },
      h('i', { style: `background:${s.color}` }), h('span', s.name), h('b', String(s.tasks.length)), h('span.hp-go', { html: icon('chevron-right', 14) })));
    const { top, lines } = scale(Math.max(...p.priority.map(l => l.tasks.length)));
    const chart = h('div.hp-chart', lines.map(n => h('span.hp-line', { style: `bottom:${100 * n / top}%` }, h('small', String(n)))),
      h('div.hp-bars', p.priority.map(l => h('button.hp-bar', { type: 'button', 'aria-label': `${l.name}: ${l.tasks.length}`, title: `${l.name}: ${l.tasks.length}`, 'aria-expanded': 'false', on: { click: e => names(e.currentTarget, legend, l.tasks) } },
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
    hide() { turn++; close(); el.hidden = true; el.replaceChildren(); },
    refresh() { if (!el.hidden) load(); },
  };
}
