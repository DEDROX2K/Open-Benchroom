// Home: your latest three files shown as they really look inside, what needs you today, then every file, newest first.
// Type to filter; ↑/↓ move between rows, Enter opens, F2 renames, Delete removes (after a confirm).
import { play } from './sound.js';
import { clip, finished } from './icon-life.js';
import { h, ago, toast, markdown, icon } from './ui.js';
import { confirmDialog } from './dialog.js';
import { screenHead, arrive } from './game.js';
import { makeBriefing, cachedBriefing, briefingAuto, unfence, gather } from './briefing.js';
import { AiThread } from './aichat.js';
import { readSheet, boardToWorkbench, parseUpdates, sheetKind } from './monday-import.js';
import { pageToMarkdown } from './doc-model.js';
import { isPhone } from './device.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import { KINDS, createNew, fileName, cleanTitle } from './files.js';
import { dueNow, onNotify, noteWorkbench, forgetWorkbench, scanAll } from './notify.js';
import { normalizeWorkbench, doneId } from './workbench-model.js';
import { loadCalendar, saveCalendar } from './calendar-store.js';
import { occurrences, startTimer, stopTimers, dayOf, duration } from './calendar-model.js';
import { localDay, addDays } from './due.js';
import { normalizePlan, isAhead, dayIndex, dateOf, prettyDay, spanLabel, openOn } from './plan-model.js';

