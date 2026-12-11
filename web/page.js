// Page screen (#/page/<driveFileId>): a Medium-style block editor on plain contenteditable, no library.
// Every block is its own element; the document is read back from the DOM when saving. Pictures are separate
// Drive files referenced by id. A floating toolbar appears over a text selection (or in an empty block).
import * as drive from './drive.js';
import * as auth from './auth.js';
import { esc, toast } from './ui.js';
import { cleanTitle } from './files.js';
import {
  TEXT_TYPES, TYPES, LIST_TYPES, uuid, escHtml, sanitizeInline, normalizePage, textOf, parseShortcut, isDividerText,
} from './page-model.js';

const MAX_IMAGE = 15 * 1024 * 1024;
const isText = el => TEXT_TYPES.includes(el?.dataset?.type);

export async function renderPage(root, host, fileId) {
  const screen = document.createElement('div');
  screen.className = 'screen pg';
  root.append(screen);

  let S, meta;
  try {
    [meta, S] = await Promise.all([drive.getFile(fileId), drive.readFile(fileId).then(normalizePage)]);
  } catch (e) {
    if (e instanceof auth.AuthError) return;
    const msg = e.status === 404 ? 'This page doesn’t exist any more.' : `Couldn’t open this page: ${e.message}`;
    screen.innerHTML = `<div class="placeholder"><h2>Page not found</h2><p>${esc(msg)}</p><a href="#/">Back to home</a></div>`;
    return;
  }
  document.title = `${S.title || 'Untitled'} — Open Benchroom`;

  const title = Object.assign(document.createElement('input'), { className: 'pg-title', value: S.title, placeholder: 'Untitled', ariaLabel: 'Page title' });
  const saved = Object.assign(document.createElement('span'), { className: 'pg-saved', textContent: 'Saved' });
  const body = Object.assign(document.createElement('div'), { className: 'pg-body' });
  const wrap = Object.assign(document.createElement('div'), { className: 'pg-wrap' });
  wrap.append(saved, title, body);
  const bar = Object.assign(document.createElement('div'), { className: 'pg-toolbar', hidden: true });
  const file = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true });
  screen.append(wrap, bar, file);

  // ---------- saving ----------
  let saveT = 0, dirty = false, writing = Promise.resolve();
  let fileTitle = meta.name.replace(/\.page$/, '');
  const trash = new Set();           // Drive ids of pictures whose blocks were deleted
  const urls = new Map();            // Drive file id -> object URL of its picture

  function collect() {
    const blocks = [];
    for (const el of body.children) {
      const type = el.dataset.type, id = el.dataset.id;
      if (!TYPES.includes(type)) continue;
      if (type === 'divider') blocks.push({ id, type, content: '', attrs: {} });
      else if (type === 'image') { if (el.dataset.file) blocks.push({ id, type, content: '', attrs: { fileId: el.dataset.file } }); }
      else if (type === 'code') blocks.push({ id, type, content: escHtml(el.textContent.replace(/\n$/, '')), attrs: {} });
      else {
        let c = sanitizeInline(el.innerHTML);
        if (!textOf(c).trim()) c = '';
        blocks.push({ id, type, content: c, attrs: {} });
      }
    }
    return blocks;
  }
  function changed() {
    dirty = true; saved.textContent = 'Saving…';
    clearTimeout(saveT); saveT = setTimeout(flush, 800);
  }
  function flush() {
    clearTimeout(saveT);
    if (!dirty) return writing;
    dirty = false;
    S.blocks = collect(); S.updatedAt = new Date().toISOString();
    const snapshot = JSON.parse(JSON.stringify(S));
    const t = cleanTitle(S.title);
    const doomed = [...trash]; trash.clear();
    writing = writing.then(async () => {
      try {
        await drive.writeFile(fileId, snapshot);
        if (t !== fileTitle) { await drive.renameFile(fileId, `${t}.page`); fileTitle = t; }
        for (const id of doomed) drive.deleteFile(id).catch(() => {});
        saved.textContent = dirty ? 'Saving…' : 'Saved';
      } catch (e) {
        dirty = true; doomed.forEach(id => trash.add(id)); saved.textContent = 'Not saved';
        if (!(e instanceof auth.AuthError)) toast(`Couldn’t save the page: ${e.message}`);
      }
    });
    return writing;
  }

  // ---------- blocks ----------
  function makeBlock(b) {
    const el = document.createElement(b.type === 'image' ? 'figure' : 'div');
    el.className = 'pg-block'; el.dataset.id = b.id || uuid(); el.dataset.type = b.type;
    if (b.type === 'divider') { el.innerHTML = '<hr>'; el.tabIndex = 0; }
    else if (b.type === 'image') { el.dataset.file = b.attrs?.fileId || ''; el.tabIndex = 0; el.innerHTML = '<img alt="">'; if (el.dataset.file) loadImage(el); }
    else { el.contentEditable = 'true'; el.innerHTML = b.content || ''; }
    return el;
  }
  const newText = (type = 'paragraph', html = '') => makeBlock({ type, content: html });

  async function loadImage(el) {
    const id = el.dataset.file, img = el.querySelector('img');
    try {
      if (!urls.has(id)) urls.set(id, URL.createObjectURL(await drive.readBlob(id)));
      img.src = urls.get(id);
    } catch (e) { if (!(e instanceof auth.AuthError)) { el.classList.add('is-broken'); img.alt = 'This picture couldn’t be loaded'; } }
  }

  function renumber() {
    let n = 0;
    for (const el of body.children) { if (el.dataset.type === 'ordered-list') el.dataset.n = ++n; else n = 0; }
  }

  function setType(el, type) {
    if (type === 'code') el.textContent = el.textContent;
    el.dataset.type = type;
    renumber(); changed();
  }

  function removeBlock(el) {
    if (el.dataset.type === 'image' && el.dataset.file) trash.add(el.dataset.file);
    el.remove();
    if (!body.children.length) body.append(newText());
    renumber(); changed();
  }

  // ---------- caret helpers ----------
  const sel = () => getSelection();
  function blockOf(node) {
    const e = node?.nodeType === 1 ? node : node?.parentElement;
    const b = e?.closest?.('.pg-block');
    return b && body.contains(b) ? b : null;
  }
  function placeCaret(el, atEnd = true) {
    el.focus();
    const r = document.createRange();
    r.selectNodeContents(el); r.collapse(!atEnd);
    sel().removeAllRanges(); sel().addRange(r);
  }
  function setCaretOffset(el, offset) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n, left = offset;
    while ((n = walker.nextNode())) {
      if (left <= n.length) { const r = document.createRange(); r.setStart(n, left); r.collapse(true); sel().removeAllRanges(); sel().addRange(r); return; }
      left -= n.length;
    }
    placeCaret(el, true);
  }
  function caretAtStart(el) {
    const s = sel(); if (!s.rangeCount || !s.isCollapsed) return false;
    const r = s.getRangeAt(0), pre = document.createRange();
    pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset);
    return pre.toString() === '';
  }
  function caretAtEnd(el) {
    const s = sel(); if (!s.rangeCount || !s.isCollapsed) return false;
    const r = s.getRangeAt(0), post = document.createRange();
    post.selectNodeContents(el); post.setStart(r.endContainer, r.endOffset);
    return post.toString() === '';
  }
  // Cut everything after the caret out of the block and return it as HTML.
  function takeAfterCaret(el) {
    const s = sel(); if (!s.rangeCount) return '';
    const r = s.getRangeAt(0); if (!r.collapsed) r.deleteContents();
    const tail = document.createRange();
    tail.selectNodeContents(el); tail.setStart(r.endContainer, r.endOffset);
    const box = document.createElement('div');
    box.append(tail.extractContents());
    return sanitizeInline(box.innerHTML);
  }

  // ---------- keyboard ----------
  function onKeydown(e) {
    const el = blockOf(e.target);
    if (!el || e.isComposing) return;
    const type = el.dataset.type;

    if (!isText(el)) { // divider or picture: Backspace/Delete removes, Enter adds a paragraph after
      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        const next = el.nextElementSibling || el.previousElementSibling;
        removeBlock(el);
        const target = next && body.contains(next) ? next : body.firstElementChild;
        isText(target) ? placeCaret(target, true) : target?.focus();
      } else if (e.key === 'Enter') { e.preventDefault(); const p = newText(); el.after(p); renumber(); changed(); placeCaret(p); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const n = e.key === 'ArrowDown' ? el.nextElementSibling : el.previousElementSibling;
        if (n) { e.preventDefault(); isText(n) ? placeCaret(n, e.key === 'ArrowUp') : n.focus(); }
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && type !== 'code') { e.preventDefault(); doLink(); return; }

    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      if (type === 'code') {
        const text = el.textContent;
        if (caretAtEnd(el) && text.endsWith('\n\n')) { // an empty last line: leave the code block
          el.textContent = text.replace(/\n+$/, '');
          const p = newText(); el.after(p); renumber(); changed(); placeCaret(p); return;
        }
        document.execCommand('insertText', false, '\n');
        if (caretAtEnd(el) && !el.textContent.endsWith('\n\n')) el.append(document.createTextNode('\n')); // so the new line shows
        changed(); return;
      }
      if (isDividerText(el.textContent) && type === 'paragraph') {
        const d = makeBlock({ type: 'divider' }), p = newText();
        el.replaceWith(d); d.after(p); renumber(); changed(); placeCaret(p); return;
      }
      const empty = !textOf(el.innerHTML).length && !el.querySelector('img');
      if (empty && (LIST_TYPES.includes(type) || type === 'quote')) { setType(el, 'paragraph'); updateToolbar(); return; }
      const rest = takeAfterCaret(el);
      const nb = newText(LIST_TYPES.includes(type) ? type : 'paragraph', rest);
      el.after(nb); renumber(); changed(); placeCaret(nb, false);
      return;
    }
    if (e.key === 'Enter' && e.shiftKey && type !== 'code') { e.preventDefault(); document.execCommand('insertLineBreak'); return; }

    if (e.key === 'Backspace' && caretAtStart(el)) {
      if (type !== 'paragraph') { e.preventDefault(); setType(el, 'paragraph'); updateToolbar(); return; }
      const prev = el.previousElementSibling;
      if (!prev) return;
      e.preventDefault();
      if (!isText(prev)) { removeBlock(prev); return; }
      const keep = prev.textContent.length;
      if (prev.dataset.type === 'code') prev.textContent = prev.textContent + el.textContent; else prev.insertAdjacentHTML('beforeend', el.innerHTML);
      el.remove(); renumber(); changed();
      setCaretOffset(prev, keep);
      return;
    }

    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && sel().isCollapsed) {
      const rect = (sel().getRangeAt(0).getClientRects()[0]) || el.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      const lh = parseFloat(getComputedStyle(el).lineHeight) || 24;
      const up = e.key === 'ArrowUp';
      if (up ? rect.top - box.top < lh * 0.8 : box.bottom - rect.bottom < lh * 0.8) {
        const n = up ? el.previousElementSibling : el.nextElementSibling;
        if (n) { e.preventDefault(); isText(n) ? placeCaret(n, up) : n.focus(); }
      }
    }
  }

  function onInput(e) {
    const el = blockOf(e.target);
    if (!el || !isText(el)) return;
    if (el.innerHTML === '<br>') el.innerHTML = '';
    if (el.dataset.type === 'paragraph') {
      const m = parseShortcut(el.textContent);
      // Typing "# " converts at once; a bulk insert (paste, autofill) that starts with a shortcut converts too.
      if (m && (m.rest === '' || (e.data && e.data.length > 1))) { el.textContent = m.rest; setType(el, m.type); placeCaret(el); updateToolbar(); return; }
    }
    changed(); updateToolbar();
  }

  // ---------- paste, drop, click ----------
  function onPaste(e) {
    const el = blockOf(e.target);
    if (!el || !isText(el)) return;
    e.preventDefault();
    const img = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
    if (img) { uploadImage(img, el); return; }
    const text = (e.clipboardData?.getData('text/plain') || '').replace(/\r\n?/g, '\n');
    const lines = text.split('\n').filter(l => l.trim() !== '');
    if (el.dataset.type === 'code' || lines.length <= 1) { document.execCommand('insertText', false, el.dataset.type === 'code' ? text.replace(/\n$/, '') : lines[0] || text); changed(); return; }
    const tail = takeAfterCaret(el);
    document.execCommand('insertText', false, lines[0]);
    let prev = el;
    for (const line of lines.slice(1)) { const nb = newText(LIST_TYPES.includes(el.dataset.type) ? el.dataset.type : 'paragraph', escHtml(line)); prev.after(nb); prev = nb; }
    const keep = prev.textContent.length;
    prev.insertAdjacentHTML('beforeend', tail);
    renumber(); changed(); setCaretOffset(prev, keep);
  }

  const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
  function onDrop(e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    const at = blockOf(e.target) || body.lastElementChild;
    for (const f of [...e.dataTransfer.files].filter(f => f.type.startsWith('image/'))) uploadImage(f, at);
  }

  function onClick(e) {
    const a = e.target.closest?.('a');
    if (a && body.contains(a) && (e.ctrlKey || e.metaKey) && /^(https?:|mailto:)/i.test(a.href)) { e.preventDefault(); window.open(a.href, '_blank', 'noopener'); return; }
    if (e.target === body || e.target === wrap) { // empty space below the text: write at the end
      const last = body.lastElementChild;
      if (isText(last) && !textOf(last.innerHTML).length) placeCaret(last);
      else { const p = newText(); body.append(p); changed(); placeCaret(p); }
    }
  }

  // ---------- pictures ----------
  async function uploadImage(f, after) {
    if (!f.type.startsWith('image/')) { toast('That file isn’t a picture.'); return; }
    if (f.size > MAX_IMAGE) { toast('Pictures can be up to 15 MB.'); return; }
    const id = uuid();
    const el = makeBlock({ id, type: 'image', attrs: { fileId: '' } });
    el.classList.add('is-uploading');
    const local = URL.createObjectURL(f);
    el.querySelector('img').src = local;
    const spot = after && body.contains(after) ? after : body.lastElementChild;
    if (isText(spot) && !textOf(spot.innerHTML).length && spot.dataset.type === 'paragraph') spot.replaceWith(el); else if (spot) spot.after(el); else body.append(el);
    if (!el.nextElementSibling) body.append(newText());
    try {
      const ext = (f.type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'png';
      const made = await drive.createBlob(`image-${id}.${ext}`, f);
      el.dataset.file = made.id; urls.set(made.id, local); el.classList.remove('is-uploading'); changed();
    } catch (e) {
      el.remove(); URL.revokeObjectURL(local);
      if (!body.children.length) body.append(newText());
      if (!(e instanceof auth.AuthError)) toast(`Couldn’t upload the picture: ${e.message}`);
    }
  }
  file.addEventListener('change', () => { const f = file.files[0]; file.value = ''; if (f) uploadImage(f, toolbarBlock); });

  // ---------- toolbar ----------
  let toolbarBlock = null;
  const BUTTONS = [
    { id: 'heading1', text: 'H1', title: 'Heading 1', block: true }, { id: 'heading2', text: 'H2', title: 'Heading 2', block: true }, { id: 'heading3', text: 'H3', title: 'Heading 3', block: true }, '|',
    { id: 'bold', text: 'B', title: 'Bold (Ctrl+B)', inline: true, cls: 'b' }, { id: 'italic', text: 'I', title: 'Italic (Ctrl+I)', inline: true, cls: 'i' },
    { id: 'code', text: '`', title: 'Inline code', inline: true, cls: 'c' }, { id: 'link', text: 'Link', title: 'Link (Ctrl+K)', inline: true }, '|',
    { id: 'quote', text: 'Quote', title: 'Quote', block: true }, { id: 'code-block', text: 'Code block', title: 'Code block', block: true }, '|',
    { id: 'image', text: 'Image', title: 'Insert a picture' },
  ];
  const btnEls = new Map();
  for (const b of BUTTONS) {
    if (b === '|') { bar.append(Object.assign(document.createElement('span'), { className: 'pg-sep' })); continue; }
    const el = Object.assign(document.createElement('button'), { type: 'button', textContent: b.text, title: b.title, className: `pg-tb ${b.cls || ''}` });
    el.addEventListener('mousedown', e => e.preventDefault()); // keep the selection
    el.addEventListener('click', () => runTool(b.id));
    btnEls.set(b.id, el); bar.append(el);
  }

  function runTool(id) {
    const el = toolbarBlock; if (!el || !body.contains(el)) return;
    const type = { heading1: 'heading1', heading2: 'heading2', heading3: 'heading3', quote: 'quote', 'code-block': 'code' }[id];
    if (type) { setType(el, el.dataset.type === type ? 'paragraph' : type); updateToolbar(); return; }
    if (id === 'bold') document.execCommand('bold');
    else if (id === 'italic') document.execCommand('italic');
    else if (id === 'code') toggleCode();
    else if (id === 'link') doLink();
    else if (id === 'image') file.click();
    changed(); updateToolbar();
  }

  function toggleCode() {
    const s = sel(); if (!s.rangeCount) return;
    const inside = (s.anchorNode?.nodeType === 1 ? s.anchorNode : s.anchorNode?.parentElement)?.closest('code');
    if (inside && body.contains(inside)) { inside.replaceWith(...inside.childNodes); return; }
    const r = s.getRangeAt(0); if (r.collapsed) return;
    const c = document.createElement('code'); c.append(r.extractContents()); r.insertNode(c);
    s.removeAllRanges(); const nr = document.createRange(); nr.selectNodeContents(c); s.addRange(nr);
  }

  function doLink() {
    const s = sel(); if (!s.rangeCount || s.isCollapsed) return;
    const range = s.getRangeAt(0).cloneRange();
    const current = (s.anchorNode?.nodeType === 1 ? s.anchorNode : s.anchorNode?.parentElement)?.closest('a')?.getAttribute('href') || '';
    const url = prompt('Link address', current || 'https://');
    s.removeAllRanges(); s.addRange(range);
    if (url === null) return;
    const u = url.trim();
    if (!u || u === 'https://') document.execCommand('unlink');
    else document.execCommand('createLink', false, /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : `https://${u}`);
    changed(); updateToolbar();
  }

  let rafT = 0;
  function updateToolbar() { cancelAnimationFrame(rafT); rafT = requestAnimationFrame(positionToolbar); }
  function positionToolbar() {
    const s = sel();
    const el = s.rangeCount && wrap.contains(s.anchorNode) ? blockOf(s.anchorNode) : null;
    const empty = el && isText(el) && !textOf(el.innerHTML).length;
    if (!el || !isText(el) || !(!s.isCollapsed || empty) || document.activeElement === title) { if (!bar.contains(document.activeElement)) bar.hidden = true; return; }
    toolbarBlock = el;
    const type = el.dataset.type, code = type === 'code';
    for (const [id, b] of btnEls) {
      const def = BUTTONS.find(x => x.id === id);
      b.hidden = (def.inline && (code || empty)) || false;
      const on = id === type || (id === 'code-block' && type === 'code') || (id === 'bold' && document.queryCommandState('bold') && !empty) || (id === 'italic' && document.queryCommandState('italic') && !empty);
      b.classList.toggle('on', !!on);
    }
    bar.hidden = false;
    const r = !s.isCollapsed ? s.getRangeAt(0).getBoundingClientRect() : el.getBoundingClientRect();
    const w = bar.offsetWidth, h = bar.offsetHeight;
    let x = r.left + r.width / 2 - w / 2; x = Math.max(8, Math.min(innerWidth - w - 8, x));
    let y = r.top - h - 8; if (y < 52) y = r.bottom + 8;
    bar.style.left = `${x}px`; bar.style.top = `${y}px`;
  }

  // ---------- title ----------
  title.addEventListener('input', () => { S.title = title.value; document.title = `${title.value || 'Untitled'} — Open Benchroom`; changed(); });
  title.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const f = body.firstElementChild; isText(f) ? placeCaret(f, false) : f?.focus(); } });

  // ---------- wire up ----------
  for (const b of S.blocks) body.append(makeBlock(b));
  renumber();
  body.addEventListener('keydown', onKeydown);
  body.addEventListener('input', onInput);
  body.addEventListener('paste', onPaste);
  body.addEventListener('drop', onDrop);
  body.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
  wrap.addEventListener('click', onClick);
  const onSel = () => updateToolbar();
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  const onScroll = () => { if (!bar.hidden) updateToolbar(); };
  document.addEventListener('selectionchange', onSel);
  document.addEventListener('visibilitychange', onHide);
  screen.addEventListener('scroll', onScroll);

  const first = body.firstElementChild;
  if (S.blocks.length === 1 && isText(first) && !textOf(first.innerHTML).length) placeCaret(first);

  return () => {
    document.removeEventListener('selectionchange', onSel);
    document.removeEventListener('visibilitychange', onHide);
    cancelAnimationFrame(rafT);
    flush(); // best effort: the write carries on after this screen is gone
    setTimeout(() => urls.forEach(u => URL.revokeObjectURL(u)), 5000);
  };
}
