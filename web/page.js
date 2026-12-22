// Document screen (#/page/<driveFileId>): writing on Milkdown (Crepe), saved as a Markdown file in Drive (page-store.js),
// with the model's notes in the margins (margin.js). Styles are all in page.css.
// The title is the file name. Pictures are separate Drive files, written in the Markdown as ![alt](drive:<id>).
// Older block-JSON pages ("Essay.page") are converted to Markdown the first time they are opened; the original is
// kept as "Essay.page.bak". Milkdown is a vendored bundle (web/vendor/milkdown, made by scripts/vendor-milkdown.js)
// and is only downloaded when a document is opened.
import * as drive from './drive.js';
import { suggestTitle, suggestTags } from './autotag.js';
import * as auth from './auth.js';
import { h, toast, icon, edgeResize, markdown } from './ui.js';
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
import { createChatDock } from './chat-dock.js';
import { createThink } from './think.js';
import { createToolbar } from './page-toolbar.js';
import { createByline, avatar } from './page-head.js';
import { drawCallouts } from './callout.js';
import { createAskLine } from './ask-line.js';
import { createFind, showOutline, download } from './page-tools.js';
import { normalizePage } from './page-model.js';
import { simplifyToolbar } from './editor.js';
import { mountPreviews } from './linkpreview.js';
import { Margin } from './margin.js';
import { PhoneNotes } from './notes-phone.js';
import { splitSidecar, joinSidecar, flatten, findQuote, quoteOf } from './margin-model.js';

const MAX_IMAGE = 15 * 1024 * 1024;

let cssReady = null;
const loadCss = () => cssReady ||= new Promise(res => {
  const l = h('link', { rel: 'stylesheet', href: '/vendor/milkdown/milkdown.css' });
  l.onload = l.onerror = () => res(); document.head.append(l);
});

/** Turn a legacy .page into a Markdown file. Resolves with the new file ({ id, name, ... }). */
async function migrate(meta) {
  const title = cleanTitle(meta.name.replace(/\.page$/, ''));
  const created = await drive.createText(fileName(title, 'page'), pageToMarkdown(normalizePage(await drive.readFile(meta.id))));
  await drive.renameFile(meta.id, `${title}.page.bak`);
  return created;
}

