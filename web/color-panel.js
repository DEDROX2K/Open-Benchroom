// The colour panel under the "A" in the Pages toolbar: text colour, highlight colour, remove highlight.
// The editor stores a colour as its hex value; the rules that paint it are added here.
import { h, icon, vanish } from './ui.js';
import { theme } from './theme.js';
import { HUES, TEXT, MARK, darkInk, darkMark, colourRules } from './ink-colours.js';

const DEFAULT = TEXT[0][0];
const NAMES = [n => (n ? `Dark ${HUES[n].toLowerCase()}` : 'Black'), n => (n ? HUES[n] : 'Grey'), n => (n ? `Light ${HUES[n].toLowerCase()}` : 'White')];

// written again when the theme changes; theme.js leaves this sheet alone (data-theme-own)
const paint = document.createElement('style');
paint.dataset.themeOwn = '';
const repaint = () => { paint.textContent = colourRules(theme() === 'dark'); };
repaint();
document.head.append(paint);
addEventListener('benchroom:theme', repaint);

export function pickColor(anchor, editor) {
  const open = document.querySelector('.clr:not([data-closing])');
  if (open) return vanish(open); // the button again closes it
  const on = editor.getActiveStyles(), ink = on.textColor || DEFAULT;
  function close() { vanish(el); removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onDown, true); removeEventListener('hashchange', close); }
  function set(key, value) {
    close();
    if (value) editor.addStyles({ [key]: value }); else editor.removeStyles({ [key]: on[key] || '' });
    editor.focus();
  }
  const dark = theme() === 'dark'; // the swatches show what the page will
  const swatch = (color, name, chosen, run, kid) => h('button.clr-sw', { type: 'button', title: name, 'aria-label': name, 'aria-pressed': String(chosen), style: { background: color }, on: { click: run } }, kid);
  const el = h('div.clr', { role: 'dialog', 'aria-label': 'Colours', on: { pointerdown: e => e.preventDefault() } },
    h('b', 'Text color'),
    h('div.clr-grid', TEXT.flatMap((row, r) => row.map((c, i) => swatch(dark ? darkInk(c) : c, NAMES[r](i), c === ink, () => set('textColor', c === DEFAULT ? '' : c),
      c === ink ? h(`span.clr-tick${r === 2 && !dark ? '.dark' : ''}`, { html: icon('check', 14) }) : null)))),
    h('b', 'Highlight color'),
    h('div.clr-grid', MARK.map((c, i) => swatch(dark ? darkMark(c) : c, i ? `${HUES[i]} highlight` : 'Grey highlight', on.backgroundColor === c, () => set('backgroundColor', c), h('span', 'A')))),
    h('button.clr-none', { type: 'button', on: { click: () => set('backgroundColor', '') } }, h('span', { html: icon('x', 14) }), 'Remove highlight'));
  const onKey = e => { if (!el.isConnected) return close(); if (e.key === 'Escape') { close(); e.preventDefault(); e.stopPropagation(); } };
  const onDown = e => { if (!el.contains(e.target) && !anchor.contains(e.target)) close(); };
  document.body.append(el);
  const box = anchor.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, box.left))}px`;
  const floor = window.visualViewport?.height || innerHeight;
  el.style.top = `${box.bottom + 4 + el.offsetHeight > floor ? Math.max(8, box.top - el.offsetHeight - 4) : box.bottom + 4}px`;
  addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', onDown, true);
  addEventListener('hashchange', close);
}
