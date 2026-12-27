// How a page is kept now that it is written as blocks. The file stays a Markdown file, readable anywhere; the exact
// blocks (tabs, panels, colours) ride in the same hidden comment as the margin notes. If the Markdown was changed
// somewhere else, the blocks no longer match it and the Markdown wins. Pure, no DOM: tested in test/page-doc.test.js.
import { CALLOUTS, calloutKind } from './callout.js';

/** A short fingerprint of the Markdown the blocks were saved with. */
export function stamp(text) {
  let h = 2166136261;
  for (const c of String(text ?? '').trim()) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  return h.toString(36);
}
export const storedBlocks = (body, data) => (data?.blocks?.length && data.from === stamp(body) ? data.blocks : null);

const bare = s => String(s || '').replace(/️/g, '');

// A file holds up to four pages (sheets.js). In the Markdown they sit one after another with a comment line between
// them, which no Markdown viewer shows. A line like it inside a code fence is writing, not a break.
const BREAK = '<!-- page -->';
export function splitPages(body) {
  const pages = [[]];
  let fence = '';
  for (const line of String(body ?? '').split('\n')) {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark) fence = !fence ? mark : mark.startsWith(fence) ? '' : fence;
    if (!fence && line.trim() === BREAK) pages.push([]);
    else pages.at(-1).push(line);
  }
  return pages.length === 1 ? [String(body ?? '')] : pages.map(p => p.join('\n').replace(/^\s*\n/, '').replace(/\s+$/, ''));
}
export const joinPages = list => (list.length === 1 ? list[0] : list.map(p => p.replace(/\s+$/, '')).join(`\n\n${BREAK}\n\n`));

/** Blocks read from Markdown: a quote starting with ℹ️, ⚠️ or ✅ is a panel. */
export function panelsIn(blocks) {
  return blocks.map(b => {
    const children = b.children?.length ? panelsIn(b.children) : b.children;
    const first = b.type === 'quote' && Array.isArray(b.content) ? b.content[0] : null;
    const kind = first?.type === 'text' ? calloutKind(first.text) : '';
    if (!kind) return { ...b, children };
    const mark = bare(CALLOUTS.find(c => c.kind === kind).mark), text = bare(first.text).trimStart().slice(mark.length).trimStart();
    return { id: b.id, type: 'panel', props: { kind }, content: [...(text ? [{ ...first, text }] : []), ...b.content.slice(1)], children };
  });
}

/** Blocks as they go into Markdown, which has no tabs or panels: a tab is a small heading, a panel a marked quote. */
export function forMarkdown(blocks) {
  return blocks.flatMap(b => {
    const children = forMarkdown(b.children || []);
    if (b.type === 'tabs') return children;
    if (b.type === 'tab') return [{ type: 'heading', props: { level: 3 }, content: b.props.title, children: [] }, ...children];
    if (b.type === 'panel') return [{ type: 'quote', content: [{ type: 'text', text: `${CALLOUTS.find(c => c.kind === b.props.kind)?.mark || 'ℹ️'} `, styles: {} }, ...(b.content || [])], children }];
    return [{ ...b, children }];
  });
}
