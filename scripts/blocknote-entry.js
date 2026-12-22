// The source of web/vendor/blocknote/: BlockNote wrapped in one function, so no React reaches the app's own code.
// Bundled by scripts/vendor-blocknote.js. Columns, AI and the exporters are GPL or paid packages and are not used.
import { createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BlockNoteSchema, defaultBlockSpecs, defaultStyleSpecs } from '@blocknote/core';
import { insertOrUpdateBlockForSlashMenu, filterSuggestionItems } from '@blocknote/core/extensions';
import { useCreateBlockNote, createReactBlockSpec, FormattingToolbar, SuggestionMenuController, getDefaultReactSlashMenuItems } from '@blocknote/react';
import { BlockNoteView } from '@blocknote/mantine';
import { codeBlock, highlighting } from './blocknote-code.js';
import { styleSpecs, shortcuts, FormatMenu } from './blocknote-marks.js';
import { tabsSpecs, TABS } from './blocknote-tabs.js';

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
  ['Code', CODE], ['Tabs', TABS], ['Table', TABLE], ['Picture', { type: 'image' }], ['Checklist', { type: 'checkListItem' }],
  ['Panel', { type: 'panel' }], ['Divider', { type: 'divider' }],
];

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

function Editor({ initial, onChange, ready }) {
  const editor = useCreateBlockNote({ schema, initialContent: initial, uploadFile: readAsUrl, extensions: [highlighting(), shortcuts], tables: { splitCells: true, cellBackgroundColor: true, cellTextColor: true, headers: true } });
  ready(editor);
  const [seen] = useState(() => counts(editor));
  const button = (label, run) => h('button', { key: label, type: 'button', className: 'trial-tool', onMouseDown: e => e.preventDefault(), onClick: run }, label);
  return h(BlockNoteView, { editor, theme: 'light', formattingToolbar: false, slashMenu: false, emojiPicker: false, onChange: () => { fit(editor, seen); onChange?.(editor); } },
    h('div', { className: 'trial-bar' },
      h(FormattingToolbar),
      h(FormatMenu, { editor }),
      h('div', { className: 'trial-inserts' },
        ...INSERTS.map(([label, block]) => button(label, () => insert(editor, block))),
        button('Undo', () => editor.undo()), button('Redo', () => editor.redo()))),
    h(SuggestionMenuController, {
      triggerCharacter: '/',
      getItems: async q => {
        const items = getDefaultReactSlashMenuItems(editor).filter(i => i.key !== 'emoji');
        // Beside the other basic blocks: the menu's groups have to stay together.
        items.splice(items.findLastIndex(i => i.group === 'Basic blocks') + 1, 0,
          { title: 'Panel', group: 'Basic blocks', aliases: ['callout', 'warning', 'info'], subtext: 'A coloured box', icon: h('span', null, '⚠️'), onItemClick: () => insert(editor, { type: 'panel' }) },
          { title: 'Tabs', group: 'Basic blocks', aliases: ['tab'], subtext: 'Switch between several views', icon: h('span', null, '▭'), onItemClick: () => insert(editor, TABS) });
        return filterSuggestionItems(items, q);
      },
    }));
}

export function mount(el, { initial, onChange } = {}) {
  const root = createRoot(el);
  let editor;
  root.render(h(Editor, { initial, onChange, ready: e => { editor = e; } }));
  return { get editor() { return editor; }, destroy: () => root.unmount() };
}
