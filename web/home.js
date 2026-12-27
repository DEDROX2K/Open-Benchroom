// Home (user's design, 2026-12-26): today and tomorrow down the left; on the right the day's summary,
// then every file, newest first.
// Type to filter; ↑/↓ move between rows, Enter opens, F2 renames, Delete removes (after a confirm).
import { play } from './sound.js';
import { clip, finished } from './icon-life.js';
import { h, ago, toast, markdown, icon } from './ui.js';
import { unfold, unfoldRow } from './unfold.js';
import { normalizeQuotes, QUOTES_FILE } from './quotes-model.js';
import { confirmDialog } from './dialog.js';
import { build, still, BEAT } from './game.js';
import { createDay } from './home-day.js';
import { makeBriefing, cachedBriefing, briefingAuto, unfence, gather } from './briefing.js';
import { AiThread } from './aichat.js';
import { readSheet, boardToWorkbench, parseUpdates, sheetKind } from './monday-import.js';
import { isPhone } from './device.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import { KINDS, createNew, fileName, cleanTitle } from './files.js';
import { dueNow, onNotify, forgetWorkbench, scanAll } from './notify.js';
import { loadCalendar } from './calendar-store.js';
import { occurrences } from './calendar-model.js';

const clock = d => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const FILTERS = [['plan', 'Plans'], ['workbench', 'Tasks'], ['page', 'Pages'], ['canvas', 'Boards']];

