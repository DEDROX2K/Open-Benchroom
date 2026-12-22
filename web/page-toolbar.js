// The formatting bar above a page: text style, bold to link, lists, inserts, undo. Everything it makes is plain
// Markdown, so the file reads the same anywhere. (Underline, colour and alignment have no Markdown, so no buttons.)
import { h, icon, menu } from './ui.js';
import { CALLOUTS } from './callout.js';

const svg = d => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const UNDO = svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>');
const REDO = svg('<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>');
const STYLES = [['Normal text', 'paragraph'], ['Heading 1', 'heading', 1], ['Heading 2', 'heading', 2], ['Heading 3', 'heading', 3], ['Code block', 'code_block']];

/** opts: { view(), parse(markdown), addImage(file) -> url, addLink() } */
export function createToolbar({ view, parse, addImage, addLink }) {
  const schema = () => view().state.schema;
  const run = fn => { const v = view(); fn(v, v.state); v.focus(); update(); };

  // ---------- what each button does ----------
  const mark = name => run((v, s) => {
    const type = s.schema.marks[name], { from, to, empty, $from } = s.selection;
    if (!type) return;
    if (empty) v.dispatch(type.isInSet(s.storedMarks || $from.marks()) ? s.tr.removeStoredMark(type) : s.tr.addStoredMark(type.create()));
    else v.dispatch(s.doc.rangeHasMark(from, to, type) ? s.tr.removeMark(from, to, type) : s.tr.addMark(from, to, type.create()));
  });
  const style = (name, level) => run((v, s) => v.dispatch(s.tr.setBlockType(s.selection.from, s.selection.to, s.schema.nodes[name], level ? { level } : null).scrollIntoView()));
  const inside = name => { const { $from } = view().state.selection; for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === name) return d; return 0; };

  /** Turn the selected lines into a list (or a checklist), change the list's kind, or take them out of it. */
  const list = (kind, checked = null) => run((v, s) => {
    const { $from, $to } = s.selection, n = s.schema.nodes, d = inside('bullet_list') || inside('ordered_list');
    const Sel = s.selection.constructor;
    const put = (tr, at) => v.dispatch(tr.setSelection(Sel.near(tr.doc.resolve(Math.max(0, Math.min(at, tr.doc.content.size))))));
    if (d) {
      const node = $from.node(d), pos = $from.before(d), boxed = node.firstChild.attrs.checked != null;
      if (node.type.name === kind && boxed === (checked != null)) { // pressed again: back to plain lines
        const out = [];
        node.forEach(item => item.forEach(child => out.push(child)));
        return put(s.tr.replaceWith(pos, pos + node.nodeSize, out), s.selection.from - 2 - 2 * $from.index(d)); // the list and item around it are gone
      }
      const items = [];
      node.forEach(item => items.push(item.type.create({ ...item.attrs, checked, listType: kind === 'ordered_list' ? 'ordered' : 'bullet', label: kind === 'ordered_list' ? `${items.length + 1}.` : '•' }, item.content)));
      return put(s.tr.replaceWith(pos, pos + node.nodeSize, n[kind].create(null, items)), s.selection.from); // same shape, so the cursor stays put
    }
    const range = $from.blockRange($to);
    if (!range) return;
    const items = [];
    for (let i = range.startIndex; i < range.endIndex; i++) {
      const block = range.parent.child(i);
      items.push(n.list_item.create({ checked, listType: kind === 'ordered_list' ? 'ordered' : 'bullet', label: kind === 'ordered_list' ? `${items.length + 1}.` : '•' }, block.isTextblock ? n.paragraph.create(null, block.content) : block));
    }
    put(s.tr.replaceWith(range.start, range.end, n[kind].create(null, items)), s.selection.from + 2 + 2 * ($from.index(range.depth) - range.startIndex));
  });

  /** Put a block of Markdown after the one the cursor is in (in its place, if that one is empty). */
  const insert = md => run((v, s) => {
    const { $from } = s.selection, content = parse(md).content;
    const empty = $from.depth === 1 && $from.parent.type.name === 'paragraph' && !$from.parent.content.size;
    const at = empty ? $from.before() : $from.depth ? $from.after(1) : s.selection.to;
    const tr = empty ? s.tr.replaceWith(at, $from.after(), content) : s.tr.insert(at, content);
    const Sel = s.selection.constructor;
    v.dispatch(tr.setSelection(Sel.near(tr.doc.resolve(Math.min(at + 1, tr.doc.content.size)))).scrollIntoView());
  });

  const key = (k, shift = false) => run(v => {
    const e = new KeyboardEvent('keydown', { key: k, code: `Key${k.toUpperCase()}`, ctrlKey: true, shiftKey: shift });
    v.someProp('handleKeyDown', f => f(v, e));
  });

  const pick = h('input', { type: 'file', accept: 'image/*', hidden: true, on: { change: async () => {
    const file = pick.files[0];
    pick.value = '';
    if (file) try { insert(`![${file.name.replace(/[\[\]\n]/g, ' ')}](${await addImage(file)})`); } catch { /* said already */ }
  } } });

  // ---------- the bar ----------
  const btn = (title, html, onClick, cls = '') => h(`button.tb-btn${cls}`, { type: 'button', title, 'aria-label': title, html, on: { pointerdown: e => e.preventDefault(), click: onClick } });
  const sep = () => h('span.tb-sep');
  const styleLabel = h('span', 'Normal text');
  const styleBtn = h('button.tb-btn.tb-style', { type: 'button', 'aria-haspopup': 'menu', title: 'Text style', on: { pointerdown: e => e.preventDefault(), click: () => menu(styleBtn, STYLES.map(([label, name, level]) => ({ label, run: () => style(name, level) }))).classList.add('pg-menu') } },
    styleLabel, h('span', { html: icon('chevron-down', 14) }));
  const toggles = {
    strong: btn('Bold (Ctrl+B)', 'B', () => mark('strong'), '.tb-b'),
    emphasis: btn('Italic (Ctrl+I)', 'I', () => mark('emphasis'), '.tb-i'),
    strike_through: btn('Strikethrough', 'S', () => mark('strike_through'), '.tb-s'),
    inlineCode: btn('Code', icon('hash', 16), () => mark('inlineCode')),
    bullet_list: btn('Bulleted list', icon('list', 16), () => list('bullet_list')),
    ordered_list: btn('Numbered list', '1.', () => list('ordered_list')),
    task: btn('Checklist', icon('checkbox', 16), () => list('bullet_list', false)),
  };
  const callBtn = btn('Panel: info, warning, success', icon('warn', 16), () => menu(callBtn, CALLOUTS.map(c => ({ label: c.name, run: () => insert(`> ${c.mark} ${c.hint}`) }))).classList.add('pg-menu'));
  const el = h('div.pg-tools', { role: 'toolbar', 'aria-label': 'Formatting' },
    styleBtn, sep(),
    toggles.strong, toggles.emphasis, toggles.strike_through, toggles.inlineCode, sep(),
    toggles.bullet_list, toggles.ordered_list, toggles.task, sep(),
    btn('Link the selected words', icon('link', 16), addLink),
    btn('Picture', icon('image', 16), () => pick.click()),
    btn('Table', icon('grid', 16), () => insert('| Column | Column |\n| --- | --- |\n|  |  |\n|  |  |')),
    callBtn,
    btn('Quote', '“', () => insert('> Quote'), '.tb-q'),
    btn('Divider', icon('minus', 16), () => insert('---')), sep(),
    btn('Undo (Ctrl+Z)', UNDO, () => key('z')),
    btn('Redo (Ctrl+Shift+Z)', REDO, () => key('z', true)), pick);

  /** Show what the cursor is in. */
  function update() {
    let s; try { s = view().state; } catch { return; }
    const { from, to, empty, $from } = s.selection;
    const on = name => { const t = schema().marks[name]; return !!t && (empty ? !!t.isInSet(s.storedMarks || $from.marks()) : s.doc.rangeHasMark(from, to, t)); };
    for (const name of ['strong', 'emphasis', 'strike_through', 'inlineCode']) toggles[name].setAttribute('aria-pressed', String(on(name)));
    const l = inside('bullet_list') || inside('ordered_list'), boxed = !!l && $from.node(l).firstChild.attrs.checked != null;
    toggles.bullet_list.setAttribute('aria-pressed', String(!!inside('bullet_list') && !boxed));
    toggles.ordered_list.setAttribute('aria-pressed', String(!!inside('ordered_list')));
    toggles.task.setAttribute('aria-pressed', String(boxed));
    const p = $from.parent;
    styleLabel.textContent = p.type.name === 'heading' ? `Heading ${p.attrs.level}` : p.type.name === 'code_block' ? 'Code block' : 'Normal text';
  }
  const onSel = () => { if (el.getClientRects().length) update(); };
  document.addEventListener('selectionchange', onSel);

  return { el, update, destroy() { document.removeEventListener('selectionchange', onSel); el.remove(); } };
}
