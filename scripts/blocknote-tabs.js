// Tabs: one box holding several tabs, each with its own blocks. Two "layout blocks": `tabs` holds only `tab`s, and a
// tab holds anything. Which tab is showing is saved with the block.
import { createElement as h, useState } from 'react';
import { createReactBlockSpec } from '@blocknote/react';

const fresh = block => ({ type: block.type, props: block.props, content: block.content, children: (block.children || []).map(fresh) }); // a copy with new ids
const newTab = n => ({ type: 'tab', props: { title: `Tab ${n}` }, children: [{ type: 'paragraph' }] });
export const TABS = { type: 'tabs', children: [newTab(1), newTab(2)] };

function Frame({ block, editor, slotRef }) {
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const tabs = block.children, active = Math.min(block.props.active, tabs.length - 1), tab = tabs[active];
  const show = i => { setMenu(false); editor.updateBlock(block.id, { props: { active: i } }); };
  const add = copy => {
    const at = copy ? active : tabs.length - 1;
    const [made] = editor.insertBlocks([copy ? fresh(copy) : newTab(tabs.length + 1)], tabs[at].id, 'after');
    show(at + 1);
    if (!copy && made?.children[0]) setTimeout(() => { editor.focus(); editor.setTextCursorPosition(made.children[0].id); }); // ready to type
  };
  const remove = () => {
    setMenu(false);
    if (tabs.length === 1) return editor.removeBlocks([block.id]);
    editor.removeBlocks([tab.id]); show(Math.max(0, active - 1));
  };
  const rename = value => { setRenaming(false); const title = value.trim(); if (title && title !== tab.props.title) editor.updateBlock(tab.id, { props: { title } }); };
  const button = (label, onClick, props = {}) => h('button', { type: 'button', onClick, ...props }, label);
  const own = `.bk-tabs[data-tabs="${block.id}"]`;
  return h('div', { className: 'bk-tabs', 'data-tabs': block.id },
    // Only the chosen tab's blocks are drawn.
    h('style', { contentEditable: false }, `${own} > [data-frame-slot] > div > *:not(:nth-child(${active + 1})) { display: none !important; }`),
    h('div', { className: 'bk-tabs-head', contentEditable: false, 'data-align': block.props.align },
      h('div', { className: 'bk-pills', role: 'tablist' },
        tabs.map((t, i) => h('span', { key: t.id, className: 'bk-pill', 'data-on': i === active },
          i === active && renaming
            ? h('input', { autoFocus: true, defaultValue: t.props.title, 'aria-label': 'Tab name', onBlur: e => rename(e.target.value), onKeyDown: e => { e.stopPropagation(); if (e.key === 'Enter') rename(e.target.value); if (e.key === 'Escape') setRenaming(false); } })
            : button(t.props.title, () => show(i), { role: 'tab', 'aria-selected': i === active, onDoubleClick: () => setRenaming(true), title: 'Double-click to rename' }),
          i === active && button('⋯', () => setMenu(!menu), { className: 'bk-more', 'aria-label': 'Tab options', 'aria-expanded': menu }))),
        button('+', () => add(), { className: 'bk-add', 'aria-label': 'Add a tab' }),
        menu && h('div', { className: 'bk-menu', onMouseLeave: () => setMenu(false) },
          button('Rename', () => { setMenu(false); setRenaming(true); }),
          button('Duplicate tab', () => add(tab)),
          button(tabs.length === 1 ? 'Delete tabs' : 'Delete tab', remove))),
      h('div', { className: 'bk-tabs-tools' },
        button(block.props.align === 'center' ? 'Align left' : 'Centre', () => editor.updateBlock(block.id, { props: { align: block.props.align === 'center' ? 'left' : 'center' } })),
        button('Duplicate', () => editor.insertBlocks([fresh(block)], block.id, 'after')),
        button('Delete', () => editor.removeBlocks([block.id])))),
    h('div', { ref: slotRef }));
}

export const tabsSpecs = {
  tabs: createReactBlockSpec(
    { type: 'tabs', propSchema: { active: { default: 0 }, align: { default: 'left', values: ['left', 'center'] } }, content: 'none', layoutOnly: true, children: { allow: ['tab'], min: 1, dissolve: false } },
    { renderFrame: Frame },
  )(),
  tab: createReactBlockSpec(
    { type: 'tab', propSchema: { title: { default: 'Tab' } }, content: 'none', layoutOnly: true, placeable: 'namedOnly', children: { allow: 'blocks' } },
    { renderFrame: ({ slotRef }) => h('div', { className: 'bk-tab' }, h('div', { ref: slotRef })) },
  )(),
};
