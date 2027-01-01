// Home (user's design, 2026-12-26): a quick note button bottom left; in the middle the day's summary,
// then every file, newest first.
// Type to filter; ↑/↓ move between rows, Enter opens, F2 renames, Delete removes (after a confirm).
import { popSquares } from './pop-squares.js';
import { play, intro } from './sound.js';
import { clip, finished } from './icon-life.js';
import { h, ago, toast, markdown, icon, menu } from './ui.js';
import { arrive } from './sound.js';
import { createMake } from './home-make.js';
import { confirmDialog } from './dialog.js';
import { build, still, BEAT } from './game.js';
import { makeBriefing, cachedBriefing, briefingAuto, unfence, gather } from './briefing.js';
import { createBriefView, bornButton } from './home-brief.js';
import { createProgress } from './home-progress.js';
import { wantTask } from './spot.js';
import { aiState } from './ai-button.js';
import { typer } from './typer.js';
import { AiThread } from './aichat.js';
import { isPhone, noAi } from './device.js';
import * as drive from './drive.js';
import { seedStarter } from './starter.js';
import { createFolders } from './folders.js';
import { createSwitcher } from './space-switch.js';
import { inSpace } from './spaces.js';
import * as auth from './auth.js';
import { KINDS, createNew, fileName, cleanTitle } from './files.js';
import { watching } from './live.js';
import { opening } from './loading.js';
import { dueNow, onNotify, forgetWorkbench, scanAll } from './notify.js';
import { loadCalendar } from './calendar-store.js';
import { occurrences } from './calendar-model.js';

const clock = d => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const FILTERS = [['plan', 'Plans'], ['workbench', 'Tasks'], ['page', 'Pages'], ['canvas', 'Boards']];
// the filters say their names once, the first time they are shown, and are pictures from then on (user, 2026-12-30)
const WORDS_FOR = 5000;
let named = false;

