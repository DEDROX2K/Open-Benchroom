// The daily review without AI (user, 2026-12-30: our own design, not a copy of a dashboard). One card that never grows:
// the week's four counts, a board of 100 squares shared out between the labels, the labels as chips, and the tasks of
// whatever was pressed. Any number of labels: the chips and the list scroll inside. Styles in home-progress.css.
import { h, icon, ago } from './ui.js';
import { build } from './game.js';
import { play } from './sound.js';
import * as drive from './drive.js';
import { progress, shares } from './progress-model.js';

const WEEK = [['completed', 'done', 'check', 'Finished in the last 7 days'], ['updated', 'changed', 'edit', 'Changed in the last 7 days'],
  ['created', 'new', 'plus', 'Added in the last 7 days'], ['due', 'due soon', 'calendar', 'Due in the next 7 days']];
const SPLITS = [['status', 'Status', 'progress'], ['priority', 'Priority', 'flag']];
const SQUARES = 100;

async function read(files) {
  const lists = files.filter(f => drive.kindOf(f.name) === 'workbench').slice(0, 60);
  const got = await Promise.all(lists.map(async f => { try { return { fileId: f.id, title: drive.titleOf(f.name), raw: await drive.readFile(f.id) }; } catch { return null; } }));
  return progress(got.filter(Boolean));
}

/** `files()` gives Home's file list; `open(fileId)` goes to a task list. */
export function createProgress({ files, open }) {
  const el = h('div.home-progress', { hidden: true });
  let turn = 0, at = 0, split = 'status', picked = null; // picked: { week: key } or { name } of a label

  function paint(p) {
    if (!p.total) return el.replaceChildren(h('p.hp-note', 'No tasks yet. Add some to a task list and they show here.'));
    const groups = () => p[split].filter(g => g.tasks.length);
    const week = WEEK.map(([key, word, pic, hint]) => h(`button.hp-week.is-${key}`, { type: 'button', title: hint, on: { click: () => pick({ week: key }) } },
      h('i', { html: icon(pic, 14) }), h('b', String(p.cards[key].length)), h('span', word)));
    const tabs = SPLITS.map(([key, name, pic]) => h('button.hp-tab', { type: 'button', on: { click: () => { split = key; picked = null; labels(); } } }, h('span', { html: icon(pic, 14) }), h('span', name)));
    const board = h('div.hp-board', { 'aria-hidden': 'true' }), chips = h('div.hp-chips'), head = h('p.hp-head'), list = h('div.hp-list');

    /** The squares and chips for Status or Priority. */
    function labels() {
      tabs.forEach((t, i) => t.setAttribute('aria-pressed', String(SPLITS[i][0] === split)));
      const all = groups(), part = shares(all.map(g => g.tasks.length), SQUARES);
      board.replaceChildren(...all.flatMap((g, i) => Array.from({ length: part[i] }, () => h('i', { 'data-name': g.name, style: `background:${g.color}`, on: { click: () => pick({ name: g.name }) } }))));
      if (!all.length) board.replaceChildren(...Array.from({ length: SQUARES }, () => h('i')));
      chips.replaceChildren(...all.map(g => h('button.hp-chip', { type: 'button', 'data-name': g.name, on: { click: () => pick({ name: g.name }) } },
        h('i', { style: `background:${g.color}` }), h('span', g.name), h('b', String(g.tasks.length)))));
      if (split === 'priority' && p.unranked) chips.append(h('p.hp-note', `${p.unranked} without a priority`));
      show();
    }
    /** What was last pressed; before that, what is due soon, or else the biggest label. */
    function chosen() {
      if (picked?.week) { const [key, word] = WEEK.find(w => w[0] === picked.week); return { key, title: word, tasks: p.cards[key] }; }
      const all = groups(), g = all.find(x => x.name === picked?.name);
      if (g) return { name: g.name, title: g.name, tasks: g.tasks };
      if (p.cards.due.length) return { key: 'due', title: 'due soon', tasks: p.cards.due };
      const most = all.reduce((a, b) => (b.tasks.length > (a?.tasks.length || 0) ? b : a), null);
      return most ? { name: most.name, title: most.name, tasks: most.tasks } : { title: 'Nothing here yet', tasks: [] };
    }
    function show() {
      const now = chosen();
      week.forEach((b, i) => b.setAttribute('aria-pressed', String(WEEK[i][0] === now.key)));
      for (const c of chips.querySelectorAll('.hp-chip')) c.setAttribute('aria-pressed', String(c.dataset.name === now.name));
      for (const s of board.children) s.classList.toggle('dim', !!now.name && s.dataset.name !== now.name);
      head.textContent = `${now.title} · ${now.tasks.length}`;
      list.replaceChildren(...(now.tasks.length ? now.tasks.map(t => h('button.hp-name', { type: 'button', on: { click: () => open(t.fileId) } }, h('span', t.name), h('small', t.list)))
        : [h('p.hp-note', 'Nothing here.')]));
      list.scrollTop = 0;
    }
    function pick(what) { picked = what; show(); }

    el.replaceChildren(h('div.hp-weeks', week),
      h('div.hp-tools', tabs, h('span.hp-total', `${p.total} ${p.total === 1 ? 'task' : 'tasks'}`),
        h('button.hp-again', { type: 'button', title: `Counted ${ago(new Date(at).toISOString())}. Count again.`, 'aria-label': 'Count again', on: { click: () => load() } }, h('span', { html: icon('refresh', 14) }))),
      board, chips, head, list);
    labels();
  }

  async function load() {
    const mine = ++turn;
    if (!el.firstChild) el.replaceChildren(h('p.hp-note', 'Adding up your tasks…'));
    const p = await read(files() || []);
    if (mine !== turn || el.hidden) return;
    at = Date.now(); paint(p);
    build(el.querySelectorAll('.hp-weeks, .hp-tools, .hp-board, .hp-chips, .hp-head, .hp-list'));
  }

  return {
    el,
    get isOpen() { return !el.hidden; },
    show() { if (!el.hidden) return; el.hidden = false; play('expand'); load(); },
    hide() { turn++; el.hidden = true; el.replaceChildren(); },
    refresh() { if (!el.hidden) load(); },
  };
}
