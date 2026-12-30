// The daily review without AI (user, 2026-12-30: our own design, not a copy of a dashboard). One card that never grows:
// the week's four counts, a board of 100 squares shared out between the labels, the labels as chips, and the tasks of
// whatever was pressed. Any number of labels: the chips and the list scroll inside. Styles in home-progress.css.
// The card opens to the whole screen (user, 2026-12-30: too much to cram into a small one). There every task is listed
// with its note, and can be ticked, re-labelled and re-dated without going to its list.
import { h, icon, ago, toast, menu } from './ui.js';
import { build } from './game.js';
import { play } from './sound.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import { progress, shares } from './progress-model.js';
import { normalizeWorkbench, doneSet, stampDone, iso, fmtDate } from './workbench-model.js';
import { localDay } from './due.js';
import { noteWorkbench } from './notify.js';
import { createMonth } from './calendar-view.js';
import { zoomRects } from './zoom-rects.js';

const WEEK = [['completed', 'done', 'check', 'Finished in the last 7 days'], ['updated', 'changed', 'edit', 'Changed in the last 7 days'],
  ['created', 'new', 'plus', 'Added in the last 7 days'], ['due', 'due soon', 'calendar', 'Due in the next 7 days']];
const SPLITS = [['status', 'Status', 'progress'], ['priority', 'Priority', 'flag']];
const SQUARES = 100;

async function read(files) {
  const lists = files.filter(f => drive.kindOf(f.name) === 'workbench').slice(0, 60);
  const got = await Promise.all(lists.map(async f => { try { return { fileId: f.id, title: drive.titleOf(f.name), raw: await drive.readFile(f.id) }; } catch { return null; } }));
  return got.filter(Boolean);
}

