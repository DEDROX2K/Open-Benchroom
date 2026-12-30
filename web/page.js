// Document screen (#/page/<driveFileId>): writing on BlockNote, saved as a Markdown file in Drive (page-store.js),
// with the model's notes in the margins (margin.js). Styles are in page.css and blocks.css.
// The title is the file name. Pictures are separate Drive files, written in the Markdown as ![alt](drive:<id>).
// The exact blocks are kept beside the Markdown (page-doc.js). Older block-JSON pages ("Essay.page") are converted to
// Markdown the first time they are opened. BlockNote is a vendored bundle (web/vendor/blocknote, made by
// scripts/vendor-blocknote.js) and is only downloaded when a document is opened.
import { clip } from './icon-life.js';
import * as drive from './drive.js';
import { suggestTitle, suggestTags } from './autotag.js';
import * as auth from './auth.js';
import { h, toast, icon, edgeResize, markdown, screenTitle } from './ui.js';
import { openFileMenu, fileItems, dotsButton } from './file-menu.js';
import { isPhone } from './device.js';
import { oneShot, INSTRUCTIONS } from './aichat.js';
import { play } from './sound.js';
import { cleanTitle, fileName } from './files.js';
import { pageToMarkdown, driveUrl, driveIdOf, wordStats } from './doc-model.js';
import { promptDialog } from './dialog.js';
import { createSaver, readDraft, draftKey } from './page-store.js';
import { createSuggest } from './suggest.js';
import { createInspector } from './inspect.js';
import { appChat } from './chat-dock.js';
import { createThink } from './think.js';
import { createByline } from './page-head.js';
import { toolbarIcons } from './toolbar-icons.js';
import { createAskLine } from './ask-line.js';
import { createFind, showOutline, download } from './page-tools.js';
import { normalizePage } from './page-model.js';
import { createPageAi } from './page-ai.js';
import { createReview } from './page-review.js';
import { pickTable } from './table-grid.js';
import { pickColor } from './color-panel.js';
import { typer } from './typer.js';
import { stamp, storedBlocks, panelsIn, forMarkdown, splitPages, joinPages } from './page-doc.js';
import { pageSheets, MAX_SHEETS } from './sheets.js';
import { oops } from './oops.js';
import { mountPreviews } from './linkpreview.js';
import { mountLinks } from './links.js';
import { Margin } from './margin.js';
import { PhoneNotes } from './notes-phone.js';
import { splitSidecar, joinSidecar, emptyData, flatten, findQuote, quoteOf } from './margin-model.js';

const MAX_IMAGE = 15 * 1024 * 1024;

let cssReady = null;
const loadCss = () => cssReady ||= Promise.all(['./vendor/blocknote/blocknote.css', './blocks.css'].map(p => new URL(p, import.meta.url).href).map(href => new Promise(res => {
  const l = h('link', { rel: 'stylesheet', href });
  l.onload = l.onerror = () => res(); document.head.append(l);
})));

/** Turn a legacy .page into a Markdown file. Resolves with the new file ({ id, name, ... }). */
async function migrate(meta) {
  const title = cleanTitle(meta.name.replace(/\.page$/, ''));
  const created = await drive.createText(fileName(title, 'page'), pageToMarkdown(normalizePage(await drive.readFile(meta.id))));
  await drive.renameFile(meta.id, `${title}.page.bak`);
  return created;
}

// saving: a hand at work, then a thumbs up; the words stay for screen readers and the hover bubble
const savedMark = label => `${clip(label === 'Saved' ? 'saved-thumbs-up' : 'saving', { size: 14, loop: label !== 'Saved' })}<span class="vh">${label}</span>`;

/** The selection starts where a block starts and ends where one ends (or is everything). */
const wholeBlocks = ({ empty, $from, $to }) => !empty
  && (!$from.parent.isTextblock || $from.parentOffset === 0) && (!$to.parent.isTextblock || $to.parentOffset === $to.parent.content.size);

