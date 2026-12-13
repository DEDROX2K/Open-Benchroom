// Documents are Markdown. This file converts the older block-JSON pages ("Essay.page", kind "airpaste-page") to
// Markdown when they are opened, and holds the "drive:<id>" image address used inside the Markdown.
// Pure functions, no DOM: tested in test/doc-model.test.js.
import { normalizePage, unescHtml } from './page-model.js';

/** Images live in Drive as separate files; the Markdown refers to them as ![alt](drive:<fileId>). */
export const DRIVE_SCHEME = 'drive:';
export const driveUrl = id => `${DRIVE_SCHEME}${id}`;
export const driveIdOf = url => (typeof url === 'string' && url.startsWith(DRIVE_SCHEME) ? url.slice(DRIVE_SCHEME.length) : null);

const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
const escText = s => s.replace(/([\\`*_[\]])/g, '\\$1');

/** Inline HTML (<b> <i> <code> <a href> <br>) to Markdown. */
export function inlineToMd(html) {
  let out = '', last = 0, hrefs = [], inCode = false;
  const text = t => { const s = unescHtml(t); out += inCode ? s : escText(s); };
  String(html ?? '').replace(TAG, (m, close, name, attrs, at) => {
    text(html.slice(last, at)); last = at + m.length;
    name = name.toLowerCase();
    if (name === 'b' || name === 'strong') out += '**';
    else if (name === 'i' || name === 'em') out += '*';
    else if (name === 'code') { out += '`'; inCode = !close; }
    else if (name === 'br') { if (!close) out += '  \n'; }
    else if (name === 'a') {
      if (!close) { const h = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs); hrefs.push(h ? unescHtml(h[1] ?? h[2] ?? '') : ''); out += '['; }
      else { const href = hrefs.pop(); out += href ? `](${href.replace(/[()\s]/g, encodeURIComponent)})` : ']'; }
    }
    return m;
  });
  text(String(html ?? '').slice(last));
  return out.replace(/\[\]\([^)]*\)/g, '').replace(/\*\*\*\*|(?<!\*)\*\*(?=\s*\*\*)/g, '');
}

/** A page object (as read from Drive, any state) to Markdown text. */
export function pageToMarkdown(raw) {
  const page = normalizePage(raw);
  const chunks = [];
  let list = null; // { type, lines: [] } while a run of list items is open
  const flush = () => { if (list) { chunks.push(list.lines.join('\n')); list = null; } };
  for (const b of page.blocks) {
    if (b.type === 'bullet-list' || b.type === 'ordered-list') {
      const item = inlineToMd(b.content);
      if (!list || list.type !== b.type) { flush(); list = { type: b.type, lines: [], n: 0 }; }
      list.lines.push(b.type === 'bullet-list' ? `- ${item}` : `${++list.n}. ${item}`);
      continue;
    }
    flush();
    if (b.type === 'divider') chunks.push('---');
    else if (b.type === 'image') { if (b.attrs.fileId) chunks.push(`![${(b.attrs.alt || '').replace(/[\]\n]/g, ' ')}](${driveUrl(b.attrs.fileId)})`); }
    else if (b.type === 'code') {
      const code = unescHtml(b.content).replace(/\n$/, '');
      const fence = '`'.repeat(Math.max(3, ...[...code.matchAll(/`+/g)].map(m => m[0].length + 1)));
      chunks.push(`${fence}\n${code}\n${fence}`);
    } else {
      const t = inlineToMd(b.content).trim();
      if (!t) continue;
      if (b.type === 'heading1') chunks.push(`# ${t}`);
      else if (b.type === 'heading2') chunks.push(`## ${t}`);
      else if (b.type === 'heading3') chunks.push(`### ${t}`);
      else if (b.type === 'quote') chunks.push(t.split('\n').map(l => `> ${l}`).join('\n'));
      else chunks.push(t);
    }
  }
  flush();
  return chunks.join('\n\n') + (chunks.length ? '\n' : '');
}

/** Words and a reading time (about 220 words a minute) for a Markdown text. Code blocks, links' targets and images don't count. */
export function wordStats(md) {
  const t = String(md || '').replace(/```[\s\S]*?```/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#>*_`~|]+/g, ' ');
  const words = (t.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
  return { words, minutes: words ? Math.max(1, Math.round(words / 220)) : 0 };
}
