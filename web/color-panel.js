// The colour panel under the "A" in the Pages toolbar: text colour, highlight colour, remove highlight.
// The editor stores a colour as its hex value; the rules that paint it are added here.
import { h, icon, vanish } from './ui.js';

const HUES = ['Black', 'Blue', 'Teal', 'Green', 'Lime', 'Yellow', 'Orange', 'Red', 'Pink', 'Purple'];
const TEXT = [
  ['#292A2E', '#1558BC', '#206A83', '#216E4E', '#4C6B1F', '#7F5F01', '#9E4C00', '#AE2E24', '#943D73', '#803FA5'],
  ['#7D818A', '#357DE8', '#2898BD', '#22A06B', '#6A9A23', '#B38600', '#E06C00', '#C9372C', '#CD519D', '#AF59E1'],
  ['#FFFFFF', '#CFE1FD', '#C6EDFB', '#BAF3DB', '#D3F1A7', '#F5E989', '#FCE4A6', '#FFD5D2', '#FDD0EC', '#EED7FC'],
];
const MARK = ['#DDDEE1', ...TEXT[2].slice(1)];
const DEFAULT = TEXT[0][0];
const NAMES = [n => (n ? `Dark ${HUES[n].toLowerCase()}` : 'Black'), n => (n ? HUES[n] : 'Grey'), n => (n ? `Light ${HUES[n].toLowerCase()}` : 'White')];

const paint = document.createElement('style');
paint.textContent = [...TEXT.flat().map(c => `[data-style-type="textColor"][data-value="${c}"]{color:${c}}`), ...MARK.map(c => `[data-style-type="backgroundColor"][data-value="${c}"]{background-color:${c}}`)].join('');
document.head.append(paint);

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
  const swatch = (color, name, chosen, run, kid) => h('button.clr-sw', { type: 'button', title: name, 'aria-label': name, 'aria-pressed': String(chosen), style: { background: color }, on: { click: run } }, kid);
  const el = h('div.clr', { role: 'dialog', 'aria-label': 'Colours', on: { pointerdown: e => e.preventDefault() } },
    h('b', 'Text color'),
    h('div.clr-grid', TEXT.flatMap((row, r) => row.map((c, i) => swatch(c, NAMES[r](i), c === ink, () => set('textColor', c === DEFAULT ? '' : c),
      c === ink ? h(`span.clr-tick${r === 2 ? '.dark' : ''}`, { html: icon('check', 14) }) : null)))),
    h('b', 'Highlight color'),
    h('div.clr-grid', MARK.map((c, i) => swatch(c, i ? `${HUES[i]} highlight` : 'Grey highlight', on.backgroundColor === c, () => set('backgroundColor', c), h('span', 'A')))),
    h('button.clr-none', { type: 'button', on: { click: () => set('backgroundColor', '') } }, h('span', { html: icon('x', 14) }), 'Remove highlight'));
  const onKey = e => { if (!el.isConnected) return close(); if (e.key === 'Escape') { close(); e.preventDefault(); e.stopPropagation(); } };
  const onDown = e => { if (!el.contains(e.target) && !anchor.contains(e.target)) close(); };
  document.body.append(el);
  const box = anchor.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, box.left))}px`;
  el.style.top = `${box.bottom + 4}px`;
  addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', onDown, true);
  addEventListener('hashchange', close);
}
