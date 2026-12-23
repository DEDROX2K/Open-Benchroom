// The source of web/vendor/blocknote/: BlockNote wrapped in one function, so no React reaches the app's own code.
// Bundled by scripts/vendor-blocknote.js. Columns, AI and the exporters are GPL or paid packages and are not used.
import { createElement as h, useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { BlockNoteEditor } from '@blocknote/core';
import { en } from '@blocknote/core/locales';
import { SuggestionMenu } from '@blocknote/core/extensions';
import { BlockNoteSchema, defaultBlockSpecs, defaultStyleSpecs } from '@blocknote/core';
import { insertOrUpdateBlockForSlashMenu, filterSuggestionItems } from '@blocknote/core/extensions';
import { useCreateBlockNote, createReactBlockSpec, FormattingToolbar, getFormattingToolbarItems, SuggestionMenuController, SideMenuController, getDefaultReactSlashMenuItems } from '@blocknote/react';
import { BlockNoteView } from '@blocknote/mantine';
import { codeBlock, highlighting, codeIcons } from './blocknote-code.js';
import { styleSpecs, shortcuts, FormatMenu } from './blocknote-marks.js';
import { tabsSpecs, TABS, tabIcons } from './blocknote-tabs.js';

const PANELS = { info: 'ℹ️', warning: '⚠️', success: '✅' };
const NEXT = { info: 'warning', warning: 'success', success: 'info' };

// A coloured panel: click its icon to change the kind. In plain Markdown it becomes a line starting with that icon.
const Panel = createReactBlockSpec(
  { type: 'panel', propSchema: { kind: { default: 'warning', values: ['info', 'warning', 'success'] } }, content: 'inline' },
  {
    render: ({ block, editor, contentRef }) => h('div', { className: 'bk-panel', 'data-kind': block.props.kind },
      h('button', { type: 'button', className: 'bk-panel-icon', contentEditable: false, title: 'Change the panel colour', 'aria-label': 'Change the panel colour',
        onClick: () => editor.updateBlock(block, { props: { kind: NEXT[block.props.kind] } }) }, PANELS[block.props.kind]),
      h('div', { className: 'bk-panel-text', ref: contentRef })),
    toExternalHTML: ({ block, contentRef }) => h('p', null, PANELS[block.props.kind] + ' ', h('span', { ref: contentRef })),
  },
);

const { audio, video, file, ...blocks } = defaultBlockSpecs;
const schema = BlockNoteSchema.create({ blockSpecs: { ...blocks, codeBlock: codeBlock(), panel: Panel(), ...tabsSpecs }, styleSpecs: { ...defaultStyleSpecs, ...styleSpecs } });

const readAsUrl = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });

// Put a block where the cursor is: on an empty line it takes the line's place, otherwise it goes underneath.
const insert = (editor, block) => { editor.focus(); return insertOrUpdateBlockForSlashMenu(editor, block); };
const TABLE = { type: 'table', content: { type: 'tableContent', headerRows: 1, columnWidths: [250, 250, 250], rows: [{ cells: ['', '', ''] }, { cells: ['', '', ''] }, { cells: ['', '', ''] }] } };
const CODE = { type: 'codeBlock' };
const INSERTS = [
  ['Code block', 'block-code', CODE], ['Tabs', 'block-tabs', TABS], ['Table', 'block-table', TABLE], ['Picture', 'image', { type: 'image' }], ['Checklist', 'checklist', { type: 'checkListItem' }],
  ['Panel', 'block-panel', { type: 'panel' }], ['Divider', 'block-divider', { type: 'divider' }],
];

// A table of the size picked in the grid, its columns sharing the page's width.
function sized(editor, cols, rows) {
  const room = (editor.domElement?.querySelector('.bn-block-outer')?.clientWidth || 720) - 24;
  const width = Math.max(60, Math.min(250, Math.floor(room / cols)));
  return { type: 'table', content: { type: 'tableContent', headerRows: 1, columnWidths: Array(cols).fill(width), rows: Array.from({ length: rows }, () => ({ cells: Array(cols).fill('') })) } };
}

// A table that gains a column is squeezed back to the page's width instead of running off the side.
const tables = list => list.flatMap(b => [...(b.type === 'table' ? [b] : []), ...tables(b.children || [])]);
const counts = editor => new Map(tables(editor.document).map(b => [b.id, b.content.columnWidths.length]));
function fit(editor, seen) {
  const room = (editor.domElement?.querySelector('.bn-block-outer')?.clientWidth || 0) - 24;
  for (const block of tables(editor.document)) {
    const widths = block.content.columnWidths, before = seen.get(block.id);
    seen.set(block.id, widths.length);
    const total = widths.reduce((sum, w) => sum + (w || 120), 0);
    if (before === undefined || widths.length <= before || room <= 0 || total <= room) continue;
    const columnWidths = widths.map(w => Math.max(60, Math.floor((w || 120) * room / total)));
    queueMicrotask(() => editor.updateBlock(block.id, { type: 'table', content: { ...block.content, columnWidths } }));
  }
}

