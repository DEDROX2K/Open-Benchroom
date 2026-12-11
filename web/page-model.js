// Page data: block types, a normaliser for files read from Drive, and a string-based sanitiser for inline HTML.
// Schema (kind "airpaste-page", version 1): { title, blocks: [{ id, type, content, attrs }], createdAt, updatedAt }.
// `content` is inline HTML limited to <b> <i> <code> <a href> <br>; code blocks hold escaped plain text; dividers
// and images have empty content (an image's attrs.fileId is the Drive file that holds the picture).

export const TEXT_TYPES = ['paragraph', 'heading1', 'heading2', 'heading3', 'bullet-list', 'ordered-list', 'code', 'quote'];
export const TYPES = [...TEXT_TYPES, 'divider', 'image'];
export const LIST_TYPES = ['bullet-list', 'ordered-list'];

export const uuid = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
export const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const unescHtml = s => String(s ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

const SAFE_HREF = /^(https?:|mailto:)/i;
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
const ALIAS = { strong: 'b', em: 'i' };
const KEEP = new Set(['b', 'i', 'code', 'a', 'br']);

/** Keep only bold, italic, code, links and line breaks. Everything else is dropped (its text stays). */
export function sanitizeInline(html) {
  let out = String(html ?? '').replace(TAG, (m, close, name, attrs) => {
    name = name.toLowerCase(); name = ALIAS[name] || name;
    if (!KEEP.has(name)) return '';
    if (name === 'br') return close ? '' : '<br>';
    if (close) return `</${name}>`;
    if (name !== 'a') return `<${name}>`;
    const m2 = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
    const href = unescHtml(m2 ? (m2[1] ?? m2[2] ?? m2[3] ?? '') : '').trim();
    return SAFE_HREF.test(href) ? `<a href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">` : '<a>';
  });
  // Drop empty marks left behind by splitting and editing, and balance nothing else: the browser re-parses it.
  for (let n = 0; n < 4; n++) out = out.replace(/<(b|i|code|a)(?: [^>]*)?><\/\1>/g, '');
  return out.replace(/\u200b/g, '');
}

const str = (v, d = '') => (typeof v === 'string' ? v : d);
const when = v => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : new Date().toISOString());

export const emptyBlock = (type = 'paragraph') => ({ id: uuid(), type, content: '', attrs: {} });

/** Field by field: bad values become safe defaults, unknown fields are dropped. */
export function normalizePage(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const seen = new Set();
  const blocks = (Array.isArray(r.blocks) ? r.blocks : []).filter(b => b && typeof b === 'object' && TYPES.includes(b.type)).map(b => {
    let id = str(b.id) || uuid(); if (seen.has(id)) id = uuid(); seen.add(id);
    const attrs = {};
    if (b.type === 'image') { attrs.fileId = str(b.attrs?.fileId); if (typeof b.attrs?.alt === 'string') attrs.alt = b.attrs.alt; }
    const content = b.type === 'code' ? escHtml(textOf(str(b.content)).replace(/\n$/, '')) : (b.type === 'divider' || b.type === 'image') ? '' : sanitizeInline(str(b.content));
    return { id, type: b.type, content, attrs };
  });
  if (!blocks.length) blocks.push(emptyBlock());
  return { kind: 'airpaste-page', version: 1, title: str(r.title, 'Untitled'), blocks, createdAt: when(r.createdAt), updatedAt: when(r.updatedAt) };
}

/** Plain text of a block's content, for matching shortcuts and checking emptiness. */
export const textOf = content => unescHtml(String(content ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ''));

// Typing "# " at the start of an empty paragraph turns it into a heading, and so on.
const SHORTCUTS = [[/^# $/, 'heading1'], [/^## $/, 'heading2'], [/^### $/, 'heading3'], [/^[-*] $/, 'bullet-list'], [/^1[.)] $/, 'ordered-list'], [/^> $/, 'quote'], [/^```$/, 'code']];
export function shortcutType(text) {
  const t = String(text ?? '').replace(/\u00a0/g, ' ');
  return SHORTCUTS.find(([re]) => re.test(t))?.[1] ?? null;
}
/** "## Title" -> { type: 'heading2', rest: 'Title' }; null when the text doesn't start with a shortcut. */
export function parseShortcut(text) {
  const t = String(text ?? '').replace(/\u00a0/g, ' ');
  if (t === '```') return { type: 'code', rest: '' };
  const m = /^(# |## |### |[-*] |1[.)] |> )([\s\S]*)$/.exec(t);
  if (!m) return null;
  return { type: shortcutType(m[1]), rest: m[2] };
}
export const isDividerText = text => /^(-{3,}|\*{3,}|_{3,})$/.test(String(text ?? '').trim());
