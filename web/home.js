// Home: a poster and one OPTIONS window. The window lists "new" entries and every file in the Drive app folder,
// newest first. Type to filter, ↑/↓ to move the red bar, Enter opens, F2 renames, Delete removes (after a confirm).
import { h, ago, toast, markdown, icon } from './ui.js';
import { confirmDialog } from './dialog.js';
import { makeBriefing, cachedBriefing, briefingAuto, unfence, gather } from './briefing.js';
import { AiThread } from './aichat.js';
import { readSheet, boardToWorkbench, parseUpdates, sheetKind } from './monday-import.js';
import { art } from './pixelart.js';
import { isPhone } from './device.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import { KINDS, createNew, fileName, cleanTitle } from './files.js';


const clock = () => new Date().toTimeString().slice(0, 5);

export async function renderHome(root, host) {
  const me = auth.getProfile();
  const first = (me?.name || '').split(' ')[0];
  let files = null, q = '', sel = 0;

  const count = h('span.hm-count', 'Loading…'), synced = h('span', 'Syncing…');
  const poster = h('div.poster.hm-id',
    h('div.hm-title', 'Benchroom’', String(new Date().getFullYear()).slice(2)),
    h('div.hm-strike', 'Boards, pages and tasks in one place'),
    h('div.hm-status', h('span', first || 'you'), h('i', '·'), synced, h('i', '·'), count),
    h('div.poster-stamps', h('span.stamp', 'Drive'), isPhone() ? null : h('span.stamp.dim', host.state.serverless ? (host.state.relay ? 'AI on' : 'AI off') : 'Local AI')));

  const find = h('input.cmd-input', { placeholder: 'Find a file', 'aria-label': 'Find a file', autocomplete: 'off', spellcheck: false });
  const list = h('div.opts', { role: 'listbox' });
  // Bring in files made elsewhere: .workbench and .canvas files (JSON) and Markdown documents.
  const picker = h('input', { type: 'file', multiple: true, accept: '.workbench,.canvas,.md,.json,.xlsx', hidden: true });
  const importBar = h('div.import-bar', picker, h('button.btn.ghost.sm', { type: 'button', title: 'Add .workbench, .canvas, .md or Monday.com .xlsx files from your computer', on: { click: () => picker.click() } }, 'Import files…'));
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
  const win = h('div.win.home-win', h('span.win-tab', 'Files'), h('div.win-title', 'Files'), h('div.cmd-find', find), list, importBar);
  // ---------- AI briefing: tasks, what's coming, and where you left off ----------
  const briefBody = h('div.brief-body');
  // Ask about the summary: the first question carries the briefing and today's notes, later ones continue the same thread.
  const chatLog = h('div.brief-chat');
  const chatIn = h('input.cmd-input', { placeholder: 'Ask about your day', 'aria-label': 'Ask about the briefing', autocomplete: 'off' });
  let chatThread = null, chatBusy = false, lastBrief = '';
  async function askBrief(q) {
    if (chatBusy || !q.trim()) return;
    chatBusy = true; chatIn.value = '';
    const you = h('div.bc-me', q), reply = h('div.bc-ai.is-wait', 'Thinking…');
    chatLog.append(you, reply); chatLog.scrollTop = chatLog.scrollHeight;
    try {
      let text = q;
      if (!chatThread) { chatThread = new AiThread(host, 'Briefing chat'); text = `My briefing for today:\n${lastBrief}\n\nNotes it was made from:\n${await gather(files || [])}\n\nAnswer briefly in Markdown. My question: ${q}`; }
      const ans = await chatThread.ask(text, { onUpdate: t => { reply.classList.remove('is-wait'); reply.innerHTML = markdown(t); chatLog.scrollTop = chatLog.scrollHeight; } });
      reply.classList.remove('is-wait'); reply.innerHTML = markdown(unfence(ans));
    } catch (e) { reply.classList.remove('is-wait'); reply.textContent = `Couldn’t answer: ${e.message}`; }
    chatBusy = false; chatLog.scrollTop = chatLog.scrollHeight;
  }
  chatIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); askBrief(chatIn.value); } e.stopPropagation(); });
  const chatBar = h('div.brief-ask', { hidden: true }, chatIn, h('button.btn.sm.primary', { type: 'button', on: { click: () => askBrief(chatIn.value) } }, 'Ask'));
  const brief = h('div.win.brief', h('span.win-tab', 'Briefing'), briefBody, chatLog, chatBar);
  let briefCtl = null;
  const showBrief = b => {
    lastBrief = unfence(b.text); chatBar.hidden = false;
    briefBody.replaceChildren(h('div.brief-text', { html: markdown(unfence(b.text)) }),
      h('div.brief-foot', h('span.meta', `Updated ${new Date(b.at).toTimeString().slice(0, 5)}`), h('span.grow'),
        h('button.btn.sm', { type: 'button', on: { click: () => navigator.clipboard.writeText(b.text).then(() => toast('Copied')) } }, 'Copy'),
        h('button.btn.sm', { type: 'button', on: { click: () => runBrief() } }, 'Refresh')));
  };
  const showBriefStart = msg => briefBody.replaceChildren(h('div.brief-start', h('span', msg || 'A short summary of your tasks and recent work.'),
    h('button.btn.primary.sm', { type: 'button', on: { click: () => runBrief() } }, 'Summarize my day')));
  async function runBrief() {
    if (briefCtl) return;
    briefCtl = new AbortController();
    chatThread = null; chatLog.replaceChildren(); chatBar.hidden = true;
    briefBody.replaceChildren(h('div.brief-wait', 'Reading your tasks and recent work…'));
    try {
      const b = await makeBriefing(host, files || [], { signal: briefCtl.signal, onUpdate: t => { briefBody.replaceChildren(h('div.brief-text', { html: markdown(t) })); } });
      showBrief(b);
    } catch (e) { if (!briefCtl?.signal.aborted) showBriefStart(`Couldn’t make it: ${e.message}`); }
    finally { briefCtl = null; }
  }
  const out = h('div.home-foot', h('button.btn.ghost.sm', { on: { click: () => auth.signOut() } }, `Sign out${me?.email ? ' · ' + me.email : ''}`));
  const side = h('div.hm-side', poster, isPhone() ? null : brief, out);
  const screen = h('div.screen.home', h('div.home-wrap.hm', side, win));
  root.append(screen);

  const make = kind => async () => {
    try { const f = await createNew(kind); toast(`New ${KINDS[kind].label.toLowerCase()} created`); open(f, kind); }
    catch (e) { if (!(e instanceof auth.AuthError)) toast(`Couldn’t create it: ${e.message}`); }
  };
  const open = (f, kind) => host.navigate(`#/${kind}/${encodeURIComponent(f.id)}`);

  // The rows currently shown: new entries first, then files (filtered by what was typed).
  const rows = () => {
    const phone = isPhone(); // no canvases on a phone
    const news = Object.entries(KINDS).filter(([kind]) => !(phone && kind === 'canvas')).map(([kind, k]) => ({ news: true, tag: 'New', label: `New ${k.label.toLowerCase()}`, run: make(kind) }));
    const fs = (files || []).filter(f => drive.kindOf(f.name) && !(phone && drive.kindOf(f.name) === 'canvas'))
      .sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || ''))
      .filter(f => !q || drive.titleOf(f.name).toLowerCase().includes(q) || drive.tagsOf(f).some(t => t.includes(q)))
      .map(f => ({ file: f, kind: drive.kindOf(f.name), tag: KINDS[drive.kindOf(f.name)].tag, label: drive.titleOf(f.name), meta: [...drive.tagsOf(f).map(t => `#${t}`), ago(f.modifiedTime)].join('  '), run: () => open(f, drive.kindOf(f.name)) }));
    return q ? fs : [...news, ...fs];
  };

  function paint() {
    count.textContent = files ? `${files.filter(f => drive.kindOf(f.name)).length} files` : 'loading…';
    const rs = rows(); sel = Math.min(sel, Math.max(0, rs.length - 1));
    const els = rs.map((r, i) => {
      // (a line goes between the three "New" entries and the files: see below)
      const nameEl = h('span.grow', r.label);
      const el = h('button' + (i === sel ? '.on' : '') + (r.news ? '.is-new' : ''), { role: 'option', on: {
        click: e => { if (e.target.closest('.row-del, input')) return; sel = i; r.run(); },
        mousemove: () => { if (sel !== i) { list.querySelector('.on')?.classList.remove('on'); sel = i; el.classList.add('on'); } },
        dblclick: e => { if (r.file && e.target === nameEl) { e.preventDefault(); rename(r, nameEl); } },
      } }, h('span.tag', r.tag), nameEl, r.meta ? h('span.meta', r.meta) : null,
        r.file ? h('span.row-del', { role: 'button', title: 'Delete', 'aria-label': `Delete ${r.label}`, on: { click: e => { e.stopPropagation(); remove(r.file); } }, html: icon('x', 14) }) : null);
      return el;
    });
    const pix = (n, t) => h('li.pix', { html: `${art(n, 5)}<span>${t}</span>` });
    const firstFile = rs.findIndex(r => r.file);
    if (firstFile > 0) els.splice(firstFile, 0, h('div.opts-sep', { role: 'separator' })); // the line between what you can make and what you already have
    if (!els.length) els.push(files ? pix('search', 'Nothing matches') : h('li', 'Loading your files…'));
    else if (files && !q && !rs.some(r => r.file)) els.push(pix('folder', 'Nothing here yet. Pick one above and begin.'));
    list.replaceChildren(...els);
    list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }

  async function load() {
    paint();
    try { files = await drive.listFiles(); synced.textContent = `Synced ${clock()}`; paint(); }
    catch (e) {
      if (e instanceof auth.AuthError) return;
      list.replaceChildren(h('li', `Couldn’t load your files: ${e.message}`), h('button', { on: { click: load } }, h('span.tag', 'Retry'), h('span.grow', 'Try again')));
    }
  }

  function rename(r, nameEl) {
    const f = r.file, kind = r.kind, old = drive.titleOf(f.name);
    const input = h('input.rename', { value: old, 'aria-label': 'Name' });
    let done = false;
    const finish = async save => {
      if (done) return; done = true;
      const next = cleanTitle(input.value);
      input.replaceWith(nameEl);
      find.focus();
      if (!save || next === old) return;
      nameEl.textContent = next;
      try { const res = await drive.renameFile(f.id, fileName(next, kind)); f.name = res.name; f.modifiedTime = res.modifiedTime; paint(); }
      catch (e) { nameEl.textContent = old; if (!(e instanceof auth.AuthError)) toast(`Couldn’t rename it: ${e.message}`); }
    };
    input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', e => e.stopPropagation());
    nameEl.replaceWith(input); input.focus(); input.select();
  }

  async function remove(f) {
    if (!(await confirmDialog({ title: `Delete “${drive.titleOf(f.name)}”?`, message: 'It is removed from your Drive for good. This can’t be undone.', confirm: 'Delete', danger: true }))) return;
    try { await drive.deleteFile(f.id); files = files.filter(x => x.id !== f.id); host.emit('file.deleted', { kind: drive.kindOf(f.name), id: f.id }); paint(); }
    catch (e) { if (!(e instanceof auth.AuthError)) toast(`Couldn’t delete it: ${e.message}`); }
  }

  find.addEventListener('input', () => { q = find.value.trim().toLowerCase(); sel = 0; paint(); });
  const onKey = e => {
    if (e.target.closest?.('input.rename') || document.querySelector('.cmd') || e.ctrlKey || e.metaKey || e.altKey) return;
    const rs = rows(), cur = rs[sel];
    if (e.key === 'ArrowDown') { sel = (sel + 1) % Math.max(1, rs.length); paint(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = (sel + rs.length - 1) % Math.max(1, rs.length); paint(); e.preventDefault(); }
    else if (e.key === 'Enter' && cur && e.target.tagName !== 'BUTTON') { cur.run(); e.preventDefault(); }
    else if (e.key === 'F2' && cur?.file) { const n = list.querySelector('.on .grow'); if (n) rename(cur, n); e.preventDefault(); }
    else if (e.key === 'Delete' && cur?.file && e.target !== find) { remove(cur.file); }
    else if (e.key.length === 1 && e.target !== find && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) find.focus();
  };
  addEventListener('keydown', onKey);
  find.focus();
  const cached = cachedBriefing();
  cached ? showBrief(cached) : showBriefStart();
  await load();
  if (!cached && briefingAuto() && files && !isPhone()) runBrief();
  return () => { removeEventListener('keydown', onKey); briefCtl?.abort(); };
}