const clock = d => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const shortDate = v => (v === localDay() ? 'Today' : v === addDays(new Date(), -1) ? 'Yesterday' : new Date(`${v}T00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
const FILTERS = [['', 'All'], ['fav', 'Starred'], ['plan', 'Plans'], ['page', 'Pages'], ['workbench', 'Tasks'], ['canvas', 'Boards']];

export async function renderHome(root, host) {
  const phone = isPhone();   // no boards and no model on a phone
  let files = null, events = [], q = '', only = '', gone = false;

  const open = (id, kind) => host.navigate(`#/${kind}/${encodeURIComponent(id)}`);
  const make = kind => async () => {
    try { const f = await createNew(kind); toast(`New ${KINDS[kind].label.toLowerCase()} created`); finished(); open(f.id, kind); }
    catch (e) { if (!(e instanceof auth.AuthError)) toast(`Couldn’t create it: ${e.message}`); }
  };
  const btn = (label, run, cls = '', pic) => h(`button.btn.sm${cls}`, { type: 'button', on: { click: run } }, pic ? h('span.home-pic', { html: icon(pic, 14) }) : null, label);
  const sec = (cls, n, ...kids) => h(`section.${cls}.gm-a`, { style: `--n:${n}` }, ...kids);

  // ---------- header ----------
  const find = h('input.tk-input.home-find', { placeholder: 'Find a file', 'aria-label': 'Find a file', autocomplete: 'off', spellcheck: false });
  const newBtn = (kind, label, cls = '') => h(`button.btn${cls}`, { type: 'button', 'data-make': '', on: { click: make(kind) } }, h('span.home-pic', { html: icon({ plan: 'calendar', workbench: 'tasks-new', canvas: 'board-new', page: 'page-new' }[kind], 14) }), label);
  const findBox = h('span.home-search', { html: icon('search', 14) });
  findBox.append(find);
  const title = h('span.home-title', { html: './home' + hello() });
  const head = screenHead(title, h('span', new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })));
  const tools = sec('home-head', 1, findBox, newBtn('plan', 'Plan days off', '.primary'), newBtn('page', 'New page'), newBtn('workbench', 'New tasks'), phone ? null : newBtn('canvas', 'New board'));

  // ---------- the day in one line, with the AI summary behind it ----------
  const line = h('span.home-line', ' ');
  const sumBtn = phone ? null : h('button.home-link.home-sum', { type: 'button', 'data-ai': '', on: { click: () => runBrief() } }, 'Summarize my day');
  const briefBody = h('div.brief-text');
  const briefNote = h('span.tk-note');
  const chatLog = h('div.home-chat');
  const chatIn = h('input', { placeholder: 'Ask about your day', 'aria-label': 'Ask about the summary', autocomplete: 'off' });
  let briefCtl = null, chatThread = null, chatBusy = false, lastBrief = '';
  const ai = el => (el.setAttribute('data-ai', ''), el);
  const chatBar = h('div.home-ask', chatIn, ai(btn('Ask', () => askBrief(chatIn.value), '.primary')));
  const copyBtn = btn('Copy', () => navigator.clipboard.writeText(lastBrief).then(() => toast('Copied')));
  const againBtn = h('button.icon-btn', { type: 'button', title: 'Refresh', 'aria-label': 'Refresh', html: icon('refresh', 14), on: { click: () => runBrief() } });
  const briefBox = h('div.home-brief', { hidden: true }, briefBody,
    h('div.home-brief-foot', briefNote, copyBtn, againBtn, btn('Hide', () => { briefBox.hidden = true; sumBtn.textContent = 'Show summary'; })),
    chatLog, chatBar);

  async function askBrief(question) {
    if (chatBusy || !question.trim()) return;
    chatBusy = true; chatIn.value = '';
    const reply = h('div.bc-ai.is-wait', 'Thinking…');
    chatLog.append(h('div.bc-me', question), reply); chatLog.scrollTop = chatLog.scrollHeight;
    try {
      let text = question;
      if (!chatThread) { chatThread = new AiThread(host, 'Briefing chat'); text = `My briefing for today:\n${lastBrief}\n\nNotes it was made from:\n${await gather(files || [])}\n\nAnswer briefly in Markdown. My question: ${question}`; }
      const ans = await chatThread.ask(text, { onUpdate: t => { reply.classList.remove('is-wait'); reply.innerHTML = markdown(t); chatLog.scrollTop = chatLog.scrollHeight; } });
      reply.classList.remove('is-wait'); reply.innerHTML = markdown(unfence(ans));
    } catch (e) { reply.classList.remove('is-wait'); reply.textContent = `Couldn’t answer: ${e.message}`; }
    chatBusy = false; chatLog.scrollTop = chatLog.scrollHeight;
  }
  chatIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); askBrief(chatIn.value); } e.stopPropagation(); });

  const ready = on => { for (const el of [copyBtn, againBtn, chatBar]) el.hidden = !on; };
  const showBrief = b => {
    lastBrief = unfence(b.text);
    briefBody.innerHTML = markdown(lastBrief);
    briefNote.textContent = `Updated ${clock(new Date(b.at))}`;
    briefBox.hidden = false; ready(true); sumBtn.textContent = 'Summarize again';
  };
  async function runBrief() {
    if (briefCtl) return;
    if (briefBox.hidden && lastBrief && sumBtn.textContent === 'Show summary') { briefBox.hidden = false; sumBtn.textContent = 'Summarize again'; return; }
    briefCtl = new AbortController();
    chatThread = null; chatLog.replaceChildren();
    briefBox.hidden = false; ready(false); briefNote.textContent = '';
    briefBody.textContent = 'Reading your tasks and recent work…';
    try { showBrief(await makeBriefing(host, files || [], { signal: briefCtl.signal, onUpdate: t => { briefBody.innerHTML = markdown(t); } })); }
    catch (e) { if (!briefCtl?.signal.aborted) { briefBody.textContent = `Couldn’t make it: ${e.message}`; againBtn.hidden = false; } }
    finally { briefCtl = null; }
  }

  // ---------- plans: days off that are on now or still to come, above everything else ----------
  const plans = h('section.home-plans', { hidden: true });
  const planSeen = new Map(); // id -> { at, plan }
  async function paintPlans() {
    const mine = (files || []).filter(f => drive.kindOf(f.name) === 'plan');
    const read = await Promise.all(mine.map(async f => {
      let hit = planSeen.get(f.id);
      if (!hit || hit.at !== f.modifiedTime) planSeen.set(f.id, hit = { at: f.modifiedTime, plan: drive.readFile(f.id).then(normalizePlan).catch(() => null) });
      return { f, plan: await hit.plan };
    }));
    if (gone) return;
    const today = localDay();
    const ahead = read.filter(x => x.plan && isAhead(x.plan, today)).sort((a, b) => (a.plan.start || '').localeCompare(b.plan.start || ''));
    plans.hidden = !!q || !ahead.length;
    plans.replaceChildren(...ahead.map(({ f, plan }) => {
      const i = plan.days.length ? dayIndex(plan, today) : -1, day = plan.days[Math.max(0, i)];
      const left = day ? openOn(plan, Math.max(0, i)) : [];
      const when = !day ? 'Not set up yet' : i >= 0 ? `Today · day ${i + 1} of ${plan.days.length}` : `Starts ${prettyDay(dateOf(plan, 0))}`;
      return h('button.home-plan', { type: 'button', on: { click: () => open(f.id, 'plan') } },
        h('span.home-plan-when', when),
        h('span.home-plan-name', drive.titleOf(f.name)),
        h('span.home-meta', !day ? 'Open it to choose the days' : [spanLabel(plan), day.name, left.length ? `${left.length} to do` : ''].filter(Boolean).join(' · ')));
    }));
  }

  // ---------- today: overdue and due tasks, then the calendar's blocks ----------
  const latest = h('section.home-latest'), todaySec = h('section.home-sec'), list = h('div.home-rows');
  const bar = (title, ...right) => h('div.home-bar', h('h2', `${title} //`), ...right);
  const nameBtn = (label, run) => h('button.home-name', { type: 'button', on: { click: run } }, h('span.tk-text', label));

  async function finish(t, box) {
    box.disabled = true;
    try {
      host.dropView('workbench', t.wb);   // an open copy of this list must not save over the change
      const S = normalizeWorkbench(await drive.readFile(t.wb)), done = doneId(S);
      const item = S.groups.flatMap(g => g.items).find(i => i.id === t.id);
      if (!item || !done) throw new Error(item ? 'This list has no Done status.' : 'The task is gone.');
      const was = { status: item.status, doneAt: item.doneAt };
      const stamp = new Date().toISOString();
      Object.assign(item, { status: done, doneAt: stamp, updatedAt: stamp });
      await drive.writeFile(t.wb, S); noteWorkbench(t.wb, S); peeks.delete(t.wb); paintLatest();
      toast(`Done: ${t.name || 'Untitled'}`, { label: 'Undo', run: async () => {
        try {
          host.dropView('workbench', t.wb);
          const now = normalizeWorkbench(await drive.readFile(t.wb)), it = now.groups.flatMap(g => g.items).find(i => i.id === t.id);
          if (!it) return;
          it.status = was.status; if (was.doneAt) it.doneAt = was.doneAt; else delete it.doneAt;
          await drive.writeFile(t.wb, now); noteWorkbench(t.wb, now);
        } catch (e) { toast(`Couldn’t undo it: ${e.message}`); }
      } });
    } catch (e) { box.checked = false; box.disabled = false; if (!(e instanceof auth.AuthError)) toast(`Couldn’t mark it done: ${e.message}`); }
  }

  const taskRow = t => {
    const box = h('input', { type: 'checkbox', 'aria-label': `Mark ${t.name || 'Untitled'} done` });
    box.addEventListener('change', () => finish(t, box));
    return h('div.home-row', { 'data-kind': 'workbench' }, h('label.home-lead', box), nameBtn(t.name || 'Untitled', () => open(t.wb, 'workbench')),
      h('span.home-meta', [t.wbTitle, t.label?.name].filter(Boolean).join(' · ')),
      h('span.home-when' + (t.date < localDay() ? '.is-late' : ''), shortDate(t.date)));
  };

  const todayBlocks = () => { const from = new Date(); from.setHours(0, 0, 0, 0); return occurrences(events, from, new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1)); };
  const blockRow = o => {
    const running = !!o.state.runningSince, done = !!o.state.doneAt;
    const toggle = () => { play(running ? 'stop' : 'record'); running ? stopTimers(events) : startTimer(events, o.ev, o.day); saveCalendar(); paintToday(); };
    return h('div.home-row', { 'data-kind': 'block' }, h('span.home-lead', o.ev.allDay ? 'Day' : o.start.toTimeString().slice(0, 5)), nameBtn(o.ev.title || 'Untitled', () => host.navigate('#/calendar')),
      h('span.home-meta', o.ev.allDay ? 'All day' : duration((o.end - o.start) / 1000)),
      done ? h('span.home-when', 'Done') : h('button.home-link.home-when', { type: 'button', on: { click: toggle } }, running ? 'Stop timer' : 'Start timer'));
  };

  function paintToday() {
    const due = dueNow(), tasks = [...due.overdue, ...due.today], blocks = todayBlocks();
    const next = blocks.find(o => !o.ev.allDay && !o.state.doneAt && o.end > new Date());
    const parts = [due.today.length ? `${due.today.length} due today` : '', due.overdue.length ? `${due.overdue.length} overdue` : ''].filter(Boolean);
    line.textContent = [parts.length ? `${parts.join(', ')}.` : 'Nothing is due.', next ? (next.start > new Date() ? `Next block at ${clock(next.start)}.` : `On now: ${next.ev.title || 'Untitled'}.`) : ''].filter(Boolean).join(' ');
    const rows = [...tasks.slice(0, 8).map(taskRow), ...blocks.map(blockRow)];
    todaySec.replaceChildren(bar('Today', tasks.length > 8 ? h('span.home-meta', `${tasks.length - 8} more in their lists`) : null, h('button.home-link', { type: 'button', on: { click: () => host.navigate('#/calendar') } }, h('span.home-pic', { html: icon('calendar', 14) }), 'Open calendar')),
      ...(rows.length ? rows : [h('p.home-empty', { html: `${clip('empty-shrug')}<span>Nothing on for today.</span>` })]));
    todaySec.hidden = !!q;
  }

  // ---------- files ----------
  const shown = () => (files || []).filter(f => drive.kindOf(f.name) && !(phone && drive.kindOf(f.name) === 'canvas'))
    .sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || ''));

  const fileRow = f => {
    const kind = drive.kindOf(f.name), title = drive.titleOf(f.name), fav = drive.isFavourite(f);
    const name = nameBtn(title, () => open(f.id, kind));
    const row = h('div.home-row', { 'data-id': f.id, 'data-kind': kind },
      h('span.home-lead', { title: KINDS[kind].label, html: icon(KINDS[kind].icon, 16) }),
      name,
      h('span.home-meta', drive.tagsOf(f).map(t => `#${t}`).join(' ')),
      h('button.home-act', { type: 'button', title: 'Delete', 'aria-label': `Delete ${title}`, html: icon('x', 14), on: { click: () => remove(f) } }),
      h('button.home-act.home-star' + (fav ? '.on' : ''), { type: 'button', title: fav ? 'Remove star' : 'Star', 'aria-label': `Star ${title}`, 'aria-pressed': String(fav), html: icon('star', 16), on: { click: () => star(f) } }),
      h('span.home-when', ago(f.modifiedTime)));
    name.addEventListener('keydown', e => {
      if (e.key === 'F2') { e.preventDefault(); rename(f, name); }
      else if (e.key === 'Delete') { e.preventDefault(); remove(f); }
    });
    return row;
  };

  // ---------- the three latest, showing what is really in them ----------
  const peeks = new Map();   // id -> { at, nodes }: read once, again only when the file changes
  const plain = t => String(t || '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, ' ').replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/, '').replace(/[*_`~]/g, '').trim();
  async function peek(f) {
    const kind = drive.kindOf(f.name);
    if (kind === 'page') {
      const text = await drive.readText(f.id);
      const md = drive.isMarkdown(f.name) ? text : pageToMarkdown(JSON.parse(text));
      const lines = md.split('\n').map(plain).filter((l, i) => l && !(i === 0 && l === drive.titleOf(f.name))).slice(0, 7);
      return lines.length ? lines.map(l => h('p', l)) : [h('p.home-meta', 'Empty page')];
    }
    if (kind === 'workbench') {
      const S = normalizeWorkbench(await drive.readFile(f.id)), done = doneId(S), items = S.groups.flatMap(g => g.items);
      const left = items.filter(i => i.status !== done);
      return left.length ? left.slice(0, 6).map(i => h('p.home-todo', i.name || 'Untitled')) : [h('p.home-meta', items.length ? 'All done' : 'No tasks yet')];
    }
    const notes = ((await drive.readFile(f.id)).nodes || []).filter(n => n.text).slice(-3);
    return notes.length ? notes.map(n => h('p.home-note', plain(n.text).slice(0, 80))) : [h('p.home-meta', 'Empty board')];
  }
  function paintLatest() {
    const three = shown().filter(f => f.name !== 'Memory.md' && drive.kindOf(f.name) !== 'plan' && !/^Compass (Past|Present|Future|Check-ins),/.test(f.name)).slice(0, 3); // what you write in Compass is never previewed
    latest.hidden = !!q || !three.length;
    latest.replaceChildren(...three.map(f => {
      const kind = drive.kindOf(f.name), body = h('span.home-peek');
      let hit = peeks.get(f.id);
      if (!hit || hit.at !== f.modifiedTime) peeks.set(f.id, hit = { at: f.modifiedTime, nodes: peek(f).catch(() => [h('p.home-meta', 'No preview')]) });
      hit.nodes.then(nodes => body.replaceChildren(...nodes));
      return h('button.home-card', { type: 'button', 'data-kind': kind, on: { click: () => open(f.id, kind) } }, body,
        h('span.home-card-name', h('span.tk-text', drive.titleOf(f.name))), h('span.home-meta', `${KINDS[kind].label} · ${ago(f.modifiedTime)}`));
    }));
  }

  // Bring in files made elsewhere: .workbench and .canvas files (JSON), Markdown documents and Monday.com sheets.
  const picker = h('input', { type: 'file', multiple: true, accept: '.workbench,.canvas,.md,.json,.xlsx', hidden: true });
  picker.addEventListener('change', async () => {
    let ok = 0, bad = 0, lastErr = ''; const sheets = [];
    for (const f of [...picker.files]) {
      try {
        if (/\.xlsx$/i.test(f.name)) { const rows = await readSheet(f); sheets.push({ id: f.name.split('_')[0], rows, kind: sheetKind(rows) }); continue; }
        const kind = drive.kindOf(f.name); if (!kind) throw new Error('unknown type');
        const text = await f.text();
        if (kind === 'page') await drive.createText(f.name, text); else await drive.createFile(f.name, JSON.parse(text));
        ok++;
      } catch (e) { bad++; lastErr = e.message || String(e); }
    }
    for (const s of sheets.filter(x => x.kind === 'board')) {   // Monday.com boards, with the updates that belong to them
      try {
        const ups = sheets.find(x => x.kind === 'updates' && x.id === s.id);
        const wb = boardToWorkbench(s.rows, ups ? parseUpdates(ups.rows) : {});
        await drive.createFile(fileName(wb.title, 'workbench'), wb); ok++;
      } catch (e) { bad++; lastErr = e.message || String(e); }
    }
    picker.value = ''; toast(`Imported ${ok} ${ok === 1 ? 'file' : 'files'}${bad ? `, ${bad} skipped (${lastErr})` : ''}`); load();
  });

  const synced = h('span', 'Syncing…');
  const chips = FILTERS.filter(([k]) => !(phone && k === 'canvas')).map(([kind, label]) => h('button.home-tab', { type: 'button', 'data-kind': kind, on: { click: () => { only = kind; paintFiles(); } } }, label));
  synced.className = 'home-meta';
  const filesBar = bar('All files', ...chips, h('span.home-gap'), synced,
    h('button.home-link', { type: 'button', title: 'Add .workbench, .canvas, .md or Monday.com .xlsx files from your computer', on: { click: () => picker.click() } }, h('span.home-pic', { html: icon('folder-open', 14) }), 'Import'), picker);

  function paintFiles() {
    for (const c of chips) { const on = c.dataset.kind === only; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); }
    const rows = shown().filter(f => (!only || (only === 'fav' ? drive.isFavourite(f) : drive.kindOf(f.name) === only)) && (!q || drive.titleOf(f.name).toLowerCase().includes(q) || drive.tagsOf(f).some(t => t.includes(q))));
    const empty = text => h('p.home-empty', { html: `${clip('empty-shrug', { size: 35 })}<span>${text}</span>` });
    list.replaceChildren(...(rows.length ? rows.map(fileRow) : [!files ? h('p.home-empty', { html: `${clip('loading-walk', { size: 35, loop: true })}<span>Loading your files…</span>` }) : q || only ? empty('Nothing matches') : empty('Nothing here yet. Make a page, tasks or a board above.')]));
    paintLatest(); paintPlans();
  }

  async function star(f) {
    const on = !drive.isFavourite(f);
    f.appProperties = { ...(f.appProperties || {}) };
    if (on) f.appProperties.fav = '1'; else delete f.appProperties.fav;
    paintFiles();
    try { await drive.setFavourite(f.id, on); } catch (e) { if (!(e instanceof auth.AuthError)) toast('Couldn’t save the favourite'); }
  }

  function rename(f, nameEl) {
    const kind = drive.kindOf(f.name), old = drive.titleOf(f.name);
    const input = h('input.rename', { value: old, 'aria-label': 'Name' });
    const holder = h('span.home-name', input);
    let done = false;
    const finishRename = async save => {
      if (done) return; done = true;
      const next = cleanTitle(input.value);
      holder.replaceWith(nameEl); nameEl.focus();
      if (!save || next === old) return;
      nameEl.firstChild.textContent = next;
      try { const res = await drive.renameFile(f.id, fileName(next, kind)); f.name = res.name; f.modifiedTime = res.modifiedTime; paintFiles(); }
      catch (e) { nameEl.firstChild.textContent = old; if (!(e instanceof auth.AuthError)) toast(`Couldn’t rename it: ${e.message}`); }
    };
    input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') finishRename(true); else if (e.key === 'Escape') finishRename(false); });
    input.addEventListener('blur', () => finishRename(true));
    nameEl.replaceWith(holder); input.focus(); input.select();
  }

  async function remove(f) {
    if (!(await confirmDialog({ title: `Delete “${drive.titleOf(f.name)}”?`, message: 'It is removed from your Drive for good. This can’t be undone.', confirm: 'Delete', danger: true }))) return;
    try {
      await drive.deleteFile(f.id); play('delete'); files = files.filter(x => x.id !== f.id);
      if (drive.kindOf(f.name) === 'workbench') forgetWorkbench(f.id);
      host.emit('file.deleted', { kind: drive.kindOf(f.name), id: f.id }); paintFiles();
    } catch (e) { if (!(e instanceof auth.AuthError)) toast(`Couldn’t delete it: ${e.message}`); }
  }

  async function load() {
    paintFiles();
    try { files = await drive.listFiles(); synced.textContent = `Synced ${clock(new Date())}`; paintFiles(); }
    catch (e) {
      if (e instanceof auth.AuthError) return;
      synced.textContent = 'Not synced';
      list.replaceChildren(h('p.home-empty', `Couldn’t load your files: ${e.message}`), h('div', btn('Try again', load)));
    }
  }

  // ---------- put it together ----------
  latest.classList.add('gm-a'); latest.style.setProperty('--n', 3);
  todaySec.classList.add('gm-a'); todaySec.style.setProperty('--n', 4);
  const page = h('div.screen.tk-page.home-page', head, h('div.tk-col', plans, tools,
    sec('home-day', 2, h('div.home-bar', line, sumBtn), briefBox),
    latest, todaySec, sec('home-sec', 5, filesBar, list)));
  arrive(page);
  root.append(page);

  find.addEventListener('input', () => { q = find.value.trim().toLowerCase(); paintToday(); paintFiles(); });
  const onKey = e => {
    if (e.target.closest?.('input.rename') || document.querySelector('.cmd, .dlg-scrim') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const names = [...root.querySelectorAll('.home-page button.home-name')].filter(b => b.offsetParent);
      if (!names.length || (e.target !== find && e.target !== document.body && !names.includes(e.target))) return;
      const i = names.indexOf(e.target), step = e.key === 'ArrowDown' ? 1 : -1;
      names[i < 0 ? 0 : (i + step + names.length) % names.length].focus(); e.preventDefault();
    } else if (e.key === 'Enter' && e.target === find) { list.querySelector('button.home-name')?.click(); e.preventDefault(); }
    else if (e.key.length === 1 && e.key !== ' ' && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) find.focus();
  };
  addEventListener('keydown', onKey);
  const unsubscribe = onNotify(paintToday);
  if (!phone) find.focus();
  paintToday();
  const cached = phone ? null : cachedBriefing();
  if (cached) { showBrief(cached); if (!briefingAuto()) { briefBox.hidden = true; sumBtn.textContent = 'Show summary'; } }   // folded away unless asked for every day
  loadCalendar().then(ev => { if (!gone) { events = ev; paintToday(); } }).catch(() => {});   // offline: Today shows tasks only
  await load();
  scanAll().catch(() => {});
  if (!cached && briefingAuto() && files && !phone) runBrief();
  return () => { gone = true; removeEventListener('keydown', onKey); unsubscribe(); briefCtl?.abort(); };
}

// a high five the first time Home opens in a sitting
function hello() {
  if (sessionStorage.getItem('benchroom.hello')) return '';
  sessionStorage.setItem('benchroom.hello', '1');
  return clip('welcome-high-five', { size: 28 });
}