/** `files()` gives Home's file list; `open(fileId, taskId)` goes to a task in its list. */
export function createProgress({ files, open }) {
  const el = h('div.home-progress', { hidden: true });
  let turn = 0, at = 0, split = 'status', picked = null; // picked: { week: key } or { name } of a label
  let lists = [], full = false, slot = null, month = null, writing = Promise.resolve();
  const task = t => t.fileId + '/' + t.id;

  const sizeBtn = () => h('button.hp-again.hp-size', { type: 'button', title: full ? 'Make it small' : 'Full screen', 'aria-label': full ? 'Make it small' : 'Full screen', on: { click: () => (full ? shrink() : grow()) } },
    h('span', { html: icon(full ? 'collapse' : 'expand', 14) }));

  function paint(p) {
    closeMonth();
    if (!p.total) return el.replaceChildren(...(full ? [h('div.hp-tools', h('span.hp-total', 'No tasks'), sizeBtn())] : []), h('p.hp-note', 'No tasks yet. Add some to a task list and they show here.'));
    const was = el.querySelector('.hp-list')?.scrollTop || 0;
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
    /** What was last pressed; before that, what is due soon, or else the biggest label. The full view shows everything. */
    function chosen() {
      if (picked?.week) { const [key, word] = WEEK.find(w => w[0] === picked.week); return { key, title: word, tasks: p.cards[key] }; }
      const all = groups(), g = all.find(x => x.name === picked?.name);
      if (g) return { name: g.name, title: g.name, tasks: g.tasks };
      if (full) {
        const parts = all.map(x => ({ name: x.name, color: x.color, tasks: x.tasks }));
        if (split === 'priority') {
          const ranked = new Set(parts.flatMap(x => x.tasks.map(task)));
          const rest = p.status.flatMap(s => s.tasks).filter(t => !ranked.has(task(t)));
          if (rest.length) parts.push({ name: 'No priority', color: '#D9D9D9', tasks: rest });
        }
        return { title: 'All tasks', tasks: parts.flatMap(x => x.tasks), parts };
      }
      if (p.cards.due.length) return { key: 'due', title: 'due soon', tasks: p.cards.due };
      const most = all.reduce((a, b) => (b.tasks.length > (a?.tasks.length || 0) ? b : a), null);
      return most ? { name: most.name, title: most.name, tasks: most.tasks } : { title: 'Nothing here yet', tasks: [] };
    }
    const nameRow = t => h('button.hp-name', { type: 'button', on: { click: () => open(t.fileId, t.id) } }, h('span', t.name), h('small', t.list));
    function show() {
      const now = chosen();
      week.forEach((b, i) => b.setAttribute('aria-pressed', String(WEEK[i][0] === now.key)));
      for (const c of chips.querySelectorAll('.hp-chip')) c.setAttribute('aria-pressed', String(c.dataset.name === now.name));
      for (const s of board.children) s.classList.toggle('dim', !!now.name && s.dataset.name !== now.name);
      head.textContent = `${now.title} · ${now.tasks.length}`;
      const rows = !full ? now.tasks.map(nameRow) : !now.parts ? now.tasks.map(t => fullRow(p, t))
        : now.parts.flatMap(part => [h('p.hp-part', h('i', { style: `background:${part.color}` }), `${part.name} · ${part.tasks.length}`), ...part.tasks.map(t => fullRow(p, t))]);
      list.replaceChildren(...(rows.length ? rows : [h('p.hp-note', 'Nothing here.')]));
      list.scrollTop = 0;
    }
    // in the full view, pressing what is pressed again goes back to everything
    function pick(what) { picked = full && picked && picked.week === what.week && picked.name === what.name ? null : what; show(); }

    const parts = [h('div.hp-weeks', week),
      h('div.hp-tools', tabs, h('span.hp-total', `${p.total} ${p.total === 1 ? 'task' : 'tasks'}`),
        h('button.hp-again', { type: 'button', title: `Counted ${ago(new Date(at).toISOString())}. Count again.`, 'aria-label': 'Count again', on: { click: () => load() } }, h('span', { html: icon('refresh', 14) })),
        sizeBtn()),
      board, chips, head, list];
    el.replaceChildren(...parts);
    labels();
    list.scrollTop = was;
  }

  // ---------- a task in the full view: everything about it, changed where it stands ----------
  function fullRow(p, t) {
    const L = p.labels[t.fileId];
    const status = L.status.find(l => l.id === t.status), priority = L.priority.find(l => l.id === t.priority);
    const late = t.date && !t.done && t.date < localDay();
    const chip = (col, now, none) => h(`button.hp-set.hp-${col}`, { type: 'button', 'aria-haspopup': 'menu', 'aria-label': `${col === 'status' ? 'Status' : 'Priority'} of ${t.name}: ${now?.name || 'none'}`,
      on: { click: e => menu(e.currentTarget, [...L[col], null].map(l => ({ label: (l ? l.name : none) + ((l?.id || null) === (t[col] || null) ? '  ✓' : ''), run: () => change(t, { [col]: l?.id || null }) }))) } },
    h('i', { style: `background:${now?.color || '#D9D9D9'}` }), h('span', now?.name || none));
    return h('div.hp-row' + (t.done ? '.is-done' : ''), { 'data-task': task(t) },
      h('input', { type: 'checkbox', ...(t.done ? { checked: true } : {}), disabled: !L.done, 'aria-label': `Done: ${t.name}`, on: { change: e => change(t, { status: e.target.checked ? L.done : null }) } }),
      h('button.hp-go', { type: 'button', title: 'Show it in its list', on: { click: () => open(t.fileId, t.id) } },
        h('span', t.name), h('small', [t.list, t.section].filter(Boolean).join(' · ')), t.notes?.trim() ? h('em', t.notes.replace(/[#*_>`[\]]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240)) : null),
      chip('status', status, 'To do'),
      chip('priority', priority, 'No priority'),
      h('button.hp-set.hp-date' + (late ? '.is-late' : ''), { type: 'button', 'aria-haspopup': 'dialog', 'aria-label': `Deadline of ${t.name}: ${t.date ? fmtDate(t.date) : 'none'}`, on: { click: e => pickDate(e.currentTarget, t) } },
        h('span', { html: icon('calendar', 14) }), h('span', t.date ? fmtDate(t.date) : 'Set date')));
  }

  function closeMonth() { month?.(); month = null; }
  function pickDate(anchor, t) {
    closeMonth();
    const today = localDay(), sel = t.date || null;
    const cal = createMonth({ month: sel ? new Date(`${sel}T00:00`) : new Date(), preview: true, marks: hover => ({ tag: sel, from: today, to: hover || sel }),
      onPick: d => { closeMonth(); change(t, { date: d === sel ? null : d, start: null }); } }); // the chosen day again takes it off
    const pop = h('div.hp-month', { role: 'dialog', 'aria-label': 'Pick a date' }, cal.el);
    document.body.append(pop);
    const r = anchor.getBoundingClientRect(), w = pop.offsetWidth, tall = pop.offsetHeight;
    pop.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.right - w))}px`;
    pop.style.top = `${r.bottom + tall + 8 > innerHeight ? Math.max(8, r.top - tall - 4) : r.bottom + 4}px`;
    const out = e => { if (!e.composedPath().includes(pop)) closeMonth(); };
    setTimeout(() => document.addEventListener('pointerdown', out, true));
    month = () => { document.removeEventListener('pointerdown', out, true); pop.remove(); };
    cal.focus();
  }

  /** Change one task in its own list's file, then count again from what was written. One write at a time. */
  function change(t, patch) {
    writing = writing.then(async () => {
      try {
        const S = normalizeWorkbench(await drive.readFile(t.fileId)), finished = doneSet(S);
        const item = S.groups.flatMap(g => g.items).find(i => i.id === t.id);
        if (!item) { toast('That task isn’t in its list any more.'); return load(); }
        Object.assign(item, patch, { updatedAt: iso() });
        stampDone(S, finished);
        await drive.writeFile(t.fileId, S);
        noteWorkbench(t.fileId, S);
        play(patch.status && item.doneAt ? 'complete' : 'success');
        const list = lists.find(l => l.fileId === t.fileId); if (list) list.raw = S;
        if (!el.hidden) paint(progress(lists));
      } catch (e) {
        if (!(e instanceof auth.AuthError)) toast(`Couldn’t change it: ${e.message}`);
        if (!el.hidden) paint(progress(lists)); // the tick or chip goes back to what is saved
      }
    });
  }

  // ---------- full screen, and back ----------
  const onKey = e => {
    if (e.key !== 'Escape' || document.querySelector('.menu, .dlg-scrim, .cmd')) return;
    e.preventDefault();
    if (month) closeMonth(); else shrink();
  };
  function grow() {
    if (full) return;
    const from = el.getBoundingClientRect();
    full = true;
    slot = h('div.hp-slot', { style: `height:${from.height}px` }); // the card's room is kept, so nothing shifts under it
    el.replaceWith(slot); document.body.append(el);
    el.classList.add('hp-full');
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Your day in figures');
    document.querySelector('#app')?.setAttribute('inert', '');
    document.addEventListener('keydown', onKey);
    paint(progress(lists));
    play('expand'); zoomRects(from, el);
    el.querySelector('.hp-size')?.focus({ preventScroll: true });
  }
  /** Back into its place on Home. `quiet` when Home itself is going. */
  function shrink(quiet) {
    if (!full) return;
    const from = el.getBoundingClientRect();
    full = false; closeMonth();
    el.classList.remove('hp-full');
    for (const a of ['role', 'aria-modal', 'aria-label']) el.removeAttribute(a);
    document.querySelector('#app')?.removeAttribute('inert');
    document.removeEventListener('keydown', onKey);
    slot.replaceWith(el); slot = null;
    if (quiet === true) return;
    paint(progress(lists));
    play('drop'); zoomRects(from, el);
    el.querySelector('.hp-size')?.focus({ preventScroll: true });
  }

  async function load() {
    const mine = ++turn;
    if (!el.firstChild) el.replaceChildren(h('p.hp-note', 'Adding up your tasks…'));
    const got = await read(files() || []);
    if (mine !== turn || el.hidden) return;
    lists = got; at = Date.now(); paint(progress(lists));
    build(el.querySelectorAll('.hp-weeks, .hp-tools, .hp-board, .hp-chips, .hp-head, .hp-list'));
  }

  return {
    el,
    get isOpen() { return !el.hidden; },
    show() { if (!el.hidden) return; el.hidden = false; play('expand'); load(); },
    hide() { turn++; shrink(true); el.hidden = true; el.replaceChildren(); },
    refresh() { if (!el.hidden) load(); },
  };
}