export async function renderHome(root, host) {
  const phone = isPhone();   // no model on a phone
  let files = null, events = [], q = '', favOnly = false, gone = false;
  const off = new Set(); // the kinds switched off: every filter is on to begin with (user)

  const open = (id, kind) => host.navigate(`#/${kind}/${encodeURIComponent(id)}`);
  let filing = false; // one at a time while a file is on its way into the folder
  const make = kind => async from => {
    if (filing) return;
    const into = folders.inside;
    // in a folder the file is seen going in first, so nothing covers the screen until it has
    let failed = into ? null : opening(document.querySelector('#app'));
    try {
      filing = !!into;
      const r = (from?.currentTarget || createBtn).getBoundingClientRect();
      const f = into ? await folders.take(kind, createNew(kind), { x: r.left + r.width / 2, y: r.top + r.height / 2 }) : await createNew(kind);
      if (into) { if (gone) return; failed = opening(document.querySelector('#app')); }
      toast(`New ${KINDS[kind].label.toLowerCase()} created`); finished(); open(f.id, kind);
    } catch (e) { failed?.(); if (!(e instanceof auth.AuthError)) toast(`Couldn’t create it: ${e.message}`); }
    finally { filing = false; }
  };
  const btn = (label, run, cls = '', pic) => h(`button.btn.sm${cls}`, { type: 'button', on: { click: run } }, pic ? h('span.home-pic', { html: icon(pic, 14) }) : null, label);
  const sec = (cls, ...kids) => h(`section.${cls}`, ...kids);

  // ---------- header ----------
  const find = h('input.home-find', { placeholder: 'Find a file', 'aria-label': 'Find a file', autocomplete: 'off', spellcheck: false });
  // Create a new file builds its choices in pieces, and the page under it makes room (home-make.js)
  const choices = [
    { label: 'New page', icon: 'page-new', colour: '#55CDDA', run: () => make('page')() },
    { label: 'New tasks', icon: 'tasks-new', colour: '#FFAC2F', run: () => make('workbench')() },
    { label: 'Days off', icon: 'days-off', colour: '#57DB87', run: () => make('plan')() },
    { label: 'New board', icon: 'board-new', colour: '#D98BC9', run: () => make('canvas')() },
    { label: 'New folder', icon: 'folder', colour: '#F8C537', run: () => folders.create() }, // Import is at the foot of the left panel
  ];
  const making = createMake(choices);
  const createBtn = making.button;
  // rows of squares, a few of them blinking
  const ROWS = ['0110110', '1111111', '0010110'];
  const squares = h('div.home-squares', { 'aria-hidden': 'true' }, Array.from({ length: 7 * 12 }, (_, col) => ROWS.map((bits, row) =>
    h('i' + (bits[col % 7] === '1' ? '' : '.no'), (col * 3 + row) % 11 ? {} : { class: 'blink', style: `animation-delay:${(col % 5) * 320}ms` }))));
  const settingsBtn = h('button.home-gear', { type: 'button', 'aria-label': 'Settings', title: 'Settings', html: icon('settings', 18), on: { click: () => host.navigate('#/settings') } });
  const head = h('header.home-top', settingsBtn, h('h1.home-title', 'Benchroom'), squares, createBtn);
  // bottom left (user): a note in one press; the day panel that was here (home-day.js) is put away for now
  const quick = h('button.home-note', { type: 'button', title: 'Quick note', 'aria-label': 'Quick note', html: icon('quick-note', 24), on: { click: () => host.navigate('#/notes/new') } });
  // bottom right (user, 2026-12-30): the same tab, mirrored; Quotes' only door
  const quotes = h('button.home-quote', { type: 'button', title: 'Quotes', 'aria-label': 'Quotes', html: icon('quote', 24), on: { click: () => { arrive(); host.navigate('#/quotes'); } } });

  // ---------- the day in one line, with the AI summary behind it ----------
  const line = h('span.home-line', ' ');
  // the button wears a 3x3 picture and three squares; they keep going while the model writes (home-brief.css)
  const cells = Array.from({ length: 9 }, () => h('i'));
  const paint = bits => cells.forEach((c, i) => c.classList.toggle('on', bits[i] === '1'));
  const PICTURES = ['010101010', '010111010', '101010101', '000010000'];
  paint(PICTURES[0]);
  // two pictures (user, 2026-12-30): the model's summary, and the day in figures (home-progress.js)
  const aiOn = () => !noAi() && aiState(host) === 'on';
  const sumBtn = h('button.home-sum', { type: 'button', on: { click: () => runBrief() } },
    h('span.hm-glyph', { 'aria-hidden': 'true' }, cells), h('span.hm-bits', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')));
  const statBtn = h('button.home-stat', { type: 'button', 'aria-pressed': 'false', html: icon('progress', 24), on: { click: () => { if (review.isOpen) review.hide(); else review.show(); relabel(); } } });
  const name = (b, text) => { b.title = text; b.setAttribute('aria-label', text); };
  let stepping = null;
  const working = on => {
    clearInterval(stepping); let n = 0;
    sumBtn?.classList.toggle('is-busy', on);
    if (on) stepping = setInterval(() => paint(PICTURES[++n % PICTURES.length]), 160); else paint(PICTURES[0]);
  };
  const briefNote = h('span.tk-note');
  const chatLog = h('div.home-chat');
  const chatIn = h('input', { placeholder: 'Ask about your day', 'aria-label': 'Ask about the summary', autocomplete: 'off' });
  let briefCtl = null, chatThread = null, chatBusy = false, lastBrief = '';
  const askBtn = bornButton('Ask', 'send', '#AEF25F', () => askBrief(chatIn.value));
  askBtn.setAttribute('data-ai', '');
  const copyBtn = bornButton('Copy', 'copy', '#55CDDA', () => navigator.clipboard.writeText(lastBrief).then(() => {
    copyBtn.say('Copied', 'check'); toast('Copied'); setTimeout(() => copyBtn.say('Copy', 'copy'), 1600);
  }));
  const againBtn = bornButton('Again', 'refresh', '#FFAC2F', () => write());
  const hideBtn = bornButton('Hide', 'x', '#D98BC9', () => { brief.hide(); relabel(); });
  const brief = createBriefView({ render: markdown, buttons: [copyBtn, againBtn, hideBtn], ask: askBtn, note: briefNote, chatLog, chatIn });

  async function askBrief(question) {
    if (chatBusy || !question.trim()) return;
    chatBusy = true; chatIn.value = '';
    const reply = h('div.bc-ai', h('span.hb-think', { role: 'status', 'aria-label': 'Thinking' }, h('i'), h('i'), h('i')));
    chatLog.append(h('div.bc-me', question), reply); chatLog.scrollTop = chatLog.scrollHeight;
    const say = typer(reply, markdown, () => { chatLog.scrollTop = chatLog.scrollHeight; });
    try {
      let text = question;
      if (!chatThread) { chatThread = new AiThread(host, 'Briefing chat'); text = `My briefing for today:\n${lastBrief}\n\nNotes it was made from:\n${await gather(files || [])}\n\nAnswer briefly in Markdown. My question: ${question}`; }
      const ans = await chatThread.ask(text, { onUpdate: t => say.feed(t) });
      await say.finish(unfence(ans));
    } catch (e) { say.stop(); reply.textContent = `Couldn’t answer: ${e.message}`; }
    chatBusy = false; chatLog.scrollTop = chatLog.scrollHeight;
  }
  chatIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); askBrief(chatIn.value); } e.stopPropagation(); });

  const ready = on => { copyBtn.hidden = againBtn.hidden = !on; chatIn.parentElement.hidden = !on; };
  const keep = b => {
    lastBrief = unfence(b.text);
    briefNote.textContent = `Updated ${clock(new Date(b.at))}`;
    ready(true);
  };
  const review = createProgress({ files: () => files, open: (fileId, taskId) => { wantTask(fileId, taskId); open(fileId, 'workbench'); } });
  function relabel() {
    sumBtn.hidden = !aiOn() && !briefCtl && !brief.isOpen;
    name(sumBtn, briefCtl ? 'Writing your summary' : brief.isOpen ? 'Hide summary' : lastBrief ? 'Show summary' : 'Summarize my day');
    name(statBtn, review.isOpen ? 'Hide your day in figures' : 'Your day in figures');
    statBtn.setAttribute('aria-pressed', String(review.isOpen));
  }
  const offStatus = [host.on('status', relabel), host.on('relay', relabel)];
  async function runBrief() {
    if (briefCtl) return;
    if (brief.isOpen) { brief.hide(); return relabel(); }
    if (lastBrief) { brief.show(); return relabel(); }   // "Again" inside it writes a new one
    await write();
  }
  async function write() {
    if (briefCtl || !aiOn()) return;
    briefCtl = new AbortController();
    chatThread = null; chatLog.replaceChildren();
    ready(false); briefNote.textContent = '';
    working(true);
    brief.writing('Reading your tasks and recent work…');
    relabel();
    try {
      const b = await makeBriefing(host, files || [], { signal: briefCtl.signal, onUpdate: t => brief.write(t) });
      await brief.finish(unfence(b.text));
      keep(b); play('success');
    } catch (e) {
      if (!briefCtl?.signal.aborted) { brief.fail(`Couldn’t make it: ${e.message}`); againBtn.hidden = false; }
    } finally { briefCtl = null; working(false); relabel(); }
  }

  // ---------- what is due and what is next, said in that one line ----------
  const list = h('div.home-rows');
  const nameBtn = (label, run) => h('button.home-name', { type: 'button', on: { click: run } }, h('span.tk-text', label));
  const todayBlocks = () => { const from = new Date(); from.setHours(0, 0, 0, 0); return occurrences(events, from, new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1)); };
  function paintToday() {
    const due = dueNow(), blocks = todayBlocks();
    const next = blocks.find(o => !o.ev.allDay && !o.state.doneAt && o.end > new Date());
    const parts = [due.today.length ? `${due.today.length} due today` : '', due.overdue.length ? `${due.overdue.length} overdue` : ''].filter(Boolean);
    line.textContent = [parts.length ? `${parts.join(', ')}.` : 'Nothing is due.', next ? (next.start > new Date() ? `Next block at ${clock(next.start)}.` : `On now: ${next.ev.title || 'Untitled'}.`) : ''].filter(Boolean).join(' ');
  }

  // ---------- files ----------
  const mine = () => inSpace(files || []); // the workspace you are in
  const shown = () => mine().filter(f => drive.kindOf(f.name) && !(phone && drive.kindOf(f.name) === 'canvas'))
    .sort((a, b) => (oldest ? -1 : 1) * (b.modifiedTime || '').localeCompare(a.modifiedTime || ''));

  const fileRow = f => {
    const kind = drive.kindOf(f.name), title = drive.titleOf(f.name), fav = drive.isFavourite(f);
    const name = nameBtn(title, () => open(f.id, kind));
    const lead = h('span.home-lead', { title: KINDS[kind].label, html: icon(KINDS[kind].icon, 16) });
    const row = h('div.home-row', { 'data-id': f.id, 'data-kind': kind },
      lead,
      h('div.home-file', name,
        h('span.home-meta', drive.tagsOf(f).map(t => `#${t}`).join(' ')),
        h('button.home-act.home-move', { type: 'button', title: 'Move to a folder', 'aria-label': `Move ${title} to a folder`, 'aria-haspopup': 'menu', html: icon('folder', 14), on: { click: e => folders.moveMenu(e.currentTarget, f) } }),
        h('button.home-act', { type: 'button', title: 'Delete', 'aria-label': `Delete ${title}`, html: icon('trash', 14), on: { click: () => remove(f) } }),
        h('button.home-act.home-star' + (fav ? '.on' : ''), { type: 'button', title: fav ? 'Remove star' : 'Star', 'aria-label': `Star ${title}`, 'aria-pressed': String(fav), html: icon('star', 16), on: { click: e => { popSquares(e.currentTarget, !fav); star(f); } } })),
      h('span.home-when', ago(f.modifiedTime)));
    row.addEventListener('pointerdown', e => folders.grab(e, f, row));
    name.addEventListener('keydown', e => {
      if (e.key === 'F2') { e.preventDefault(); rename(f, name); }
      else if (e.key === 'Delete') { e.preventDefault(); remove(f); }
    });
    return row;
  };

  const synced = h('span.home-meta', 'Syncing…');
  const folders = createFolders({ files: () => files, changed: () => paintFiles(), forget: id => { files = files.filter(x => x.id !== id); }, rows: () => [...list.children] });
  folders.open();
  let oldest = false;
  const pickFilter = e => {
    const tick = (label, on) => (on ? `${label}  ✓` : label);
    menu(e.currentTarget, [
      { label: 'Create folder', icon: 'folder-open', run: () => folders.create() },
      { head: 'Sort' },
      { label: tick('Latest first', !oldest), run: () => { oldest = false; paintFiles(); } },
      { label: tick('Oldest first', oldest), run: () => { oldest = true; paintFiles(); } },
      { head: 'Show' },
      { label: tick('All files', !off.size && !favOnly), run: () => { off.clear(); favOnly = false; paintFiles(); } },
      ...FILTERS.filter(([k]) => k !== 'canvas' && !chips.find(c => c.dataset.kind === k)?.hidden).map(([kind, label]) => ({ label: tick(label, !off.has(kind)), icon: KINDS[kind].icon, run: () => flip(kind) })),
    ]);
  };
  /** With everything on, pressing a kind picks it alone; after that each press switches one on or off (user, 2026-12-28).
   * Switching the last one off turns them all back on: an empty list says nothing. */
  function flip(kind) {
    if (!off.size) for (const c of chips) { if (!c.hidden && c.dataset.kind !== kind) off.add(c.dataset.kind); }
    else if (!off.delete(kind)) off.add(kind);
    if (chips.every(c => c.hidden || off.has(c.dataset.kind))) off.clear();
    paintFiles();
  }
  // each filter arrives as its picture alone, and takes its word once the screen is up; it is the word's width all along
  const chips = FILTERS.filter(([k]) => !(phone && k === 'canvas')).map(([kind, label]) => h('button.home-tab', { type: 'button', 'data-kind': kind, 'aria-label': label, on: { click: () => flip(kind) } },
    h('span.home-word', { 'aria-hidden': 'true' }, [...label].map(c => h('i', c))), h('span.home-mark', { 'aria-hidden': 'true', html: icon(KINDS[kind].icon, 14) })));
  for (const c of chips) { c.title = c.getAttribute('aria-label'); c.hidden = true; if (named) c.classList.add('mini'); }
  // the words come letter by letter, one filter after another, stay a while and draw back to the picture
  let worded = named, shrink = null;
  const mini = chip => {
    const from = chip.offsetWidth; chip.classList.add('mini');
    if (!still() && from) chip.animate([{ width: `${from}px` }, { width: `${chip.offsetWidth}px` }], { duration: 240, easing: 'steps(3, end)' });
  };
  const words = wait => {
    if (named) return;
    const seen = chips.filter(c => !c.hidden);
    if (!seen.length) return;
    worded = true;
    const letters = seen.flatMap(chip => [...chip.querySelectorAll('i')]);
    letters.forEach((letter, i) => {
      const put = () => { letter.parentNode.parentNode.classList.add('said'); letter.classList.add('on'); };
      if (still()) put(); else setTimeout(put, wait + i * BEAT);
    });
    shrink = setTimeout(() => { named = true; seen.forEach(mini); }, (still() ? 0 : wait + letters.length * BEAT) + WORDS_FOR);
  };
  /** Only the kinds you have files of get a filter; with none there is no row at all. */
  function paintChips() {
    for (const c of chips) c.hidden = !mine().some(f => drive.kindOf(f.name) === c.dataset.kind);
    for (const kind of [...off]) if (files && chips.find(c => c.dataset.kind === kind)?.hidden) off.delete(kind);
    const seen = chips.filter(c => !c.hidden);
    for (const c of chips) { c.classList.toggle('first', c === seen[0]); c.classList.toggle('last', c === seen.at(-1)); }
  }
  const starred = h('button.home-starred', { type: 'button', title: 'Starred only', 'aria-label': 'Starred only', html: icon('star', 16), on: { click: () => { favOnly = !favOnly; paintFiles(); } } });
  const clear = () => { off.clear(); favOnly = false; find.value = q = ''; paintToday(); };
  // the workspace's name, and the arrow beside it that changes workspace (space-switch.js)
  const switcher = createSwitcher({
    files: () => files, changed: () => paintFiles(),
    moved: () => { clear(); folders.reset(); paintFiles(); build(list.children, 0, BEAT / 2); },
    pressed: () => { clear(); paintFiles(); folders.leave(); },
  });
  // with one kind picked, a way to make one more of it (user, 2026-12-27)
  const addKind = h('button.home-add', { type: 'button', hidden: true, on: { click: e => make(addKind.dataset.kind)(e) } });
  const paintAdd = () => {
    const on = chips.filter(c => !c.hidden).map(c => c.dataset.kind).filter(k => !off.has(k)), kind = !favOnly && on.length === 1 ? on[0] : '';
    addKind.hidden = !kind;
    if (!kind || addKind.dataset.kind === kind) return;
    addKind.dataset.kind = kind;
    addKind.replaceChildren(h('span.home-pic', { html: icon('plus', 14) }), `Create ${kind === 'workbench' ? 'tasks' : KINDS[kind].label.toLowerCase()}`);
  };
  const band = h('div.home-band', h('i'), starred, switcher.el, h('i'), h('div.home-chips', chips), h('i'));
  const filesBar = h('div.home-tools', h('div.home-line2', h('label.home-search', find), synced, addKind,
    phone ? h('button.home-import.home-filter', { type: 'button', 'aria-label': 'Filter and sort', title: 'Filter and sort', 'aria-haspopup': 'menu', html: icon('filter', 14), on: { click: pickFilter } }) : h('button.home-import', { type: 'button', title: 'A new folder for your files', on: { click: () => folders.create() } }, h('span.home-pic', { html: icon('folder-open', 14) }), 'Create folder')));

  function paintFiles() {
    paintChips();
    paintAdd();
    folders.paint();
    const inside = folders.inside;
    switcher.paint();
    switcher.el.classList.toggle('is-away', !!inside); // in a folder this is not the whole workspace, so it folds away
    // a kind, the star or a search looks everywhere; otherwise what is in a folder is only there
    const here = f => (inside ? f.appProperties?.folder === inside : !!(off.size || favOnly || q) || !f.appProperties?.folder || !(files || []).some(x => x.id === f.appProperties.folder));
    starred.classList.toggle('on', favOnly); starred.setAttribute('aria-pressed', String(favOnly));
    for (const c of chips) { const on = !off.has(c.dataset.kind); c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); }
    const rows = shown().filter(f => here(f) && !off.has(drive.kindOf(f.name)) && (!favOnly || drive.isFavourite(f)) && (!q || drive.titleOf(f.name).toLowerCase().includes(q) || drive.tagsOf(f).some(t => t.includes(q))));
    const empty = text => h('p.home-empty', { html: `${clip('empty-shrug', { size: 35 })}<span>${text}</span>` });
    list.replaceChildren(...(rows.length ? rows.map(fileRow) : [!files ? h('p.home-empty', { html: `${clip('loading-walk', { size: 35, loop: true })}<span>Loading your files…</span>` }) : q || off.size || favOnly ? empty('Nothing matches') : empty(inside ? 'This folder is empty. Drag a file onto it.' : 'Nothing here yet. Make a page, tasks or a board above.')]));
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
      await drive.deleteFile(f.id); play('delete');
      files = files.filter(x => x.id !== f.id);
      if (drive.kindOf(f.name) === 'workbench') forgetWorkbench(f.id);
      host.emit('file.deleted', { kind: drive.kindOf(f.name), id: f.id }); paintFiles();
    } catch (e) { if (!(e instanceof auth.AuthError)) toast(`Couldn’t delete it: ${e.message}`); }
  }

  async function load() {
    paintFiles();
    try { files = await drive.listFiles(); if (await seedStarter(files).catch(() => false)) files = await drive.listFiles(); synced.textContent = `Synced ${clock(new Date())}`; paintFiles(); review.refresh(); }
    catch (e) {
      if (e instanceof auth.AuthError) return;
      synced.textContent = 'Not synced';
      list.replaceChildren(h('p.home-empty', `Couldn’t load your files: ${e.message}`), h('div', btn('Try again', load)));
    }
  }

  // a phone keeps the times to itself (home.css): each shows once, one after another, when you arrive, and goes again
  function peekTimes(after) {
    if (!matchMedia('(max-width: 700px)').matches) return;
    [...list.querySelectorAll('.home-when')].slice(0, 12).forEach((when, i) => {
      setTimeout(() => when.classList.add('peek'), after + i * BEAT * 2);
      setTimeout(() => when.classList.remove('peek'), after + i * BEAT * 2 + 2400);
    });
  }

  // ---------- put it together ----------
  const summary = sec('home-day', h('div.home-bar', line, sumBtn, statBtn), brief.el, review.el);
  // they come in ten seconds after the app was opened (user); their room is kept, so nothing moves when they do
  const wait = 10000 - performance.now();
  if (wait > 0) { summary.classList.add('home-wait'); setTimeout(() => { summary.classList.remove('home-wait'); if (summary.isConnected) build([line, sumBtn, statBtn]); }, wait); }
  const main = h('div.home-main', h('div.home-col', summary), band,
    h('div.home-col', sec('home-files', filesBar, folders.el, list)));
  const page = h('div.screen.tk-page.home-page', head, h('div.home-body', main, quick, quotes));
  head.after(making.drawer);
  root.append(page);
  // the screen builds up one piece at a time; the rows take their turn once the files are here
  const began = performance.now(), top = [settingsBtn, head.querySelector('.home-title'), squares, createBtn, quick, quotes, summary];
  const bandAt = top.length * BEAT, under = [...band.querySelectorAll(':scope > :not(.home-chips), .home-tab'), filesBar.querySelector('.home-line2')];
  relabel();
  intro();
  build(top);
  build(under, bandAt);

  find.addEventListener('input', () => { q = find.value.trim().toLowerCase(); paintToday(); paintFiles(); });
  const onKey = e => {
    if (e.target.closest?.('input.rename') || document.querySelector('.cmd, .dlg-scrim, .hp-full') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const names = [...root.querySelectorAll('.home-page button.home-name')].filter(b => b.offsetParent);
      if (!names.length || (e.target !== find && e.target !== document.body && !names.includes(e.target))) return;
      const i = names.indexOf(e.target), step = e.key === 'ArrowDown' ? 1 : -1;
      names[i < 0 ? 0 : (i + step + names.length) % names.length].focus(); e.preventDefault();
    } else if (e.key === 'Enter' && e.target === find) { list.querySelector('button.home-name')?.click(); e.preventDefault(); }
    else if (e.key.length === 1 && e.key !== ' ' && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) find.focus();
  };
  addEventListener('keydown', onKey);
  const goHome = () => folders.leave();
  addEventListener('benchroom-home', goHome);
  const unsubscribe = onNotify(paintToday);
  paintToday();
  const cached = phone ? null : cachedBriefing();
  if (cached) { keep(cached); brief.set(lastBrief); if (briefingAuto()) brief.show(); relabel(); }   // folded away unless asked for every day
  loadCalendar().then(ev => { if (!gone) { events = ev; paintToday(); } }).catch(() => {});   // offline: Today shows tasks only
  addEventListener('benchroom-files', load); // something was imported
  // made, renamed, moved or deleted on another computer: the list and Today follow
  const onPoll = watching(() => true, now => {
    files = now; synced.textContent = `Synced ${clock(new Date())}`; paintFiles(); paintToday();
    loadCalendar().then(ev => { if (!gone) { events = ev; paintToday(); } }).catch(() => {});
  });
  await load();
  if (!gone) {
    const past = performance.now() - began, rowsAt = Math.max(0, bandAt + under.length * BEAT - past);
    build(list.children, rowsAt, BEAT / 2); // the files come twice as quickly as the rest
    words(rowsAt + (Math.min(list.children.length, 24) + 3) * BEAT);
    peekTimes(rowsAt + (Math.min(list.children.length, 24) + 4) * BEAT);
  }
  scanAll().catch(() => {});
  if (!cached && briefingAuto() && files && aiOn()) write();
  const cleanup = () => { gone = true; clearTimeout(shrink); if (worded) named = true; offStatus.forEach(off => off?.()); review.hide(); folders.destroy(); making.destroy(); brief.destroy(); working(false); removeEventListener('keydown', onKey); removeEventListener('benchroom-home', goHome); unsubscribe(); briefCtl?.abort(); removeEventListener('benchroom-files', load); };
  cleanup.onPoll = onPoll;
  return cleanup;
}

// a high five the first time Home opens in a sitting
