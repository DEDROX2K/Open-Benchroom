// #/styleguide: the design system on one page (tokens in ds.css, rules in docs/DESIGN-SYSTEM.md).
// Everything here uses the real classes, so if it looks wrong here it is wrong everywhere.
import { h, icon, toast } from './ui.js';

// Every icon in the pack, to paste into Figma: plain black SVG, each layer named after its icon.
function iconSection(sec, row) {
  const picked = new Set();
  let ALL = {}, names = [], shown = [], tiles = [], size = 14;
  const open = (w, hgt) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hgt}" viewBox="0 0 ${w} ${hgt}" fill="#000">`;
  // the paths are drawn on a 14 px box
  const shape = name => `<path d="${ALL[name]}" transform="scale(${size / 14})"/>`;
  const figma = list => {
    if (list.length === 1) return `${open(size, size)}<g id="${list[0]}">${shape(list[0])}</g></svg>`;
    // several: a sheet with one icon of space between, each kept at full size by an unpainted square
    const step = size * 2, cols = Math.min(24, Math.ceil(Math.sqrt(list.length))), w = Math.min(cols, list.length) * step - size, hgt = Math.ceil(list.length / cols) * step - size;
    return open(w, hgt) + list.map((name, i) =>
      `<g id="${name}" transform="translate(${i % cols * step} ${Math.floor(i / cols) * step})"><rect width="${size}" height="${size}" fill="none"/>${shape(name)}</g>`).join('') + '</svg>';
  };
  const copy = list => navigator.clipboard.writeText(figma(list)).then(
    () => toast(`Copied ${list.length === 1 ? list[0] : `${list.length} icons`}. Paste in Figma.`), () => toast('Copying is blocked in this browser.'));
  const pick = (name, e) => {
    const add = e.ctrlKey || e.metaKey || e.shiftKey, off = picked.has(name) && add;
    if (!add) picked.clear();
    if (off) picked.delete(name); else picked.add(name);
    tiles.forEach((t, i) => { const on = picked.has(names[i]); t.classList.toggle('on', on); t.setAttribute('aria-pressed', String(on)); });
    if (picked.size) copy([...picked]);
  };
  const grid = h('div.dsg-icons');
  const all = h('button.ds-btn.sm.outline', { type: 'button', on: { click: () => { if (shown.length) copy(shown); } } }, 'Copy all');
  const find = h('input.field', { type: 'search', placeholder: 'Search icons', 'aria-label': 'Search icons', style: 'width:200px' });
  const filter = () => {
    const q = find.value.trim().toLowerCase().replace(/\s+/g, '-');
    shown = names.filter((name, i) => { const hit = name.includes(q); tiles[i].hidden = !hit; return hit; });
    all.textContent = `Copy all ${shown.length}`;
  };
  find.addEventListener('input', filter);
  // the drawings are loaded only when this page is opened
  import('./icons-all.js').then(m => {
    ALL = m.ALL_ICONS; names = Object.keys(ALL);
    tiles = names.map(name => h('button.ds-icon-btn', { type: 'button', title: name, 'aria-label': name, 'aria-pressed': 'false', on: { click: e => pick(name, e) },
      html: `<svg width="21" height="21" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><path d="${ALL[name]}"/></svg>` }));
    grid.append(...tiles);
    filter();
  }, () => grid.append('The icons didn’t load.'));
  const sizes = [14, 21, 28].map(n => h('button.ds-btn.sm' + (n === size ? '.primary' : ''), { type: 'button', on: { click: () => { size = n; sizes.forEach(b => b.classList.toggle('primary', b.textContent === `${n}px`)); } } }, `${n}px`));
  return sec('Icons',
    h('p', 'Click to copy, then paste in Figma. Ctrl or Shift + click to copy several.'),
    row(find, ...sizes, all),
    grid);
}

const RADII = [['--ds-r1', '3px', 'chips, checkboxes, keys, buttons'], ['--ds-r2', '4px', 'cards, menus, windows, popups'], ['0', '0', 'full-bleed bars and cells'], ['50%', 'circle', 'dots and avatars only']];
const HEIGHTS = [['sm', 28, 'dense rows, chips, menus'], ['md', 36, 'the default control'], ['lg', 44, 'primary action, phone']];
const TYPE = [['xs', 11, 'captions, keys'], ['sm', 12, 'small controls, meta'], ['md', 14, 'body and controls'], ['lg', 16, 'lead text'], ['xl', 20, 'section titles'], ['2xl', 28, 'screen titles']];
const SPACE = [['s1', 4], ['s2', 8], ['s3', 12], ['s4', 16], ['s5', 24], ['s6', 32]];
const COLOURS = [['accent', '--ds-accent'], ['ink', '--ds-ink'], ['ink-2', '--ds-ink-2'], ['surface', '--ds-surface'], ['surface-hi', '--ds-surface-hi'], ['surface-lo', '--ds-surface-lo'], ['line', '--ds-line'], ['danger', '--ds-danger']];

