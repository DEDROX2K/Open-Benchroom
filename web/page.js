// Document screen (#/page/<driveFileId>): Medium-style writing on Milkdown (Crepe), saved as a Markdown file in Drive.
// The title is the file name. Pictures are separate Drive files, written in the Markdown as ![alt](drive:<id>).
// Older block-JSON pages ("Essay.page") are converted to Markdown the first time they are opened; the original is
// kept as "Essay.page.bak". Milkdown is a vendored bundle (web/vendor/milkdown, made by scripts/vendor-milkdown.js)
// and is only downloaded when a document is opened.
import * as drive from './drive.js';
import * as auth from './auth.js';
import { h, toast } from './ui.js';
import { cleanTitle, fileName } from './files.js';
import { pageToMarkdown, driveUrl, driveIdOf } from './doc-model.js';
import { normalizePage } from './page-model.js';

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
  const fail = (title, msg) => screen.replaceChildren(h('div.doc-note', h('h2', title), h('p', msg), h('a', { href: '#/' }, 'Back to home')));

  let meta, text;
  try {
    meta = await drive.getFile(fileId);
    if (!drive.isMarkdown(meta.name)) {
      const f = await migrate(meta);
      toast('Converted to Markdown. The old copy is kept as .page.bak');
      location.replace(`#/page/${encodeURIComponent(f.id)}`);
      return;
    }
    text = await drive.readText(fileId);
  } catch (e) {
    if (e instanceof auth.AuthError) return;
    fail('Document not found', e.status === 404 ? 'This document doesn’t exist any more.' : `Couldn’t open this document: ${e.message}`);
    return;
  }

  let title = drive.titleOf(meta.name), fileTitle = title;
  document.title = `${title} — Open Benchroom`;

  const status = h('span.stamp.dim', 'Saved');
  const titleEl = h('input.doc-title', { value: title, placeholder: 'Untitled', 'aria-label': 'Title', spellcheck: false });
  const mount = h('div.doc-editor');
  const sheet = h('article.doc-sheet', titleEl, mount);
  screen.replaceChildren(h('div.doc-wrap', h('div.doc-bar', status), sheet));

  let Crepe;
  try { [{ Crepe }] = await Promise.all([import('./vendor/milkdown/milkdown.js'), loadCss()]); }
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
  let last = text, md = text, saveT = 0, writing = Promise.resolve(), renameT = 0, gone = false;
  const set = (s, cls = 'dim') => { status.textContent = s; status.className = `stamp ${cls}`; };
  const pending = () => md !== last || title !== fileTitle;
  function flush() {
    clearTimeout(saveT); clearTimeout(renameT);
    if (!pending()) return writing;
    const body = md, t = cleanTitle(title);
    writing = writing.then(async () => {
      try {
        if (body !== last) { await drive.writeText(fileId, body); last = body; }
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

  titleEl.addEventListener('input', () => { title = titleEl.value; document.title = `${cleanTitle(title)} — Open Benchroom`; soon(); });
  titleEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); mount.querySelector('.ProseMirror')?.focus(); } });

  const F = Crepe.Feature || {};
  const crepe = new Crepe({
    root: mount,
    defaultValue: text,
    features: Object.fromEntries([F.Latex, F.TopBar, F.AI].filter(Boolean).map(f => [f, false])),
    featureConfigs: {
      ...(F.Placeholder ? { [F.Placeholder]: { text: 'Start writing…', mode: 'doc' } } : {}),
      ...(F.ImageBlock ? { [F.ImageBlock]: { onUpload: upload, proxyDomURL: showUrl, inlineOnUpload: upload, blockOnUpload: upload } } : {}),
    },
  });
  crepe.on(l => l.markdownUpdated((_ctx, markdown) => { if (markdown !== md) { md = markdown; soon(); } }));
  try { await crepe.create(); } catch (e) { fail('Editor didn’t start', e.message); return; }
  if (!text) mount.querySelector('.ProseMirror')?.focus(); else if (!title || title === 'Untitled') titleEl.focus();

  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', onHide);
  addEventListener('pagehide', flush);
  return () => {
    gone = true;
    document.removeEventListener('visibilitychange', onHide); removeEventListener('pagehide', flush);
    try { md = crepe.getMarkdown(); } catch { /* keep the last text we heard about */ }
    flush();
    crepe.destroy();
    for (const u of urls.values()) u.then(x => URL.revokeObjectURL(x)).catch(() => {});
  };
}