export async function renderPage(root, host, fileId) {
  const screen = h('div.screen.doc.writing', h('div.doc-note', 'Opening…'));
  root.append(screen);
  // The editor library and the file's text load at the same time as the file's details, not one after another.
  const libP = Promise.all([import('./vendor/milkdown/milkdown.js'), loadCss()]); libP.catch(() => {});
  const textP = drive.readText(fileId).catch(e => e); // (a failed read shows up below, with the details)
  const fail = (title, msg) => screen.replaceChildren(h('div.doc-note', h('h2', title), h('p', msg), h('a', { href: '#/' }, 'Back to home')));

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

  const { body: text, data } = splitSidecar(start.text); // the model's margin notes ride at the end of the file; the editor never sees them
  let title = start.title, md = text, seen = null;
  document.title = `${title || 'Untitled'} — Open Benchroom`;

  const status = h('span.pg-status', { role: 'status' }, 'Saved');
  const titleEl = h('textarea.doc-title', { rows: 1, value: title, placeholder: 'Untitled', 'aria-label': 'Title', spellcheck: false });
  const fitTitle = () => { titleEl.style.height = 'auto'; if (titleEl.scrollHeight) titleEl.style.height = `${titleEl.scrollHeight}px`; };
  const mount = h('div.doc-editor');
  const me = auth.getProfile()?.name || 'You';
  const crumb = h('b', title || 'Untitled');
  const nameTitle = () => { const t = suggestTitle(md); if (!t) return toast('Write something first.'); titleTouched = true; title = t; titleEl.value = t; crumb.textContent = t; fitTitle(); document.title = `${t} — Open Benchroom`; saver.change({ title }); };
  const nextWidth = () => { width = WIDTHS[(WIDTHS.findIndex(w => w[0] === width) + 1) % WIDTHS.length][0]; localStorage.setItem('benchroom.pageWidth', width); paintWidth(); margin?.layout(); suggest?.reset(); toast(`Page width: ${width}`); };
  const pageActs = h('div.pg-acts',
    h('button.tb-btn', { type: 'button', on: { click: () => nameTitle() } }, h('span', { html: icon('sparkles', 14) }), 'Suggest title'),
    h('button.tb-btn', { type: 'button', title: 'Narrow, medium or wide', on: { click: () => nextWidth() } }, h('span', { html: icon('expand', 14) }), 'Width'));
  const byline = createByline({ name: me, minutes: () => wordStats(md).minutes, text: () => `${title}. ${mount.querySelector('.ProseMirror')?.innerText || ''}` });
  const sheet = h('article.doc-sheet', pageActs, titleEl, byline.el, mount);
  const moreBtn = dotsButton(() => openMenu());
  const edited = meta.modifiedTime ? `Edited ${new Date(meta.modifiedTime).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}` : '';
  const bar = h('div.pg-bar', h('nav.pg-crumbs', { 'aria-label': 'Where this page is' }, h('a', { href: '#/' }, 'Home'), h('span', '/'), h('span', { html: icon('file', 16) }), crumb),
    status, h('span.pg-edited', edited), moreBtn, avatar(me));
  const top = h('div.pg-top', bar);
  const dock = h('div.pg-dock', { hidden: true });
  const cols = h('div.doc-cols', sheet);
  const WIDTHS = [['Narrow', 560], ['Medium', 696], ['Wide', 880]];
  const savedW = localStorage.getItem('benchroom.pageWidth');
  let width = WIDTHS.some(w => w[0] === savedW) ? savedW : 'Medium';
  const paintWidth = () => screen.style.setProperty('--sheet-w', `${WIDTHS.find(w => w[0] === width)[1]}px`);
  paintWidth();
  edgeResize(dock, { edge: 'left', key: 'benchroom.dockW', min: 280, max: 520, onChange: w => screen.style.setProperty('--dock-w', `${w}px`) });
  screen.replaceChildren(top, cols, dock, h('div.focus-hint', 'Esc leaves focus mode'));
  const titleRo = new ResizeObserver(fitTitle); titleRo.observe(sheet);

  let Crepe, editorViewCtx, parserCtx;
  try { [{ Crepe, editorViewCtx, parserCtx }] = await libP; }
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
  const set = (label, hot = false) => { status.textContent = label; status.classList.toggle('hot', hot); };
  const saver = createSaver({
    io: drive, fileId, text: remote, title: drive.titleOf(meta.name), hash: meta.md5Checksum, storage: localStorage,
    onState: (state, e) => {
      if (gone) return;
      if (state === 'error') { set('Not saved. Trying again…', true); if (!failed && !(e instanceof auth.AuthError)) toast(`Couldn’t save: ${e.message}. Your writing is kept on this computer.`); failed = true; return; }
      if (state === 'saved') failed = false;
      set(state === 'saved' ? 'Saved' : 'Saving…');
    },
    onCopy: name => toast(`This page also changed somewhere else. That version is kept as “${drive.titleOf(name)}”.`),
    onSaved: whole => { const tags = suggestTags(splitSidecar(whole).body); if (tags.length && tags.join() !== tagged) { tagged = tags.join(); drive.setTags(fileId, tags).catch(() => {}); } },
  });
  const changed = () => saver.change({ text: joinSidecar(md, data), title });
  const flush = () => {
    // An untitled document names itself from what you wrote, unless you've typed a title yourself.
    if (!titleTouched && saver.pending() && (!title.trim() || title === 'Untitled')) { const s = suggestTitle(md); if (s) { title = s; titleEl.value = s; crumb.textContent = s; fitTitle(); document.title = `${s} — Open Benchroom`; saver.change({ title }); } }
    return saver.flush();
  };

  titleEl.addEventListener('input', () => {
    if (/[\r\n]/.test(titleEl.value)) titleEl.value = titleEl.value.replace(/[\r\n]+/g, ' ');
    titleTouched = true; title = titleEl.value; crumb.textContent = title || 'Untitled'; fitTitle(); document.title = `${cleanTitle(title)} — Open Benchroom`; saver.change({ title });
  });
  titleEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); mount.querySelector('.ProseMirror')?.focus(); } });

  const F = Crepe.Feature || {};
  let toolbar = null, margin = null, previews = null, find = null, suggest = null, inspector = null, askLine = null;
  const think = isPhone() ? null : createThink();
  const crepe = new Crepe({
    root: mount,
    defaultValue: text,
    features: Object.fromEntries([F.Latex, F.TopBar, F.AI, isPhone() ? null : F.Toolbar].filter(Boolean).map(f => [f, false])), // on a computer, selecting words opens our own menu
    featureConfigs: {
      ...(F.Placeholder ? { [F.Placeholder]: { text: isPhone() ? 'Start writing, or press / for blocks' : 'Start writing. / for blocks, "/ your question" to ask', mode: 'doc' } } : {}),
      ...(F.Toolbar && isPhone() ? { [F.Toolbar]: { buildToolbar: simplifyToolbar } } : {}),
      ...(F.BlockEdit ? { [F.BlockEdit]: { buildMenu: b => { if (isPhone()) return; try { const g = b.addGroup('ai', 'AI'); for (const [k, label] of [['rewrite', 'Rewrite the paragraph above'], ['shorten', 'Shorten the paragraph above'], ['continue', 'Continue writing']]) g.addItem(k, { label, icon: icon('sparkles', 20), onRun: () => runSlash(k) }); g.addItem('ask', { label: 'Ask a question', icon: icon('sparkles', 20), onRun: startAsk }); } catch { /* an older Crepe */ } } } } : {}),
      ...(F.ImageBlock ? { [F.ImageBlock]: { onUpload: upload, proxyDomURL: showUrl, inlineOnUpload: upload, blockOnUpload: upload } } : {}),
    },
  });
  crepe.on(l => l.markdownUpdated((_ctx, markdown) => { if (markdown !== seen) { seen = md = markdown; changed(); margin?.layout(); find?.refresh(); previews?.update(md); byline.update(); toolbar?.update(); } }));
  try { await crepe.create(); } catch (e) { fail('Editor didn’t start', e.message); return; }
  seen = crepe.getMarkdown(); // how the editor writes this text; only a difference from it counts as an edit
  // the editor reports edits a moment late: this picks up the last keystrokes before leaving
  const sync = () => { try { const now = crepe.getMarkdown(); if (now !== seen) { seen = md = now; changed(); } } catch { /* the editor is gone */ } };
  if (restored) changed();
  previews = mountPreviews(mount, md);                      // every link in the page gets a live card under the text
  fitTitle();
  if (!text) mount.querySelector('.ProseMirror')?.focus(); else if (!title || title === 'Untitled') titleEl.focus();

  // ---------- the model, beside and inside the page ----------
  const view = () => crepe.editor.action(ctx => ctx.get(editorViewCtx));
  // A drawing from the model becomes a picture in the page: an SVG file in Drive, written in the Markdown like any other picture.
  async function placeDiagram(img, pos) {
    const blob = new Blob([img.svg], { type: 'image/svg+xml' });
    const f = await drive.createBlob('diagram.svg', blob, 'image/svg+xml');
    urls.set(f.id, Promise.resolve(URL.createObjectURL(blob)));
    const v = view(), size = v.state.doc.content.size, alt = (img.title || 'Diagram').replace(/[\[\]\n]/g, ' ');
    v.dispatch(v.state.tr.insert(Math.min(pos ?? size, size), parseMd(`![${alt}](${driveUrl(f.id)})`).content));
  }
  drawCallouts(view());
  toolbar = createToolbar({ view, parse: s => parseMd(s), addImage: upload, addLink: () => addLink() });
  top.append(toolbar.el);
  // a click on the empty page under the writing puts the cursor at the end of it
  cols.addEventListener('click', e => { if (e.target !== cols && e.target !== sheet) return; const v = view(); if (e.clientY > v.dom.getBoundingClientRect().bottom) { v.focus(); document.getSelection().selectAllChildren(v.dom); document.getSelection().collapseToEnd(); } });
  let chats = null, quotedAt = 0;
  if (!isPhone()) inspector = createInspector({ host, dock, screen, closeChat: () => closeChat(), onResize: () => { margin?.layout(); suggest?.reset(); } });
  if (isPhone()) { margin = new PhoneNotes({ stage: cols, view, data }); margin.layout(); } // phones can't reach the model: notes are read only
  else margin = new Margin({ host, stage: cols, column: sheet, view, getDoc: () => md, data, onChange: changed, placeDiagram, chatOpen: () => !dock.hidden, inspector, thinking: think.on });
  find = createFind({ host: screen, view });
  if (!isPhone()) { suggest = createSuggest({ host, stage: cols, view, title: () => title }); bar.insertBefore(suggest.button, moreBtn); bar.insertBefore(think.button, moreBtn); bar.insertBefore(inspector.button, moreBtn); askLine = createAskLine({ stage: cols, view, onAsk: askFromPage }); }
  const selected = () => { try { const v = view(), { from, to } = v.state.selection; return from === to ? '' : quoteOf(flatten(v.state.doc), from, to).trim(); } catch { return ''; } };
  const closeChat = () => chats?.minimise();
  chats = createChatDock({ host, dock, screen, pageId: fileId, beforeOpen: () => inspector?.close(), onLayout: () => { margin?.layout(); suggest?.reset(); },
    panel: { tab: 'Chat', hint: 'Ask a question about this page. Select words first to quote them.', getDoc: () => md, thinking: think.on, onInsert: t => insertBelow(t), onReplace: (t, excerpt) => replaceQuote(t, excerpt) } });
  if (!isPhone()) bar.insertBefore(chats.button, moreBtn);
  inspector?.restore(); // left open last time (it shares the side with the chats, so only after they exist)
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
    const v = view(), { $from } = v.state.selection, m = $from.parent.textBetween(0, $from.parentOffset, '\n').match(/\/\S*$/);
    const tr = v.state.tr;
    if (m) tr.delete($from.pos - m[0].length, $from.pos);
    const at = tr.selection.$from;
    if (at.parent.content.size) return toast('Start on a new line, then type / and your question.');
    v.dispatch(tr.insertText('/ ')); v.focus();
  }
  const parseMd = s => crepe.editor.action(ctx => ctx.get(parserCtx)(String(s)));
  // Replies are Markdown: parse them so lists, bold and headings arrive as real blocks, not as typed symbols.
  function insertBelow(s) {
    const v = view(), { state } = v, $to = state.selection.$to, pos = $to.depth ? $to.after($to.depth) : state.doc.content.size;
    v.dispatch(state.tr.insert(Math.min(pos, state.doc.content.size), parseMd(s).content)); v.focus();
  }
  function replaceRange(s, from, to) {
    const v = view(), doc = parseMd(s), tr = v.state.tr, size = v.state.doc.content.size;
    const f = Math.min(from, size), e = Math.min(to, size), $f = v.state.doc.resolve(f), $e = v.state.doc.resolve(e);
    const whole = $f.depth && $f.parent === $e.parent && $f.parentOffset === 0 && $e.parentOffset === $e.parent.content.size;
    if (doc.childCount === 1 && doc.firstChild.type.name === 'paragraph') tr.replaceWith(f, e, doc.firstChild.content);
    else if (whole) tr.replaceWith($f.before(), $f.after(), doc.content); // several blocks replace the whole paragraph, not just its text
    else tr.replaceWith(f, e, doc.content);
    v.dispatch(tr); v.focus();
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
  function showPreview(kind, quote, hint, out) {
    closePreview();
    const accept = () => {
      const v = view(), at = findQuote(flatten(v.state.doc), quote, hint);
      if (!at) return toast('The text changed while the model was writing, so nothing was replaced. You can copy the suggestion.');
      if (kind !== 'continue') replaceRange(out, at.from, at.to);
      else {
        const $e = v.state.doc.resolve(at.to), after = $e.after(1), next = v.state.doc.nodeAt(after), content = parseMd(out).content;
        if (next?.type.name === 'paragraph' && !next.content.size) v.dispatch(v.state.tr.replaceWith(after, after + next.nodeSize, content));
        else v.dispatch(v.state.tr.insert(after, content));
      }
      closePreview();
    };
    preview = h('div.pg-preview', { role: 'dialog', 'aria-label': 'Suggested change' },
      h('div.pg-preview-h', kind === 'continue' ? 'Suggested next lines' : kind === 'shorten' ? 'Suggested shorter text' : 'Suggested rewrite'),
      h('div.pg-preview-t', { html: markdown(out) }),
      h('div.pg-preview-a',
        h('button.btn.sm.primary', { type: 'button', on: { click: accept } }, 'Accept'),
        h('button.btn.sm', { type: 'button', on: { click: closePreview } }, 'Discard'),
        h('button.btn.sm', { type: 'button', on: { click: () => navigator.clipboard.writeText(out).then(() => toast('Copied')) } }, 'Copy')));
    cols.append(preview);
    const at = findQuote(flatten(view().state.doc), quote, hint), col = sheet.getBoundingClientRect(), base = cols.getBoundingClientRect();
    const y = at ? view().coordsAtPos(at.to, -1).bottom - base.top + 8 : 80;
    preview.style.left = `${col.left - base.left}px`; preview.style.width = `${col.width}px`; preview.style.top = `${y}px`;
    preview.scrollIntoView({ block: 'nearest' });
  }
  async function runSlash(kind) {
    if (aiBusy) return toast('The model is still working on the last one.');
    const v = view();
    { // the "/word" that opened the menu is still in the text: take it out first
      const { $from } = v.state.selection, m = $from.parent.textBetween(0, $from.parentOffset, '\n').match(/\/\S*$/);
      if (m) v.dispatch(v.state.tr.delete($from.pos - m[0].length, $from.pos));
    }
    const { $from, from, to, empty } = v.state.selection;
    const blockEmpty = empty && $from.parent.content.size === 0;
    let first = empty ? $from.start() : from, end = empty ? $from.end() : to;
    if (blockEmpty) { // typed on a new line: work on the paragraph above it
      const prev = v.state.doc.resolve($from.before()).nodeBefore;
      if (!prev?.isTextblock) return toast('Put the cursor on a new line right under the paragraph.');
      const gone = $from.before(); end = gone - 1; first = gone - prev.nodeSize + 1;
      if (kind !== 'continue') v.dispatch(v.state.tr.delete(gone, $from.after())); // and drop the empty line
    }
    if (kind === 'continue') first = Math.max(0, end - 2500);
    const quote = quoteOf(flatten(v.state.doc), first, end);
    if (!quote.trim()) return toast('Write something first, then use the command.');
    aiBusy = true; set('AI writing…', true);
    try {
      const out = await oneShot(host, INSTRUCTIONS[kind], quote, { thinking: think?.on() });
      if (!out) throw new Error('The model sent back nothing.');
      if (gone) return;
      showPreview(kind, quote, first, out);
      play('receive');
    } catch (e) { toast(`The model couldn’t do that: ${e.message}`); }
    finally { aiBusy = false; set(saver.pending() ? 'Saving…' : 'Saved'); }
  }

  // ---------- the page menu ----------
  async function addLink() {
    const v = view(), { from, to } = v.state.selection, type = v.state.schema.marks.link;
    if (from === to || !type) return toast('Select the words to link first.');
    const href = await promptDialog({ title: 'Link address', value: 'https://', confirm: 'Add link' });
    if (href && /^(https?:|mailto:)/i.test(href)) view().dispatch(view().state.tr.addMark(from, to, type.create({ href })));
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
      '-', { head: 'Page width' },
      ...WIDTHS.map(([name]) => ({ label: name + (name === width ? '  ✓' : ''), run: () => { width = name; localStorage.setItem('benchroom.pageWidth', name); paintWidth(); margin?.layout(); suggest?.reset(); } })),
      ...fileItems({
        host, kind: 'page', fileId, meta, title: () => cleanTitle(title), print: true, deleted: () => saver.discard(),
        duplicate: () => { sync(); return drive.createText(fileName(`${cleanTitle(title)} copy`, 'page'), joinSidecar(md, data)); },
        download: { label: 'Download as Markdown', run: () => { sync(); download(fileName(title, 'page'), md); } },
      }),
    ]);
  }

  // ---------- focus mode: only the page ----------
  const toggleFocus = on => {
    const next = on ?? !document.body.classList.contains('doc-focus');
    document.body.classList.toggle('doc-focus', next);
    if (next) mount.querySelector('.ProseMirror')?.focus();
    margin?.layout();
  };
  const onScreen = () => screen.getClientRects().length > 0; // false while this tab is in the background
  const onKey = e => {
    if (!onScreen()) return;
    if (e.key === 'Escape' && preview) return closePreview();
    if (e.key === 'Escape' && document.body.classList.contains('doc-focus')) toggleFocus(false);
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
      host.dropView('page', fileId); dispatchEvent(new HashChangeEvent('hashchange'));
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
    sync(); flush();
    gone = true;
    previews?.destroy(); byline.stop(); toolbar?.destroy(); find?.destroy(); suggest?.destroy(); inspector?.destroy(); margin?.destroy(); askLine?.destroy(); chats?.destroy(); titleRo.disconnect(); closePreview();
    removeEventListener('keydown', onKey); document.body.classList.remove('doc-focus');
    document.removeEventListener('visibilitychange', onVisibility); removeEventListener('pagehide', onPageHide);
    removeEventListener('beforeunload', onLeave); removeEventListener('online', onOnline);
    crepe.destroy();
    for (const u of urls.values()) u.then(x => URL.revokeObjectURL(x)).catch(() => {});
  };
  cleanup.onHide = () => { sync(); flush(); toggleFocus(false); byline.stop(); find?.close(); suggest?.pause(); margin?.pause(); }; // moving to another tab: save, and leave focus mode
  cleanup.onShow = () => { suggest?.reset(); margin?.layout(); fitTitle(); refresh(); };
  return cleanup;
}
