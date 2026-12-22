// Subscript and superscript, the shortcuts for them and for code, and the "Format" menu that lists every text style.
import { createElement as h, useState } from 'react';
import { createReactStyleSpec } from '@blocknote/react';
import { createExtension } from '@blocknote/core';

const mark = (type, tag) => createReactStyleSpec({ type, propSchema: 'boolean' }, { render: ({ contentRef }) => h(tag, { ref: contentRef }) });
export const styleSpecs = { subscript: mark('subscript', 'sub'), superscript: mark('superscript', 'sup') };

// Text cannot be both above and below the line, so choosing one drops the other.
export function toggle(editor, style) {
  const other = style === 'subscript' ? 'superscript' : style === 'superscript' ? 'subscript' : null;
  if (other && editor.getActiveStyles()[other]) editor.removeStyles({ [other]: true });
  editor.toggleStyles({ [style]: true });
  return true;
}

export const shortcuts = createExtension({
  key: 'benchroom-marks',
  keyboardShortcuts: {
    'Mod-Shift-m': ({ editor }) => toggle(editor, 'code'),
    'Mod-Shift-,': ({ editor }) => toggle(editor, 'subscript'),
    'Mod-Shift-.': ({ editor }) => toggle(editor, 'superscript'),
  },
});

const STYLES = [
  ['bold', 'Bold', 'Ctrl+B', h('b', null, 'B')], ['italic', 'Italic', 'Ctrl+I', h('i', null, 'I')], ['underline', 'Underline', 'Ctrl+U', h('u', null, 'U')],
  ['strike', 'Strikethrough', 'Ctrl+Shift+S', h('s', null, 'S')], ['code', 'Code', 'Ctrl+Shift+M', '</>'],
  ['subscript', 'Subscript', 'Ctrl+Shift+,', h('span', null, 'X', h('sub', null, '1'))], ['superscript', 'Superscript', 'Ctrl+Shift+.', h('span', null, 'X', h('sup', null, '1'))],
];

export function FormatMenu({ editor, icon }) {
  const [open, setOpen] = useState(false);
  const on = open ? editor.getActiveStyles() : {};
  const keep = e => e.preventDefault(); // the text stays selected while the menu is used
  return h('div', { className: 'bk-format', onMouseDown: keep, onBlur: e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); } },
    h('button', { type: 'button', className: 'trial-tool', 'aria-expanded': open, title: 'Format', 'aria-label': 'Format', onClick: e => { e.currentTarget.focus(); setOpen(!open); } },
      icon ? h('span', { dangerouslySetInnerHTML: { __html: icon } }) : 'Format', h('span', null, '▾')),
    open && h('div', { className: 'bk-menu', role: 'menu' }, STYLES.map(([style, name, keys, icon]) =>
      h('button', { key: style, type: 'button', role: 'menuitemcheckbox', 'aria-checked': !!on[style], onClick: () => { toggle(editor, style); setOpen(false); editor.focus(); } },
        h('span', { className: 'bk-ico' }, icon), h('span', { className: 'bk-name' }, name), h('kbd', null, keys)))));
}
