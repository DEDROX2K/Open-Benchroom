// Links in the writing box, the Confluence way (user, 2026-12-28): a pasted link sits inline as a small box with the
// page's name; press it to show it as the address, inline or as a card, or to open or remove it.
// How a link is shown travels with the writing as an invisible mark at the end of its words, so it survives Markdown.
import { menu, toast, icon } from './ui.js';
import { preview } from './linkpreview.js';
import { play } from './sound.js';
import { INLINE, CARD, isLink, shortLabel, bare } from './link-model.js';

const q = s => s.replace(/["\\]/g, '\\$&');
// the app's own link drawing, for a page with no icon of its own (or none that could be read)
const linkMask = () => `url("data:image/svg+xml,${encodeURIComponent(icon('link', 14).replace(/^<svg(?![^>]*xmlns)/, '<svg xmlns="http://www.w3.org/2000/svg"'))}")`;

/** Watch the editor inside `mount`. Returns { destroy() }. */
export function mountLinks(mount, editor) {
  const view = () => editor.prosemirrorView;
  const style = document.createElement('style');
  document.head.append(style);
  const icons = new Map(); // href -> the page's own icon, once it has been read
  let frame = 0;

  // The box is drawn by rules that name each address: the editor redraws its own elements, so none of them is touched.
  let picked = null; // the link just pressed, while its menu is open
  // selected: pressed, or the cursor or your selection is on it
  const chosen = () => {
    const on = new Set(picked ? [picked] : []), v = view();
    if (!v.hasFocus()) return on;
    const { from, to, empty, $from } = v.state.selection;
    const take = marks => marks.forEach(m => { if (m.type.name === 'link') on.add(m.attrs.href); });
    if (empty) take($from.marks()); else v.state.doc.nodesBetween(from, to, n => take(n.marks));
    return on;
  };
  const paint = () => {
    frame = 0;
    const on = chosen();
    const chips = new Set([...mount.querySelectorAll('.bn-editor a[href]')].filter(a => a.textContent.includes(INLINE) || a.textContent.includes(CARD)).map(a => a.getAttribute('href')));
    const at = href => `.doc-editor .bn-editor a[href="${q(href)}"]`;
    const css = [...chips].map(href => {
      if (!icons.has(href)) { icons.set(href, ''); preview(href).then(p => { if (p?.icon) { icons.set(href, p.icon); soon(); } }); }
      const own = icons.get(href);
      return `${at(href)} { display: inline-block; max-width: 100%; padding: 0 6px; border: 1px solid #D5D5DA; border-radius: 4px; background: #fff; text-decoration: none; line-height: 1.5; vertical-align: bottom; cursor: var(--cur-pointer, pointer); }${on.has(href) ? `
${at(href)} { border-color: #06705A; background: #E3F7F2; box-shadow: 0 0 0 1px #06705A; }` : ''}
${at(href)}::before { content: ''; display: inline-block; width: 14px; height: 14px; margin-right: 6px; vertical-align: -2px; ${own ? `background: url("${q(own)}") center / contain no-repeat;` : `background: currentColor; -webkit-mask: ${linkMask()} center / 14px no-repeat; mask: ${linkMask()} center / 14px no-repeat;`} }`;
    }).join('\n');
    if (style.textContent !== css) style.textContent = css;
  };
  let gone = false; // a page's icon can arrive after the writing box has closed
  const soon = () => { if (!gone) frame ||= requestAnimationFrame(paint); };
  const watch = new MutationObserver(soon);
  watch.observe(mount, { subtree: true, childList: true, characterData: true });
  soon();
  const unpick = () => { if (picked) { picked = null; soon(); } };
  document.addEventListener('selectionchange', soon);

  /** Every run of text that is a link to `href`: [{ from, to, text, marks }]. */
  const runs = href => {
    const found = [];
    view().state.doc.descendants((node, pos) => {
      if (!node.isText || !node.marks.some(m => m.type.name === 'link' && m.attrs.href === href)) return;
      const last = found[found.length - 1];
      if (last?.to === pos) { last.to += node.nodeSize; last.text += node.text; }
      else found.push({ from: pos, to: pos + node.nodeSize, text: node.text, marks: node.marks });
    });
    return found;
  };
  const rewrite = (run, text) => view().dispatch(view().state.tr.replaceWith(run.from, run.to, view().state.schema.text(text, run.marks)));

  // A page's name is read after the link is already there; it replaces the stand-in only if nobody has typed over it.
  const name = async (href, mark) => {
    const stand = shortLabel(href) + mark, title = (await preview(href))?.title;
    const run = title && runs(href).find(r => r.text === stand);
    if (run) rewrite(run, bare(title) + mark);
  };

  const show = (href, run, how) => {
    const words = bare(run.text) === href ? '' : bare(run.text);
    if (how === 'url') return rewrite(run, href);
    const mark = how === 'card' ? CARD : INLINE;
    rewrite(run, (words || shortLabel(href)) + mark);
    if (!words) name(href, mark);
  };

  const onPaste = e => {
    const text = e.clipboardData?.getData('text/plain')?.trim() || '';
    if (!isLink(text)) return;
    const v = view(), { from, to, $from } = v.state.selection;
    if (from !== to || !$from.parent.inlineContent || $from.parent.type.spec.code) return; // on chosen words it makes them the link
    e.preventDefault(); e.stopPropagation();
    const link = v.state.schema.marks.link.create({ href: text });
    v.dispatch(v.state.tr.replaceSelectionWith(v.state.schema.text(shortLabel(text) + INLINE, [link]), false).scrollIntoView());
    name(text, INLINE);
  };

  const linkAt = e => { const a = e.target.closest?.('.bn-editor a[href]'); return a && isLink(a.getAttribute('href')) && view().editable ? a : null; };
  const onDown = e => { if (e.button === 0 && !e.shiftKey && linkAt(e)) { e.preventDefault(); e.stopPropagation(); } };
  const onClick = e => {
    const a = linkAt(e); if (!a) return;
    e.preventDefault(); e.stopPropagation();
    if (e.ctrlKey || e.metaKey) return void window.open(a.href, '_blank', 'noopener');
    const href = a.getAttribute('href'), pos = view().posAtDOM(a, 0);
    const run = runs(href).find(r => pos >= r.from && pos <= r.to); if (!run) return;
    const now = run.text.includes(CARD) ? 'card' : run.text.includes(INLINE) ? 'inline' : 'url';
    const as = (how, label) => ({ label: label + (how === now ? '  ✓' : ''), run: () => show(href, run, how) });
    picked = href; soon(); play('select');
    menu(a, [
      { label: 'Open link', icon: 'link', run: () => window.open(href, '_blank', 'noopener') },
      { label: 'Copy link', icon: 'copy', run: () => navigator.clipboard.writeText(href).then(() => toast('Link copied')) },
      '-', { head: 'Show as' }, as('url', 'URL'), as('inline', 'Inline'), as('card', 'Card'), '-',
      { label: 'Remove link', icon: 'trash', danger: true, run: () => rewrite({ ...run, marks: run.marks.filter(m => m.type.name !== 'link') }, bare(run.text)) },
    ]);
  };
  // the menu closes by a press or Escape elsewhere: the link lets go then
  addEventListener('pointerdown', unpick, true);
  const onEscape = e => { if (e.key === 'Escape') unpick(); };
  addEventListener('keydown', onEscape, true);
  mount.addEventListener('paste', onPaste, true);
  mount.addEventListener('mousedown', onDown, true);
  mount.addEventListener('click', onClick, true);
  return { destroy() { gone = true; document.removeEventListener('selectionchange', soon); removeEventListener('pointerdown', unpick, true); removeEventListener('keydown', onEscape, true); watch.disconnect(); cancelAnimationFrame(frame); style.remove(); mount.removeEventListener('paste', onPaste, true); mount.removeEventListener('mousedown', onDown, true); mount.removeEventListener('click', onClick, true); } };
}