export function renderStyleguide(root) {
  const sec = (title, ...kids) => h('section.dsg-sec', h('h2', title), ...kids);
  const row = (...kids) => h('div.dsg-row', ...kids);
  const cap = t => h('span.dsg-cap', t);
  const demoCheck = (on, label) => h('label.dsg-opt', h('input', { type: 'checkbox', checked: on }), label);
  root.append(h('div.screen', { style: 'overflow:auto' }, h('div.dsg',
    h('h1', 'Design system'),
    h('p.dsg-lede', 'Sharp corners (3px, 4px), three control heights, six type sizes, a 4px grid, choppy steps(3) motion. Tokens live in ds.css; the rules in docs/DESIGN-SYSTEM.md.'),

    iconSection(sec, row),

    sec('Corners', row(...RADII.map(([v, n, use]) => h('div.dsg-card', h('div.dsg-box', { style: `border-radius:${v === '0' ? '0' : v === '50%' ? '50%' : `var(${v})`}` }), h('b', n), cap(use))))),

    sec('Control heights', row(...HEIGHTS.map(([k, px, use]) => h('div.dsg-card', h('button.ds-btn' + (k === 'sm' ? '.sm' : k === 'lg' ? '.lg' : ''), 'Button'), h('b', `${k} · ${px}px`), cap(use))))),

    sec('Buttons',
      row(h('button.ds-btn', 'Default'), h('button.ds-btn.primary', 'Primary'), h('button.ds-btn.outline', 'Outline'), h('button.ds-btn.ghost', 'Ghost'), h('button.ds-btn.danger', 'Danger'), h('button.ds-btn', { disabled: true }, 'Disabled')),
      row(h('button.ds-btn.sm', 'Small'), h('button.ds-btn.sm.primary', 'Small primary'), h('button.ds-btn.lg.primary', 'Large primary'),
        h('button.ds-icon-btn', { 'aria-label': 'Add', html: icon('plus', 20) }), h('button.ds-icon-btn.on', { 'aria-label': 'On', html: icon('star', 20) }), h('button.ds-icon-btn.sm', { 'aria-label': 'More', html: icon('more', 20) }),
        h('button.ds-btn', { html: icon('filter', 16) + '<span>With icon</span>' }))),

    sec('Checkbox, radio, switch-like choices',
      row(demoCheck(false, 'Unchecked'), demoCheck(true, 'Checked'), h('label.dsg-opt', h('input', { type: 'radio', name: 'dsg', checked: true }), 'Radio on'), h('label.dsg-opt', h('input', { type: 'radio', name: 'dsg' }), 'Radio off'))),

    sec('Fields',
      row(h('input.field', { placeholder: 'Text field', style: 'width:200px' }), h('input.field', { type: 'number', value: 20, style: 'width:96px' }), h('input', { type: 'range', value: 40, style: 'width:160px' }), h('input', { type: 'color', value: '#000DC0' }))),

    sec('Chips, keys, menu',
      row(h('span.ds-chip', 'Chip'), h('span.ds-chip.on', 'Selected'), h('span.ds-key', 'Ctrl K'), h('kbd', 'Esc')),
      h('div.ds-menu', { style: 'width:200px' }, h('button', 'Rename'), h('button', 'Duplicate'), h('button', 'Delete'))),

    sec('Type', ...TYPE.map(([k, px, use]) => h('div.dsg-type', h('span', { style: `font-size:${px}px` }, 'The quick brown fox 0123'), cap(`${k} · ${px}px · ${use}`)))),

    sec('Spacing (4px grid)', row(...SPACE.map(([k, px]) => h('div.dsg-card', h('div', { style: `width:${px}px;height:${px}px;background:var(--ds-accent)` }), cap(`${k} · ${px}px`))))),

    sec('Colour roles', row(...COLOURS.map(([n, v]) => h('div.dsg-card', h('div.dsg-sw', { style: `background:var(${v})` }), h('b', n), cap(v))))),

    sec('Motion', h('p', 'Every transition and animation is steps(3, end): three hard frames, like an old machine. No eases, springs or tweens (exceptions: priority-badge gears, row drag).'), row(h('button.ds-btn.dsg-hop', 'Hover me')))
  )));
  return () => {};
}