export async function renderHome(root, host) {
  const phone = isPhone();   // no boards and no model on a phone
  let files = null, events = [], q = '', only = '', gone = false;

  const open = (id, kind) => host.navigate(`#/${kind}/${encodeURIComponent(id)}`);
  const make = kind => async () => {
    try { const f = await createNew(kind); toast(`New ${KINDS[kind].label.toLowerCase()} created`); finished(); open(f.id, kind); }
    catch (e) { if (!(e instanceof auth.AuthError)) toast(`Couldn’t create it: ${e.message}`); }
  };
  const btn = (label, run, cls = '', pic) => h(`button.btn.sm${cls}`, { type: 'button', on: { click: run } }, pic ? h('span.home-pic', { html: icon(pic, 14) }) : null, label);
  const sec = (cls, ...kids) => h(`section.${cls}`, ...kids);

  // ---------- header ----------
  const find = h('input.home-find', { placeholder: 'Find a file', 'aria-label': 'Find a file', autocomplete: 'off', spellcheck: false });
  // Create a new file opens into its choices, and the page under it makes room, a row at a time (docs/OPENING-MOTION.md)
  const KIND = { plan: '#57DB87', page: '#55CDDA', workbench: '#FFAC2F', canvas: '#D98BC9' };
  const choices = [['plan', 'Plan days off', 'calendar'], ['page', 'New page', 'page-new'], ['workbench', 'New tasks', 'tasks-new'], phone ? null : ['canvas', 'New board', 'board-new']]
    .filter(Boolean).map(([kind, label, pic]) => unfoldRow({ label, icon: pic, colour: KIND[kind], run: () => { shut(); make(kind)(); } }));
  const drawer = h('div.home-make', { role: 'group', 'aria-label': 'Create a new file' }, choices);
  const making = unfold(choices, { onFrame: shown => { drawer.style.height = shown ? `${shown * 44}px` : '0'; } });
  const plusPic = h('span.home-pic', { html: icon('plus', 14) });
  const createBtn = h('button.home-new', { type: 'button', 'data-make': '', 'aria-expanded': 'false', on: { click: e => (making.isOpen ? shut() : spread(e.detail === 0)) } }, plusPic, h('span', 'Create a new file'));
  function spread(byKeys) {
    createBtn.setAttribute('aria-expanded', 'true'); plusPic.innerHTML = icon('x', 14);
    making.open();
    if (byKeys) choices[0].focus();
  }
  function shut() {
    if (!making.isOpen) return;
    createBtn.setAttribute('aria-expanded', 'false'); plusPic.innerHTML = icon('plus', 14);
    if (drawer.contains(document.activeElement)) createBtn.focus();
    making.close();
  }
  const away_ = e => { if (!drawer.contains(e.target) && !createBtn.contains(e.target)) shut(); };
  const esc = e => { if (e.key === 'Escape') shut(); };
  addEventListener('pointerdown', away_, true);
  addEventListener('keydown', esc);
  // rows of squares, a few of them blinking
  const ROWS = ['0110110', '1111111', '0010110'];
  const squares = h('div.home-squares', { 'aria-hidden': 'true' }, Array.from({ length: 7 * 12 }, (_, col) => ROWS.map((bits, row) =>
    h('i' + (bits[col % 7] === '1' ? '' : '.no'), (col * 3 + row) % 11 ? {} : { class: 'blink', style: `animation-delay:${(col % 5) * 320}ms` }))));
  const back = h('button.home-back', { type: 'button', 'aria-label': 'Back', title: 'Back', html: icon('chevron-left', 16), on: { click: () => history.back() } });
  const head = h('header.home-top', back, h('h1.home-title', 'Benchroom'), squares, createBtn);
  const day = createDay(key => { if (key) sessionStorage.setItem('benchroom.calPick', key); host.navigate('#/calendar'); });

  // ---------- the day in one line, with the AI summary behind it ----------
  const line = h('span.home-line', ' ');
  const sumBtn = phone ? null : h('button.home-sum', { type: 'button', 'data-ai': '', on: { click: () => runBrief() } }, 'Summarize my day');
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

  // ---------- what is due and what is next, said in that one line ----------
  const list = h('div.home-rows');
  const nameBtn = (label, run) => h('button.home-name', { type: 'button', on: { click: run } }, h('span.tk-text', label));
  const todayBlocks = () => { const from = new Date(); from.setHours(0, 0, 0, 0); return occurrences(events, from, new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1)); };
  function paintToday() {
    day.paint(events);
    const due = dueNow(), blocks = todayBlocks();
    const next = blocks.find(o => !o.ev.allDay && !o.state.doneAt && o.end > new Date());
    const parts = [due.today.length ? `${due.today.length} due today` : '', due.overdue.length ? `${due.overdue.length} overdue` : ''].filter(Boolean);
    line.textContent = [parts.length ? `${parts.join(', ')}.` : 'Nothing is due.', next ? (next.start > new Date() ? `Next block at ${clock(next.start)}.` : `On now: ${next.ev.title || 'Untitled'}.`) : ''].filter(Boolean).join(' ');
  }

  // ---------- files ----------
  const shown = () => (files || []).filter(f => drive.kindOf(f.name) && !(phone && drive.kindOf(f.name) === 'canvas'))
    .sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || ''));

  const fileRow = f => {
    const kind = drive.kindOf(f.name), title = drive.titleOf(f.name), fav = drive.isFavourite(f);
    const name = nameBtn(title, () => open(f.id, kind));
    const row = h('div.home-row', { 'data-id': f.id, 'data-kind': kind },
      h('span.home-lead', { title: KINDS[kind].label, html: icon(KINDS[kind].icon, 16) }),
      h('div.home-file', name,
        h('span.home-meta', drive.tagsOf(f).map(t => `#${t}`).join(' ')),
        h('button.home-act', { type: 'button', title: 'Delete', 'aria-label': `Delete ${title}`, html: icon('trash', 14), on: { click: () => remove(f) } }),
        h('button.home-act.home-star' + (fav ? '.on' : ''), { type: 'button', title: fav ? 'Remove star' : 'Star', 'aria-label': `Star ${title}`, 'aria-pressed': String(fav), html: icon('star', 16), on: { click: () => star(f) } })),
      h('span.home-when', ago(f.modifiedTime)));
    name.addEventListener('keydown', e => {
      if (e.key === 'F2') { e.preventDefault(); rename(f, name); }
      else if (e.key === 'Delete') { e.preventDefault(); remove(f); }
    });
    return row;
  };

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

  const synced = h('span.home-meta', 'Syncing…');
  const only_ = kind => () => { only = only === kind ? '' : kind; paintFiles(); }; // pressed again, it shows everything
  // each filter arrives as its picture alone, and takes its word once the screen is up; it is the word's width all along
  const chips = FILTERS.filter(([k]) => !(phone && k === 'canvas')).map(([kind, label]) => h('button.home-tab', { type: 'button', 'data-kind': kind, 'aria-label': label, on: { click: only_(kind) } },
    h('span.home-word', { 'aria-hidden': 'true' }, [...label].map(c => h('i', c))), h('span.home-mark', { 'aria-hidden': 'true', html: icon(KINDS[kind].icon, 14) })));
  // the words come letter by letter, one filter after another
  const words = wait => chips.flatMap(chip => [...chip.querySelectorAll('i')]).forEach((letter, i) => {
    const put = () => { letter.parentNode.parentNode.classList.add('said'); letter.classList.add('on'); };
    if (still()) put(); else setTimeout(put, wait + i * BEAT);
  });
  const starred = h('button.home-starred', { type: 'button', title: 'Starred only', 'aria-label': 'Starred only', html: icon('star', 16), on: { click: only_('fav') } });
  const all = h('button.home-all', { type: 'button', on: { click: () => { only = ''; find.value = q = ''; paintToday(); paintFiles(); } } }, 'All files');
  const band = h('div.home-band', h('i'), starred, all, h('i'));
  const filesBar = h('div.home-tools', h('div.home-chips', chips), h('div.home-line2', h('label.home-search', find), synced,
    h('button.home-import', { type: 'button', title: 'Add .workbench, .canvas, .md or Monday.com .xlsx files from your computer', on: { click: () => picker.click() } }, h('span.home-pic', { html: icon('folder-open', 14) }), 'Import'), picker));

  function paintFiles() {
    starred.classList.toggle('on', only === 'fav'); starred.setAttribute('aria-pressed', String(only === 'fav'));
    for (const c of chips) { const on = c.dataset.kind === only; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); }
    const rows = shown().filter(f => (!only || (only === 'fav' ? drive.isFavourite(f) : drive.kindOf(f.name) === only)) && (!q || drive.titleOf(f.name).toLowerCase().includes(q) || drive.tagsOf(f).some(t => t.includes(q))));
    const empty = text => h('p.home-empty', { html: `${clip('empty-shrug', { size: 35 })}<span>${text}</span>` });
    list.replaceChildren(...(rows.length ? rows.map(fileRow) : [!files ? h('p.home-empty', { html: `${clip('loading-walk', { size: 35, loop: true })}<span>Loading your files…</span>` }) : q || only ? empty('Nothing matches') : empty('Nothing here yet. Make a page, tasks or a board above.')]));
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
    try { files = await drive.listFiles(); synced.textContent = `Synced ${clock(new Date())}`; paintFiles(); paintCount(files).catch(() => {}); }
    catch (e) {
      if (e instanceof auth.AuthError) return;
      synced.textContent = 'Not synced';
      list.replaceChildren(h('p.home-empty', `Couldn’t load your files: ${e.message}`), h('div', btn('Try again', load)));
    }
  }

  // ---------- quotes: its only door (user's design, 2026-12-27) ----------
  // the quote marks stay put; pointed at, a halo, a bar and a frame build round them, a count stands over them and the
  // tab runs through its frames. Leaving plays it backwards.
  const MARKS = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M3 3h4v6H5v2H3V9H1V5h2zM11 3h4v6h-2v2h-2V9H9V5h2z"/></svg>';
  const door = h('button.qu-door', { type: 'button', 'aria-label': 'Open Quotes Section', on: { click: () => host.navigate('#/quotes') } });
  door.innerHTML = `<span class="qu-icon"><i class="qu-frame"></i>${MARKS}<b class="qu-tag" hidden></b></span><span class="qu-tab"><span>Open Quotes Section</span></span>`;
  const tag = door.querySelector('.qu-tag');
  const paintCount = async list => {
    const file = list.find(f => f.name === QUOTES_FILE);
    const n = file ? normalizeQuotes(await drive.readFile(file.id)).quotes.length : 0;
    tag.textContent = `x${n}`; tag.hidden = !n;
  };
  let step = 0, spin = null;
  const towards = goal => {
    clearInterval(spin);
    const paint = () => { door.dataset.f = step; };
    if (still()) { step = goal; return paint(); }
    spin = setInterval(() => { if (step === goal) return clearInterval(spin); step += goal > step ? 1 : -1; paint(); }, BEAT);
  };
  door.addEventListener('pointerenter', () => { play('expand'); towards(6); });
  door.addEventListener('pointerleave', () => towards(0));
  door.addEventListener('focus', () => { if (door.matches(':focus-visible')) towards(6); });
  door.addEventListener('blur', () => towards(0));

  // ---------- put it together ----------
  const summary = sec('home-day', h('div.home-bar', line, sumBtn), briefBox);
  const main = h('div.home-main', h('div.home-col', summary), band,
    h('div.home-col', sec('home-files', filesBar, list)));
  const page = h('div.screen.tk-page.home-page', head, h('div.home-body', day.el, main), door);
  head.after(drawer);
  day.ready();
  root.append(page);
  day.paint(events);
  // the screen builds up one piece at a time; the rows take their turn once the files are here
  const began = performance.now(), top = [back, head.querySelector('.home-title'), squares, createBtn, ...day.el.children, summary];
  const bandAt = top.length * BEAT, under = [...band.children, ...filesBar.querySelectorAll('.home-tab'), filesBar.querySelector('.home-line2')];
  build(top);
  build(under, bandAt);
  build([door], bandAt + under.length * BEAT);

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
  paintToday();
  const cached = phone ? null : cachedBriefing();
  if (cached) { showBrief(cached); if (!briefingAuto()) { briefBox.hidden = true; sumBtn.textContent = 'Show summary'; } }   // folded away unless asked for every day
  loadCalendar().then(ev => { if (!gone) { events = ev; paintToday(); } }).catch(() => {});   // offline: Today shows tasks only
  await load();
  if (!gone) {
    const past = performance.now() - began, rowsAt = Math.max(0, bandAt + under.length * BEAT - past);
    build(list.children, rowsAt);
    words(rowsAt + (Math.min(list.children.length, 24) + 3) * BEAT);
  }
  scanAll().catch(() => {});
  if (!cached && briefingAuto() && files && !phone) runBrief();
  return () => { gone = true; clearInterval(spin); making.close(); removeEventListener('pointerdown', away_, true); removeEventListener('keydown', esc); removeEventListener('keydown', onKey); unsubscribe(); briefCtl?.abort(); };
}

// a high five the first time Home opens in a sitting
