// Document screen (#/page/<driveFileId>): Medium-style writing on Milkdown (Crepe), saved as a Markdown file in Drive.
// The title is the file name. Pictures are separate Drive files, written in the Markdown as ![alt](drive:<id>).
// Older block-JSON pages ("Essay.page") are converted to Markdown the first time they are opened; the original is
// kept as "Essay.page.bak". Milkdown is a vendored bundle (web/vendor/milkdown, made by scripts/vendor-milkdown.js)
// and is only downloaded when a document is opened.
import * as drive from './drive.js';
import { art } from './pixelart.js';
import { suggestTitle, suggestTags } from './autotag.js';
import * as auth from './auth.js';
import { h, toast, icon, edgeResize } from './ui.js';
import { ChatPanel } from './doc-chat.js';
import { isPhone } from './device.js';
import { oneShot, INSTRUCTIONS } from './aichat.js';
import { play } from './sound.js';
import { cleanTitle, fileName } from './files.js';
import { pageToMarkdown, driveUrl, driveIdOf, wordStats } from './doc-model.js';
import { normalizePage } from './page-model.js';
import { simplifyToolbar } from './editor.js';
import { mountPreviews } from './linkpreview.js';
import { Margin } from './margin.js';
import { splitSidecar, joinSidecar } from './margin-model.js';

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

  let meta, text, data;
  try {
    meta = await drive.getFile(fileId);
    if (!drive.isMarkdown(meta.name)) {
      const f = await migrate(meta);
      toast('Converted to Markdown. The old copy is kept as .page.bak');
      location.replace(`#/page/${encodeURIComponent(f.id)}`);
      return;
    }
    text = await textP;
    if (text instanceof Error) throw text;
    ({ body: text, data } = splitSidecar(text)); // the model's margin notes ride at the end of the file; the editor never sees them
  } catch (e) {
    if (e instanceof auth.AuthError) return;
    fail('Page not found', e.status === 404 ? 'This page doesn’t exist any more.' : `Couldn’t open this page: ${e.message}`);
    return;
  }

  let title = drive.titleOf(meta.name), fileTitle = title;
  document.title = `${title} — Open Benchroom`;

  const status = h('span.stamp.dim', 'Saved');
  const stats = h('span.stamp.dim', { title: 'Words and reading time' });
  const paintStats = s => { const { words, minutes } = wordStats(s); stats.textContent = words ? `${words.toLocaleString()} words · ${minutes} min` : '0 words'; };
  paintStats(text);
  const titleEl = h('input.doc-title', { value: title, placeholder: 'Untitled', 'aria-label': 'Title', spellcheck: false });
  const mount = h('div.doc-editor');
  const hint = h('div.doc-empty', { html: `${art('doc', 5)}<span>Start typing, or press / for blocks.</span>` });
  const sheet = h('article.doc-sheet', titleEl, text ? null : hint, mount);
  const askBtn = h('button.btn.sm', { type: 'button', title: 'A longer conversation with the model, in a panel beside the page', on: { click: () => openAsk('') } }, 'Chat');
  const focusBtn = h('button.btn.sm', { type: 'button', title: 'Focus mode: hide everything but the page', on: { click: () => toggleFocus() } }, 'Focus');
  const docks = { left: h('div.dock.left', { hidden: true }), right: h('div.dock.right', { hidden: true }) };
  // reading width: narrow, medium or wide, remembered
  const WIDTHS = [['Narrow', 640], ['Medium', 780], ['Wide', 1000]];
  let wi = Math.max(0, WIDTHS.findIndex(x => x[1] === Number(localStorage.getItem('benchroom.sheetW'))));
  if (!localStorage.getItem('benchroom.sheetW')) wi = 1;
  const cols = h('div.doc-cols');
  const widthBtn = h('button.btn.sm', { type: 'button', title: 'Reading width: narrow, medium or wide', on: { click: () => { wi = (wi + 1) % WIDTHS.length; paintWidth(); localStorage.setItem('benchroom.sheetW', WIDTHS[wi][1]); } } });
  function paintWidth() { cols.style.setProperty('--sheet-w', WIDTHS[wi][1] + 'px'); widthBtn.textContent = WIDTHS[wi][0]; }
  paintWidth();
  for (const [s, edge] of [['left', 'right'], ['right', 'left']]) edgeResize(docks[s], { edge, key: 'benchroom.dockW', min: 280, max: 520, onChange: w => cols.style.setProperty('--dock-w', w + 'px') });
  cols.replaceChildren(docks.left, h('div.doc-wrap', h('div.doc-bar', stats, status, isPhone() ? null : askBtn, widthBtn, focusBtn), sheet), docks.right);
  screen.replaceChildren(cols, h('div.focus-hint', 'Esc leaves focus mode'));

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
  let titleTouched = false, tagged = '';
  let last = text, lastData = JSON.stringify(data), md = text, saveT = 0, writing = Promise.resolve(), renameT = 0, gone = false;
  const set = (s, cls = 'dim') => { status.textContent = s; status.className = `stamp ${cls}`; };
  const pending = () => md !== last || title !== fileTitle || JSON.stringify(data) !== lastData;
  function flush() {
    clearTimeout(saveT); clearTimeout(renameT);
    if (!pending()) return writing;
    // An untitled document names itself from what you wrote, unless you've typed a title yourself.
    if (!titleTouched && md !== last && (!title.trim() || title === 'Untitled')) { const s = suggestTitle(md); if (s) { title = s; titleEl.value = s; document.title = `${s} — Open Benchroom`; } }
    const body = md, t = cleanTitle(title), dataStr = JSON.stringify(data), notes = JSON.parse(dataStr);
    writing = writing.then(async () => {
      try {
        if (body !== last || dataStr !== lastData) {
          await drive.writeText(fileId, joinSidecar(body, notes)); last = body; lastData = dataStr;
          const tags = suggestTags(body);
          if (tags.length && tags.join() !== tagged) { tagged = tags.join(); drive.setTags(fileId, tags).catch(() => {}); }
        }
        if (t !== fileTitle) { await drive.renameFile(fileId, fileName(t, 'page')); fileTitle = t; }
        if (!gone) set(pending() ? 'Saving…' : 'Saved');
      } catch (e) {
        if (!gone) set('Not saved', 'hot');
        if (!(e instanceof auth.AuthError)) toast(`Couldn’t save: ${e.message}`);
      }
    });
    return writing;
  }
  const soon = () => { set('Saving…'); clearTimeout(saveT); saveT = setTimeout(flush, 800); };

  titleEl.addEventListener('input', () => { titleTouched = true; title = titleEl.value; document.title = `${cleanTitle(title)} — Open Benchroom`; soon(); });
  titleEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); mount.querySelector('.ProseMirror')?.focus(); } });

  const F = Crepe.Feature || {};
  let margin = null, previews = null;
  const crepe = new Crepe({
    root: mount,
    defaultValue: text,
    features: Object.fromEntries([F.Latex, F.TopBar, F.AI].filter(Boolean).map(f => [f, false])),
    featureConfigs: {
      ...(F.Placeholder ? { [F.Placeholder]: { text: 'Start writing…', mode: 'doc' } } : {}),
      ...(F.Toolbar ? { [F.Toolbar]: { buildToolbar: b => { simplifyToolbar(b); if (isPhone()) return; try { const g = b.addGroup('ai', 'AI'); g.addItem('ask', { icon: icon('sparkles', 20), active: () => false, onRun: () => (margin ? margin.ask({ kind: 'ask', at: margin.cursorBlock(), focus: selectedText() || undefined }) : openAsk(selectedText())) }); g.addItem('rewrite', { icon: icon('edit', 20), active: () => false, onRun: () => runSlash('rewrite') }); g.addItem('shorten', { icon: icon('minus', 20), active: () => false, onRun: () => runSlash('shorten') }); } catch { /* an older Crepe: no AI button */ } } } } : {}),
      ...(F.BlockEdit ? { [F.BlockEdit]: { buildMenu: b => { if (isPhone()) return; try { const g = b.addGroup('ai', 'AI'); for (const [k, label] of [['rewrite', 'Rewrite the paragraph above'], ['shorten', 'Shorten the paragraph above'], ['continue', 'Continue writing']]) g.addItem(k, { label, icon: icon('sparkles', 20), onRun: () => runSlash(k) }); } catch { /* an older Crepe */ } } } } : {}),
      ...(F.ImageBlock ? { [F.ImageBlock]: { onUpload: upload, proxyDomURL: showUrl, inlineOnUpload: upload, blockOnUpload: upload } } : {}),
    },
  });
  crepe.on(l => l.markdownUpdated((_ctx, markdown) => { if (markdown !== md) { md = markdown; hint.remove(); paintStats(md); soon(); margin?.docChanged(); previews?.update(md); } }));
  try { await crepe.create(); } catch (e) { fail('Editor didn’t start', e.message); return; }
  previews = mountPreviews(mount, md);                      // every link in the page gets a live card under the text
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
  if (!isPhone()) margin = new Margin({ host, sheet, view, getDoc: () => md, data, onChange: soon, placeDiagram });
  const selectedText = () => { try { const v = view(), { from, to } = v.state.selection; return from === to ? '' : v.state.doc.textBetween(from, to, '\n'); } catch { return ''; } };
  const panels = { left: null, right: null };
  const closePanel = p => { for (const s of ['left', 'right']) if (panels[s] === p) { panels[s] = null; docks[s].hidden = true; } p.destroy(); };
  const movePanel = p => {
    const from = panels.left === p ? 'left' : 'right', to = from === 'left' ? 'right' : 'left', other = panels[to];
    panels[to] = p; panels[from] = other; // swap with whatever is on the other side
    for (const s of ['left', 'right']) { docks[s].replaceChildren(...(panels[s] ? [panels[s].el] : [])); docks[s].hidden = !panels[s]; }
  };
  const newPanel = side => {
    const p = new ChatPanel({ host, side, getDoc: () => md, onClose: closePanel, onMove: movePanel,
      onInsert: t => insertBelow(t), onReplace: t => replaceSelection(t) });
    panels[side] = p; docks[side].replaceChildren(p.el); docks[side].hidden = false; return p;
  };
  // The first panel opens on the right; ask again while it has a conversation and a second one opens on the left.
  function openAsk(excerpt) {
    let p = panels.right;
    if (!p) p = newPanel('right');
    else if (excerpt && p.log.querySelector('.cp-msg') && !panels.left) p = newPanel('left'); // a second conversation, on the other side
    else if (excerpt && p.log.querySelector('.cp-msg') && panels.left) p = panels.left;
    p.setExcerpt(excerpt); p.focus(); play('open');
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
  function replaceSelection(s) { const { from, to } = view().state.selection; replaceRange(s, from, to); }
  let aiBusy = false;
  async function runSlash(kind) {
    if (aiBusy) return toast('The model is still working on the last one.');
    const v = view();
    { // the "/word" that opened the menu is still in the text: take it out first
      const { $from } = v.state.selection, m = $from.parent.textBetween(0, $from.parentOffset, '\n').match(/\/\S*$/);
      if (m) v.dispatch(v.state.tr.delete($from.pos - m[0].length, $from.pos));
    }
    const { $from, from, to, empty } = v.state.selection;
    const blockEmpty = empty && $from.parent.content.size === 0;
    let start = empty ? $from.start() : from, end = empty ? $from.end() : to;
    if (blockEmpty && kind !== 'continue') { // typed on a new line: work on the paragraph above it, and drop the empty line
      const prev = v.state.doc.resolve($from.before()).nodeBefore;
      if (!prev?.isTextblock) return toast('Put the cursor on a new line right under the paragraph.');
      const gone = $from.before(); end = gone - 1; start = gone - prev.nodeSize + 1;
      v.dispatch(v.state.tr.delete(gone, $from.after()));
    }
    let material = v.state.doc.textBetween(start, end, '\n');
    if (kind === 'continue') material = v.state.doc.textBetween(Math.max(0, (blockEmpty ? $from.before() : end) - 2500), blockEmpty ? $from.before() : end, '\n');
    if (!material.trim()) return toast('Write something first, then use the command.');
    aiBusy = true; screen.classList.add('ai-busy'); set('AI writing…', 'hot');
    try {
      const out = await oneShot(host, INSTRUCTIONS[kind], material);
      if (!out) throw new Error('The model sent back nothing.');
      const st = v.state, size = st.doc.content.size, content = parseMd(out).content;
      if (kind === 'continue') {
        const $e = st.doc.resolve(Math.min(blockEmpty ? $from.pos : end, size));
        if (blockEmpty) v.dispatch(st.tr.replaceWith($e.before(), $e.after(), content));      // fill the empty line the command was typed on
        else v.dispatch(st.tr.insert($e.depth ? $e.after($e.depth) : size, content));
      } else replaceRange(out, start, end);
      play('receive');
    } catch (e) { toast(`The model couldn’t do that: ${e.message}`); }
    finally { aiBusy = false; screen.classList.remove('ai-busy'); set(pending() ? 'Saving…' : 'Saved'); }
  }

  // ---------- focus mode: only the page ----------
  const toggleFocus = on => {
    const next = on ?? !document.body.classList.contains('doc-focus');
    document.body.classList.toggle('doc-focus', next); focusBtn.textContent = next ? 'Leave focus' : 'Focus';
    if (next) mount.querySelector('.ProseMirror')?.focus();
  };
  const onKey = e => {
    if (!screen.getClientRects().length) return; // this tab is in the background
    if (e.key === 'Escape' && document.body.classList.contains('doc-focus')) toggleFocus(false);
  };
  addEventListener('keydown', onKey);

  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', onHide);
  addEventListener('pagehide', flush);
  const cleanup = () => {
    previews?.destroy();
    gone = true;
    removeEventListener('keydown', onKey); document.body.classList.remove('doc-focus');
    for (const p of Object.values(panels)) p?.destroy();
    margin?.destroy();
    document.removeEventListener('visibilitychange', onHide); removeEventListener('pagehide', flush);
    try { md = crepe.getMarkdown(); } catch { /* keep the last text we heard about */ }
    flush();
    crepe.destroy();
    for (const u of urls.values()) u.then(x => URL.revokeObjectURL(x)).catch(() => {});
  };
  cleanup.onHide = () => { flush(); toggleFocus(false); }; // moving to another tab: save, and leave focus mode
  return cleanup;
}