export async function renderPage(root, host, fileId) {
  const screen = h('div.screen.doc.writing', h('div.doc-note', 'Opening…'));
  root.append(screen);
  // The editor library and the file's text load at the same time as the file's details, not one after another.
  const libP = Promise.all([import('./vendor/blocknote/blocknote.js'), loadCss()]); libP.catch(() => {});
  const textP = drive.readText(fileId).catch(e => e); // (a failed read shows up below, with the details)
  const fail = (title, msg) => screen.replaceChildren(oops(title, msg));

  let meta, remote;
  try {
    meta = await drive.getFile(fileId);
    if (!drive.isMarkdown(meta.name)) {
      const f = await migrate(meta);
      toast('Converted to Markdown. The old copy is kept as .page.bak');
      location.replace(`#/page/${encodeURIComponent(f.id)}`);
      return;
    }
    remote = await textP;
    if (remote instanceof Error) throw remote;
  } catch (e) {
    if (e instanceof auth.AuthError) return;
    fail('Page not found', e.status === 404 ? 'This page doesn’t exist any more.' : `Couldn’t open this page: ${e.message}`);
    return;
  }

  // Writing that never reached Drive (the window closed, the connection dropped) comes back.
  let start = { text: remote, title: drive.titleOf(meta.name) }, restored = false;
  const draft = readDraft(localStorage, fileId);
  if (draft && (draft.text !== remote || cleanTitle(draft.title) !== start.title)) {
    if (draft.base === (meta.md5Checksum || '')) { start = { text: draft.text, title: draft.title }; restored = true; toast('Your unsaved changes are back.'); }
    else {
      try {
        await drive.createText(fileName(`${cleanTitle(draft.title)} (unsaved copy)`, 'page'), draft.text);
        localStorage.removeItem(draftKey(fileId));
        toast('This page changed somewhere else. Your unsaved writing is kept as a separate copy.');
      } catch { toast('Couldn’t make a copy of your unsaved writing yet. It is still kept on this computer.'); }
    }
  }

  const whole0 = splitSidecar(start.text); // the model's margin notes ride at the end of the file; the editor never sees them
  // The file's pages. The one on screen lives in `md` and `data`; the others wait in `pages`. `data` stays one object,
  // because the margin notes hold on to it.
  const texts = splitPages(whole0.body);
  const pages = texts.map((t, i) => ({ md: t, data: texts.length > 1 ? whole0.data.pages?.[i] || emptyData() : whole0.data }));
  const where = `benchroom.sheet.${fileId}`;
  let cur = Math.min(pages.length - 1, Math.max(0, Number(localStorage.getItem(where)) || 0));
  const text = pages[cur].md, data = { ...pages[cur].data };
  delete data.pages;
  let title = start.title, md = text, seen = '';
  screenTitle('page', fileId, title || 'Untitled');

  const status = h('span.pg-status', { role: 'status', title: 'Saved', html: savedMark('Saved') });
  const titleEl = h('textarea.doc-title', { rows: 1, value: title, placeholder: 'Untitled', 'aria-label': 'Title', spellcheck: false });
  const fitTitle = () => { titleEl.style.height = 'auto'; if (titleEl.scrollHeight) titleEl.style.height = `${titleEl.scrollHeight}px`; };
  const mount = h('div.doc-editor');
  const me = auth.getProfile()?.name || 'You';
  const crumb = h('b', title || 'Untitled');
  const nameTitle = () => { const t = suggestTitle(md); if (!t) return toast('Write something first.'); titleTouched = true; title = t; titleEl.value = t; crumb.textContent = t; fitTitle(); screenTitle('page', fileId, t); saver.change({ title }); };
  const nextWidth = () => { width = WIDTHS[(WIDTHS.findIndex(w => w[0] === width) + 1) % WIDTHS.length][0]; localStorage.setItem('benchroom.pageWidth', width); paintWidth(); margin?.layout(); suggest?.reset(); toast(`Page width: ${width}`, null, 'expand'); };
  const suggestTitleBtn = (
    h('button.tb-btn.pg-suggest', { type: 'button', title: 'Suggest title', 'data-ai': '', on: { pointerdown: e => e.preventDefault(), click: () => nameTitle() } }, h('span', { html: icon('sparkles', 14) }), h('span.vh', 'Suggest title')));
  const widthBtn = h('button.tb-btn.pg-width', { type: 'button', title: 'Narrow, medium or wide', on: { click: () => nextWidth() } }, h('span', { html: icon('full-width', 14) }), h('span.vh', 'Width'));
  const byline = createByline({ name: me, minutes: () => wordStats(md).minutes, text: () => `${title}. ${mount.querySelector('.ProseMirror')?.innerText || ''}` });
  byline.el.append(suggestTitleBtn); // on the line with the reading time, not a row of its own
  const sheet = h('article.doc-sheet', byline.el, titleEl, mount);
  const moreBtn = dotsButton(() => openMenu());
  // one button, one place: it says View while you write and Edit while you read
  const readBtn = h('button.sg-toggle.pg-view', { type: 'button', on: { click: () => toggleRead(!reading) } });
  const paintRead = on => { readBtn.title = on ? 'Edit: back to writing' : 'View: read it, full screen'; readBtn.innerHTML = `<span>${icon(on ? 'edit' : 'eye', 14)}</span><span>${on ? 'Edit' : 'View'}</span>`; };
  paintRead(false);
  const edited = meta.modifiedTime ? `Edited ${new Date(meta.modifiedTime).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}` : '';
  // the way back sits before the name on phones only (user): the desktop has its way home in the bar above
  const goBack = e => { if (history.length > 1) { e.preventDefault(); history.back(); } };
  const bar = h('div.pg-bar', h('nav.pg-crumbs', { 'aria-label': 'Where this page is' }, h('a.pg-home', { href: '#/', title: 'Back', 'aria-label': 'Back', html: icon('chevron-left', 16), on: { click: goBack } }), h('span', { html: icon('file', 16) }), crumb),
    status, h('span.pg-edited', edited), readBtn, moreBtn);
  const top = h('div.pg-top', bar);
  const dock = h('div.pg-dock', { hidden: true });
  const cols = h('div.doc-cols', sheet);
  const WIDTHS = [['Narrow', 560], ['Medium', 696], ['Wide', 880]];
  const savedW = localStorage.getItem('benchroom.pageWidth');
  let width = WIDTHS.some(w => w[0] === savedW) ? savedW : 'Medium';
  const paintWidth = () => screen.style.setProperty('--sheet-w', `${WIDTHS.find(w => w[0] === width)[1]}px`);
  paintWidth();
  edgeResize(dock, { edge: 'left', key: 'benchroom.dockW', min: 280, max: 520, onChange: w => screen.style.setProperty('--dock-w', `${w}px`) });
  const tools = h('div.pg-tools.bn-root.bn-container.bn-mantine', { 'data-color-scheme': 'light', 'data-mantine-color-scheme': 'light' });
  top.append(tools);
  screen.replaceChildren(top, cols, dock, h('div.focus-hint', 'Esc leaves focus mode'));
  // While the page scrolls, the writing ignores the pointer. The editor's block handle looks for the block under it on
  // every scroll and move, which froze a long page for most of a second at a time. Not while a button is held: selecting
  // text past the edge and dragging a block both scroll.
  let rolled = 0, dragging = false;
  const roll = () => {
    if (dragging || screen.matches(':active')) return;
    screen.classList.add('rolling'); clearTimeout(rolled); rolled = setTimeout(() => screen.classList.remove('rolling'), 160);
  };
  for (const type of ['wheel', 'scroll']) screen.addEventListener(type, roll, { capture: true, passive: true });
  screen.addEventListener('dragstart', () => { dragging = true; }, true);
  screen.addEventListener('dragend', () => { dragging = false; }, true);
  const titleRo = new ResizeObserver(fitTitle); titleRo.observe(sheet);

  let lib;
  try { [lib] = await libP; }
  catch (e) { fail('Editor didn’t load', e.message); return; }

  // ---------- pictures ----------
  const urls = new Map(); // Drive file id -> object URL
  const showUrl = async url => {
    const id = driveIdOf(url);
    if (!id) return url;
    if (!urls.has(id)) urls.set(id, drive.readBlob(id).then(b => URL.createObjectURL(b)));
    return urls.get(id);
  };
  const upload = async file => {
    if (file.size > MAX_IMAGE) { toast('That picture is over 15 MB.'); throw new Error('too big'); }
    const f = await drive.createBlob(file.name || 'image', file);
    return driveUrl(f.id);
  };

  // ---------- saving ----------
  let titleTouched = false, tagged = '', failed = false, gone = false;
  const set = (label, hot = false) => {
    if (status.title === label) return;
    status.title = label; status.classList.toggle('hot', hot);
    status.innerHTML = hot ? `${clip('error')} ${label}` : savedMark(label);
  };
  // A page last written by the old editor is copied aside, untouched, before the new one first writes over it.
  const original = !whole0.data.blocks && !whole0.data.pages && whole0.body.trim() ? start.text : null;
  /** The whole file: every page, in order. */
  const sheetList = () => pages.map((p, i) => (i === cur ? { md, data } : p));
  const fileText = () => {
    const list = sheetList();
    return list.length === 1 ? joinSidecar(md, data) : joinSidecar(joinPages(list.map(p => p.md)), { notes: [], pages: list.map(p => p.data) });
  };
  const saver = createSaver({
    io: drive, fileId, text: remote, title: drive.titleOf(meta.name), hash: meta.md5Checksum, storage: localStorage,
    beforeWrite: original ? () => drive.createText(`${cleanTitle(title)}.before-new-editor.bak`, original) : null,
    onState: (state, e) => {
      if (gone) return;
      if (state === 'error') { set('Not saved. Trying again…', true); if (!failed && !(e instanceof auth.AuthError)) toast(`Couldn’t save: ${e.message}. Your writing is kept on this computer.`); failed = true; return; }
      if (state === 'saved') failed = false;
      set(state === 'saved' ? 'Saved' : 'Saving…');
    },
    onCopy: name => toast(`This page also changed somewhere else. That version is kept as “${drive.titleOf(name)}”.`),
    onSaved: whole => { const tags = suggestTags(splitSidecar(whole).body); if (tags.length && tags.join() !== tagged) { tagged = tags.join(); drive.setTags(fileId, tags).catch(() => {}); } },
  });
  let editor = null;
  const changed = () => { if (editor) { data.blocks = editor.document; data.from = stamp(md); } saver.change({ text: fileText(), title }); };
  const flush = () => {
    // An untitled document names itself from what you wrote, unless you've typed a title yourself.
    if (!titleTouched && saver.pending() && (!title.trim() || title === 'Untitled')) { const s = suggestTitle(md); if (s) { title = s; titleEl.value = s; crumb.textContent = s; fitTitle(); screenTitle('page', fileId, s); saver.change({ title }); } }
    return saver.flush();
  };

  titleEl.addEventListener('input', () => {
    if (/[\r\n]/.test(titleEl.value)) titleEl.value = titleEl.value.replace(/[\r\n]+/g, ' ');
    titleTouched = true; title = titleEl.value; crumb.textContent = title || 'Untitled'; fitTitle(); screenTitle('page', fileId, cleanTitle(title)); saver.change({ title });
  });
  titleEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); editor?.focus(); } });

  let margin = null, previews = null, find = null, suggest = null, inspector = null, askLine = null, box = null, pager = null, links = null;
  const think = isPhone() ? null : createThink();
  const parseMd = s => panelsIn(lib.parse(s));
  const toMd = blocks => lib.toMarkdown(forMarkdown(blocks));
  let turning = false;
  const edited_ = () => {
    if (turning) return;
    const now = JSON.stringify(editor.document);
    if (now === seen) return; // only a difference from what was loaded counts as an edit
    seen = now; md = toMd(editor.document); changed(); margin?.layout(); find?.refresh(); previews?.update(md); byline.update();
  };
  const hinted = Number(localStorage.getItem('benchroom.hinted')) || 0;
  if (hinted < 2) localStorage.setItem('benchroom.hinted', hinted + 1);
  try {
    const kept = storedBlocks(text, data), initial = kept || (text.trim() ? parseMd(text) : undefined);
    box = lib.mount(mount, {
      initial: initial?.length ? initial : undefined, barHost: tools, icons: toolbarIcons(), pickTable, pickColor, upload, resolve: showUrl,
      placeholder: hinted >= 2 ? ' ' : isPhone() ? 'Start writing, or press / for blocks' : 'Start writing. / for blocks, "/ your question" to ask',
      onChange: () => { if (editor) edited_(); },
      slashItems: isPhone() ? [] : [
        ...[['rewrite', 'Rewrite the paragraph above'], ['shorten', 'Shorten the paragraph above'], ['continue', 'Continue writing']].map(([k, label]) => ({ title: label, aliases: ['ai', k], onItemClick: () => runSlash(k) })),
        { title: 'Ask a question', aliases: ['ai', 'ask'], onItemClick: () => startAsk() },
      ],
    });
    const ready = await box.ready;
    seen = JSON.stringify(ready.document); editor = ready;
  } catch (e) { fail('Editor didn’t start', e.message); return; }
  const sync = () => { try { edited_(); } catch { /* the editor is gone */ } };
  if (restored) changed();
  previews = mountPreviews(mount, md);                      // links set to "Card" get one under the text
  links = mountLinks(mount, editor);
  fitTitle();
  if (!text) editor.focus(); else if (!title || title === 'Untitled') titleEl.focus();

  // ---------- the model, beside and inside the page ----------
  const view = () => editor.prosemirrorView;
  // Selecting whole blocks (triple-click, Ctrl+A) stays where you are reading: the editor would otherwise scroll to the last selected line.
  view().setProps({ handleScrollToSelection: v => wholeBlocks(v.state.selection) });
  /** The id of the block that holds an editor position. */
  const blockAt = pos => {
    const $p = view().state.doc.resolve(Math.max(0, Math.min(pos, view().state.doc.content.size)));
    for (let d = $p.depth; d > 0; d--) if ($p.node(d).type.name === 'blockContainer') return $p.node(d).attrs.id;
    return null;
  };
  const lastBlock = () => editor.document[editor.document.length - 1].id;
  // A drawing from the model becomes a picture in the page: an SVG file in Drive, written in the Markdown like any other picture.
  async function placeDiagram(img, pos) {
    const blob = new Blob([img.svg], { type: 'image/svg+xml' });
    const f = await drive.createBlob('diagram.svg', blob, 'image/svg+xml');
    urls.set(f.id, Promise.resolve(URL.createObjectURL(blob)));
    editor.insertBlocks([{ type: 'image', props: { url: driveUrl(f.id), name: (img.title || 'Diagram').replace(/[\[\]\n]/g, ' ') } }], (pos != null && blockAt(pos - 1)) || lastBlock(), 'after');
  }
  // a click on the empty page under the writing puts the cursor at the end of it
  cols.addEventListener('click', e => { if (e.target !== cols && e.target !== sheet) return; const v = view(); if (e.clientY > v.dom.getBoundingClientRect().bottom) { v.focus(); document.getSelection().selectAllChildren(v.dom); document.getSelection().collapseToEnd(); } });
  let chats = null, quotedAt = 0, pageAi = null, review = null;
  if (!isPhone()) pageAi = createPageAi({ host, stage: cols, column: sheet, mount, editor, view, parseMd, toMd, replaceRange, thinking: think.on,
    busy: on => set(on ? 'AI writing…' : saver.pending() ? 'Saving…' : 'Saved', on) });
  if (!isPhone()) inspector = createInspector({ host, dock, screen, closeChat: () => closeChat(), onResize: () => { margin?.layout(); suggest?.reset(); } });
  if (isPhone()) { margin = new PhoneNotes({ stage: cols, view, data }); margin.layout(); } // phones can't reach the model: notes are read only
  else margin = new Margin({ host, stage: cols, column: sheet, view, getDoc: () => md, data, onChange: changed, placeDiagram, chatOpen: () => !dock.hidden, inspector, thinking: think.on, onImprove: (task, range) => pageAi.rewrite(task, range) });
  find = createFind({ host: screen, view });
  if (!isPhone()) { suggest = createSuggest({ host, stage: cols, view, title: () => title }); bar.insertBefore(suggest.button, moreBtn); bar.insertBefore(think.button, moreBtn); bar.insertBefore(inspector.button, moreBtn); askLine = createAskLine({ stage: cols, view, onAsk: askFromPage }); }
  const selected = () => { try { const v = view(), { from, to } = v.state.selection; return from === to ? '' : quoteOf(flatten(v.state.doc), from, to).trim(); } catch { return ''; } };
  const closeChat = () => { review?.close(); };
  if (!isPhone()) {
    review = createReview({ host, dock, screen, view, thinking: think.on, beforeOpen: () => { inspector?.close(); }, onLayout: () => { margin?.layout(); suggest?.reset(); } });
    tools.prepend(review.button, widthBtn);
  }
  if (!isPhone()) {
    chats = appChat();
    screen.chatCtx = { kind: 'page', getDoc: () => md, thinking: think.on, onInsert: t => insertBelow(t), onReplace: (t, excerpt) => replaceQuote(t, excerpt), onQuote: () => { quotedAt = view().state.selection.from; } };
  }
  inspector?.restore(); // left open last time (it shares the side with the chats, so only after they exist)

  // ---------- pages ----------
  const busy = () => (aiBusy || pageAi?.busy || [...(margin?.temp?.values() || []), ...data.notes].some(n => n.busy)) && (toast('The model is still writing on this page. Wait, or stop it first.'), true);
  const keep = () => { sync(); pages[cur] = { md, data: { ...data } }; };
  /** Put page `i` in the editor. Undo starts over, so it can never bring one page's writing into another. */
  function showPage(i) {
    turning = true;
    closePreview(); find?.close(); review?.close(); pageAi?.close(); suggest?.reset();
    cur = i;
    localStorage.setItem(where, i);
    md = pages[i].md;
    for (const k of Object.keys(data)) delete data[k];
    Object.assign(data, pages[i].data);
    const next = storedBlocks(md, data) || (md.trim() ? parseMd(md) : []);
    editor.replaceBlocks(editor.document, next.length ? next : [{ type: 'paragraph' }]);
    const v = view();
    v.updateState(v.state.constructor.create({ doc: v.state.doc, plugins: v.state.plugins }));
    seen = JSON.stringify(editor.document);
    turning = false;
    margin?.temp?.clear(); margin?.render?.(); margin?.layout(); previews?.update(md); byline.update();
    pager.paint(); screen.scrollTop = 0;
  }
  const savePages = () => saver.change({ text: fileText(), title });
  const turnTo = i => { if (busy()) return; keep(); showPage(i); };
  const addPage = () => {
    if (pages.length >= MAX_SHEETS || busy()) return;
    keep(); pages.push({ md: '', data: emptyData() }); showPage(pages.length - 1); savePages(); editor.focus();
  };
  const removePage = i => {
    if (pages.length < 2 || busy()) return;
    keep();
    const [gone] = pages.splice(i, 1);
    showPage(Math.min(i, pages.length - 1)); savePages();
    toast('Page deleted', { label: 'Undo', run: () => {
      if (pages.length >= MAX_SHEETS) return toast('There are already four pages.');
      keep(); pages.splice(i, 0, gone); showPage(i); savePages();
    } });
  };
  pager = pageSheets({ kind: 'page', name: i => (i === cur ? data : pages[i].data).name || '', rename: (i, name) => { const d = i === cur ? data : pages[i].data; if (name) d.name = name; else delete d.name; savePages(); }, count: () => pages.length, current: () => cur, pick: turnTo, add: addPage, remove: removePage, surface: () => sheet.children });
  screen.append(pager.el);
  function openChat() {
    const chat = chats.open(), words = selected();
    if (words) { quotedAt = view().state.selection.from; chat.setExcerpt(words); }
    chat.focus(); play('open');
  }
  /** A "/" line: the conversation happens on the right, the cursor stays in the writing. */
  function askFromPage({ question, near }) {
    const chat = chats.open();
    if (chat.ctl) { toast('This chat is still answering. Wait, or start a new one with +.'); return false; }
    sync();
    queueMicrotask(() => { sync(); chat.ask(question, { near }); }); // after the line has left the page
    play('open');
  }
  /** "Ask a question" in the blocks menu: leaves "/ " to type after. */
  function startAsk() {
    const { block } = editor.getTextCursorPosition();
    if (Array.isArray(block.content) && block.content.length) return toast('Start on a new line, then type / and your question.');
    const v = view(); v.dispatch(v.state.tr.insertText('/ ')); editor.focus();
  }
  // Replies are Markdown: parsed, so lists, bold and headings arrive as real blocks, not as typed symbols.
  function insertBelow(s) {
    editor.insertBlocks(parseMd(s), editor.getTextCursorPosition().block.id, 'after'); editor.focus();
  }
  function replaceRange(s, from, to) {
    const blocks = parseMd(s), { doc } = view().state, size = doc.content.size;
    const f = Math.min(from, size), e = Math.min(to, size), $f = doc.resolve(f), $e = doc.resolve(e);
    const whole = $f.parent === $e.parent && $f.parentOffset === 0 && $e.parentOffset === $e.parent.content.size;
    const inline = blocks.length === 1 && blocks[0].type === 'paragraph';
    if (!inline && whole) editor.replaceBlocks([blockAt(f)], blocks); // several blocks replace the whole paragraph
    else {
      editor._tiptapEditor.commands.setTextSelection({ from: f, to: e });
      if (inline) editor.insertInlineContent(blocks[0].content);
      else { const id = blockAt(f); view().dispatch(view().state.tr.deleteSelection()); editor.insertBlocks(blocks, id, 'after'); }
    }
    editor.focus();
  }
  /** Put `s` where the quoted words are now, or say why not. */
  function replaceQuote(s, quote) {
    const at = findQuote(flatten(view().state.doc), quote, quotedAt);
    if (!at) return toast('Those words have changed, so nothing was replaced. You can copy the reply instead.');
    replaceRange(s, at.from, at.to);
  }

  // ---------- AI edits from the "/" menu: shown first, put in only when accepted ----------
  let aiBusy = false, preview = null;
  const closePreview = () => { preview?.remove(); preview = null; };
  const wordsOf = block => (Array.isArray(block?.content) ? block.content.map(c => c.text ?? c.content?.map(x => x.text).join('') ?? '').join('') : '');
  function showPreview(kind, id, quote, out) {
    closePreview();
    const accept = () => {
      const block = editor.getBlock(id);
      if (wordsOf(block) !== quote) return toast('The text changed while the model was writing, so nothing was replaced. You can copy the suggestion.');
      const blocks = parseMd(out);
      if (kind === 'continue') editor.insertBlocks(blocks, id, 'after');
      else if (blocks.length === 1 && blocks[0].type === 'paragraph') editor.updateBlock(id, { content: blocks[0].content });
      else editor.replaceBlocks([id], blocks);
      closePreview();
    };
    preview = h('div.pg-preview', { role: 'dialog', 'aria-label': 'Suggested change' },
      h('div.pg-preview-h', kind === 'continue' ? 'Suggested next lines' : kind === 'shorten' ? 'Suggested shorter text' : 'Suggested rewrite'),
      h('div.pg-preview-t'),
      h('div.pg-preview-a',
        h('button.btn.sm.primary', { type: 'button', on: { click: accept } }, 'Accept'),
        h('button.btn.sm', { type: 'button', on: { click: closePreview } }, 'Discard'),
        h('button.btn.sm', { type: 'button', on: { click: () => navigator.clipboard.writeText(out).then(() => toast('Copied')) } }, 'Copy')));
    cols.append(preview);
    typer(preview.querySelector('.pg-preview-t'), markdown).finish(out);
    const col = sheet.getBoundingClientRect(), base = cols.getBoundingClientRect(), at = mount.querySelector(`[data-id="${CSS.escape(id)}"]`);
    preview.style.left = `${col.left - base.left}px`; preview.style.width = `${col.width}px`; preview.style.top = `${at ? at.getBoundingClientRect().bottom - base.top + 8 : 80}px`;
    preview.scrollIntoView({ block: 'nearest' });
  }
  async function runSlash(kind) {
    if (aiBusy) return toast('The model is still working on the last one.');
    let target = editor.getTextCursorPosition().block; // on an empty line: the nearest paragraph above with words in it
    while (target && !wordsOf(target).trim()) target = editor.getPrevBlock(target);
    const quote = wordsOf(target);
    if (!quote.trim()) return toast('Write something first, then use the command.');
    aiBusy = true; set('AI writing…', true);
    try {
      const out = await oneShot(host, INSTRUCTIONS[kind], quote.slice(-2500), { thinking: think?.on() });
      if (!out) throw new Error('The model sent back nothing.');
      if (gone) return;
      showPreview(kind, target.id, quote, out);
      play('receive');
    } catch (e) { toast(`The model couldn’t do that: ${e.message}`); }
    finally { aiBusy = false; set(saver.pending() ? 'Saving…' : 'Saved'); }
  }

  // ---------- the page menu ----------
  async function addLink() {
    const { from, to } = view().state.selection;
    if (from === to) return toast('Select the words to link first.');
    const href = await promptDialog({ title: 'Link address', value: 'https://', confirm: 'Add link' });
    if (href && /^(https?:|mailto:)/i.test(href)) editor.createLink(href);
  }
  function openMenu() {
    const { words, minutes } = wordStats(md);
    openFileMenu(moreBtn, [
      { head: words ? `${words.toLocaleString()} words · ${minutes} min` : '0 words' },
      isPhone() ? null : { label: 'Chat about this page', icon: 'sparkles', run: openChat },
      { label: 'Find (Ctrl+F)', icon: 'search', run: () => find.open() },
      { label: 'Outline', icon: 'list', run: () => showOutline(moreBtn, view()) },
      isPhone() ? null : { label: 'Link the selected words', icon: 'link', run: addLink },
      { label: document.body.classList.contains('doc-focus') ? 'Leave focus mode' : 'Focus mode', icon: 'expand', run: () => toggleFocus() },
      ...(isPhone() ? [] : ['-', { head: 'Page width' },
      ...WIDTHS.map(([name]) => ({ label: name + (name === width ? '  ✓' : ''), run: () => { width = name; localStorage.setItem('benchroom.pageWidth', name); paintWidth(); margin?.layout(); suggest?.reset(); } }))]),
      ...fileItems({
        host, kind: 'page', fileId, meta, title: () => cleanTitle(title), print: true, deleted: () => saver.discard(),
        duplicate: () => { sync(); return drive.createText(fileName(`${cleanTitle(title)} copy`, 'page'), fileText()); },
        download: { label: 'Download as Markdown', run: () => { sync(); download(fileName(title, 'page'), joinPages(sheetList().map(p => p.md))); } },
      }),
    ]);
  }

  // ---------- focus mode: only the page ----------
  const toggleFocus = on => {
    const next = on ?? !document.body.classList.contains('doc-focus');
    document.body.classList.toggle('doc-focus', next);
    if (next && !reading) editor.focus();
    margin?.layout();
  };
  // ---------- reading: the page alone, full screen, nothing to type into (user, 2026-12-28) ----------
  let reading = false;
  const toggleRead = on => {
    if (reading === on) return;
    reading = on;
    paintRead(on);
    if (on) { find?.close(); review?.close(); pageAi?.close(); closePreview(); document.activeElement?.blur(); }
    // full screen is only ever asked for, never left: going back to editing keeps it
    if (on && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    editor.isEditable = !on;
    titleEl.readOnly = on;
    document.body.classList.toggle('doc-read', on);
    toggleFocus(on);
  };
  const onScreen = () => screen.getClientRects().length > 0; // false while this tab is in the background
  const onKey = e => {
    if (!onScreen()) return;
    if (e.key === 'Escape' && preview) return closePreview();
    if (e.key === 'Escape' && reading) toggleRead(false);
    else if (e.key === 'Escape' && document.body.classList.contains('doc-focus')) toggleFocus(false);
    if (e.key.toLowerCase() === 'f' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) { e.preventDefault(); find.open(); }
  };
  /** Changed in another tab or on another computer while we weren't looking, with nothing of ours waiting: open it afresh. */
  const refresh = async () => {
    try {
      sync();
      if (saver.pending()) return;
      const now = await drive.getFile(fileId);
      if (gone || !onScreen() || (!await saver.changedElsewhere() && drive.titleOf(now.name) === cleanTitle(title))) return;
      sync();
      if (saver.pending()) return;
      await host.reloadView?.(); // drawn behind, then swapped: nothing flashes
    } catch { /* offline: keep what is on screen */ }
  };
  const onVisibility = () => { if (document.visibilityState === 'hidden') { sync(); flush(); } else if (onScreen()) refresh(); };
  const onPageHide = () => { sync(); flush(); };
  const onLeave = e => { sync(); if (saver.pending()) { flush(); e.preventDefault(); e.returnValue = ''; } };
  const onOnline = () => flush();
  addEventListener('keydown', onKey);

  document.addEventListener('visibilitychange', onVisibility);
  addEventListener('pagehide', onPageHide);
  addEventListener('beforeunload', onLeave);
  addEventListener('online', onOnline);

  const cleanup = () => {
    sync();
    const saved = Promise.resolve(flush()).catch(() => {});
    gone = true;
    previews?.destroy(); links?.destroy(); pager?.destroy(); byline.stop(); find?.destroy(); suggest?.destroy(); inspector?.destroy(); margin?.destroy(); askLine?.destroy(); pageAi?.destroy(); review?.destroy(); titleRo.disconnect(); closePreview();
    removeEventListener('keydown', onKey); document.body.classList.remove('doc-focus', 'doc-read');
    document.removeEventListener('visibilitychange', onVisibility); removeEventListener('pagehide', onPageHide);
    removeEventListener('beforeunload', onLeave); removeEventListener('online', onOnline);
    box.destroy();
    for (const u of urls.values()) u.then(x => URL.revokeObjectURL(x)).catch(() => {});
    return saved;
  };
  cleanup.onHide = () => { sync(); flush(); toggleRead(false); toggleFocus(false); byline.stop(); find?.close(); suggest?.pause(); margin?.pause(); }; // moving to another tab: save, and leave focus mode
  cleanup.onShow = () => { suggest?.reset(); margin?.layout(); fitTitle(); refresh(); };
  cleanup.onPoll = () => refresh();
  return cleanup;
}