// The + and grip sit level with the middle of a block's first line, whatever its size. (The stock offsets assume the
// stock heading sizes.) Tabs are centred on their row of pills.
const firstLine = {
  name: 'firstLine',
  fn({ y, elements }) {
    const block = elements.reference.contextElement || elements.reference;
    const target = block.querySelector?.('.bk-pills') || block.querySelector?.('.bn-inline-content');
    if (!target) return { y: y + 12 }; // a picture or an empty file box
    const range = document.createRange();
    range.selectNodeContents(target);
    const line = (!target.matches('.bk-pills') && range.getClientRects()[0]) || target.getBoundingClientRect();
    return { y: y + line.top + line.height / 2 - elements.reference.getBoundingClientRect().top - elements.floating.offsetHeight / 2 };
  },
};

// Reading and writing Markdown without an editor on screen.
let headless = null;
const reader = () => (headless ||= BlockNoteEditor.create({ schema }));
export const parse = md => reader().tryParseMarkdownToBlocks(String(md ?? ''));
export const toMarkdown = blocks => reader().blocksToMarkdownLossy(blocks);

function Editor({ initial, onChange, ready, upload, resolve, barHost, placeholder, slashItems, icons = {}, pickTable, pickColor }) {
  tabIcons(icons);
  codeIcons(icons);
  const editor = useCreateBlockNote({ schema, initialContent: initial, uploadFile: upload || readAsUrl, resolveFileUrl: resolve,
    ...(placeholder ? { dictionary: { ...en, placeholders: { ...en.placeholders, emptyDocument: placeholder, default: placeholder } } } : {}), extensions: [highlighting(), shortcuts], tables: { splitCells: true, cellBackgroundColor: true, cellTextColor: true, headers: true } });
  ready(editor);
  useEffect(() => { ready(editor, true); }, []);
  const [seen] = useState(() => counts(editor));
  // An icon with the name as its hover text; the word itself when no icon was given.
  const button = (label, icon, run) => h('button', { key: label, type: 'button', className: 'trial-tool', title: label, 'aria-label': label, onMouseDown: e => e.preventDefault(), onClick: run,
    ...(icons[icon] ? { dangerouslySetInnerHTML: { __html: icons[icon] } } : { children: label }) });
  // Our own colour panel stands where the stock colour button was.
  const colour = h('button', { key: 'colour', type: 'button', className: 'trial-tool bk-colour', title: 'Text colour', 'aria-label': 'Text colour', onMouseDown: e => e.preventDefault(), onClick: e => pickColor(e.currentTarget, editor) }, h('span', null, 'A'));
  const bar = h('div', { className: 'trial-bar' },
      h(FormattingToolbar, null, ...getFormattingToolbarItems().map(item => (pickColor && item.key === 'colorStyleButton' ? colour : item))),
      h(FormatMenu, { editor, icon: icons.format }),
      h('div', { className: 'trial-inserts' },
        ...INSERTS.map(([label, icon, block]) => button(label, icon, block === TABLE && pickTable
          ? e => pickTable(e.currentTarget, (cols, rows) => insert(editor, sized(editor, cols, rows)))
          : () => insert(editor, block))),
        button('Undo', 'undo', () => editor.undo()), button('Redo', 'redo', () => editor.redo())));
  return h(BlockNoteView, { editor, theme: 'light', formattingToolbar: false, sideMenu: false, slashMenu: false, emojiPicker: false, onChange: () => { fit(editor, seen); onChange?.(editor); } },
    barHost ? createPortal(bar, barHost) : bar,
    h(SideMenuController, { floatingUIOptions: { useFloatingOptions: { middleware: [firstLine] } } }),
    h(SuggestionMenuController, {
      triggerCharacter: '/',
      getItems: async q => {
        // "/ " followed by words is a question for the model (ask-line.js), not a search for a block.
        if (q.startsWith(' ')) { queueMicrotask(() => editor.getExtension(SuggestionMenu).closeMenu()); return []; }
        const items = getDefaultReactSlashMenuItems(editor).filter(i => i.key !== 'emoji');
        // Beside the other basic blocks: the menu's groups have to stay together.
        items.splice(items.findLastIndex(i => i.group === 'Basic blocks') + 1, 0,
          { title: 'Panel', group: 'Basic blocks', aliases: ['callout', 'warning', 'info'], subtext: 'A coloured box', icon: h('span', null, '⚠️'), onItemClick: () => insert(editor, { type: 'panel' }) },
          { title: 'Tabs', group: 'Basic blocks', aliases: ['tab'], subtext: 'Switch between several views', icon: h('span', null, '▭'), onItemClick: () => insert(editor, TABS) });
        for (const item of slashItems || []) items.push({ group: 'AI', icon: h('span', null, '✦'), ...item });
        return filterSuggestionItems(items, q);
      },
    }));
}

export function mount(el, options = {}) {
  const root = createRoot(el);
  let editor, mounted;
  const ready = new Promise(done => { mounted = done; });
  root.render(h(Editor, { ...options, ready: (e, shown) => { editor = e; if (shown) mounted(e); } }));
  return { ready, get editor() { return editor; }, destroy: () => root.unmount() };
}
