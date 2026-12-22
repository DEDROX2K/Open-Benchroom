// #/styleguide: the design system on one page (tokens in ds.css, rules in docs/DESIGN-SYSTEM.md).
// Everything here uses the real classes, so if it looks wrong here it is wrong everywhere.
import { h, icon } from './ui.js';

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
