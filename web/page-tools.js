// What a page offers besides writing: find, outline and download. Used by page.js.
import { h, icon, menu } from './ui.js';
import { flatten, findAll } from './margin-model.js';
import { BLEEPS } from './bleeps.js';

const ALL = 'page-find', NOW = 'page-find-now';

/** A small find bar (Ctrl+F). `host` is where it is put, `view()` the editor. */
export function createFind({ host, view }) {
  let hits = [], at = 0;
  const input = h('input.pg-find-in', { type: 'text', placeholder: 'Find in page', 'aria-label': 'Find in page', spellcheck: false });
  const count = h('span.pg-find-n', { 'aria-live': 'polite' });
  const btn = (label, ic, run) => h('button.icon-btn', { type: 'button', title: label, 'aria-label': label, html: icon(ic, 16), on: { click: run } });
  const bar = h('div.pg-find', { hidden: true, role: 'search' }, input, count, btn('Previous', 'chevron-up', () => step(-1)), btn('Next', 'chevron-down', () => step(1)), btn('Close', 'x', () => close()));
  host.append(bar);

  const range = m => { const v = view(), r = document.createRange(), s = v.domAtPos(m.from, 1), e = v.domAtPos(m.to, -1); r.setStart(s.node, s.offset); r.setEnd(e.node, e.offset); return r; };
  const clear = () => { globalThis.CSS?.highlights?.delete(ALL); globalThis.CSS?.highlights?.delete(NOW); };
  function paint(scroll) {
    clear();
    count.textContent = input.value ? (hits.length ? `${at + 1}/${hits.length}` : 'None') : '';
    if (!hits.length || !globalThis.CSS?.highlights) return;
    try {
      const ranges = hits.map(range);
      CSS.highlights.set(ALL, new Highlight(...ranges));
      CSS.highlights.set(NOW, new Highlight(ranges[at]));
      if (scroll) ranges[at].startContainer.parentElement?.scrollIntoView({ block: 'center' });
    } catch { /* the text moved under us */ }
  }
  function search(scroll = true) { try { hits = findAll(flatten(view().state.doc), input.value); } catch { hits = []; } at = Math.min(at, Math.max(0, hits.length - 1)); paint(scroll); }
  function step(d) { if (!hits.length) return; at = (at + d + hits.length) % hits.length; paint(true); }
  function close() { bar.hidden = true; clear(); }
  input.addEventListener('input', () => { at = 0; search(); });
  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
    if (e.key === 'Escape') { close(); view().focus(); }
  });
  return {
    open() { bar.hidden = false; input.focus(); input.select(); search(); },
    refresh() { if (!bar.hidden) search(false); },
    close,
    destroy() { close(); bar.remove(); },
  };
}

/** A menu of the page's headings; picking one scrolls to it. */
export function showOutline(anchor, view) {
  const heads = [];
  view.state.doc.descendants((node, pos) => { if (node.type.name === 'heading' && node.textContent.trim()) heads.push({ pos, level: node.attrs.level || 1, text: node.textContent.trim() }); });
  menu(anchor, heads.length ? [{ head: 'Outline' }, ...heads.map(x => ({ label: `${'   '.repeat(x.level - 1)}${x.text}`, run: () => view.nodeDOM(x.pos)?.scrollIntoView({ block: 'start' }) }))]
    : [{ head: 'Outline' }, { label: 'No headings yet', disabled: true }]);
}

export function download(name, text, type = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  BLEEPS.download();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
