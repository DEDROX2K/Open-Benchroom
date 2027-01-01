// The first screen's buttons (user, 2026-12-27): a square that opens into more buttons, the way a game opens an item.
// Three shapes: a list, a strip of tiles, and two columns round the square. Everything is swapped whole, a frame at a
// time (80ms), and closing is opening played backwards. Styles in openers.css.
import { h, icon } from './kit/ui.js';
import { still } from './kit/game.js';
import { tune } from './kit/sound.js';
import { BLEEPS } from './kit/bleeps.js';

const APP = 'https://open-benchroom.pages.dev';
const MENUS = [
  { shape: 'list', title: 'Start', name: 'Start here', rows: [
    { text: 'Open app', icon: 'right', href: APP },
    { text: 'Android app', icon: 'download', href: 'Benchroom.apk', data: { download: 'Benchroom.apk' } },
    { text: 'Windows app', icon: 'download', href: 'https://github.com/DEDROX2K/Open-Benchroom/releases/download/v0.3.0/Benchroom-0.3.0-win-x64.zip' },
    { text: 'Set up', icon: 'settings', href: '#setup' },
  ] },
  { shape: 'strip', title: 'Workbench', name: 'What is inside', rows: [
    { text: 'Pages', icon: 'file', href: '#pages' }, { text: 'Tasks', icon: 'list', href: '#tasks' }, { text: 'Board', icon: 'canvas', href: '#board' },
  ] },
  { shape: 'frame', title: 'About you', name: 'About you and this place', rows: [
    { text: 'Blindspot', icon: 'compass', href: '#blindspot' }, { text: 'Your files', icon: 'folder', href: '#yours' },
    { text: 'The feel', icon: 'sparkles', href: '#feel' }, { text: 'Questions', icon: 'ask', href: '#faq' },
  ] },
];

const wait = () => new Promise(done => setTimeout(done, still() ? 0 : 80));

function opener(menu, opening) {
  const list = menu.rows.map(({ text, icon: pic, href, data }) => h(href ? 'a.op-row' : 'button.op-row', { ...(href ? { href } : { type: 'button' }), ...data },
    h('span.op-plus', { 'aria-hidden': 'true' }, '+'), h('span.op-text', h('span.op-pic', { 'aria-hidden': 'true', html: icon(pic, 14) }), h('span', text))));
  const shut = h('button.op-x', { type: 'button', 'aria-label': `Close ${menu.title}`, html: icon('x', 14), on: { click: () => close() } });
  const head = h('div.op-head', h('span', menu.title), shut);
  const tag = h('span.op-tag', { 'aria-hidden': 'true' }, `x${menu.rows.length}`);
  const glyph = h('span.op-glyph', { 'aria-hidden': 'true' }, [...'101010001'].map(on => h('i' + (on === '1' ? '.on' : ''))));
  const code = menu.shape === 'frame' ? h('span.op-code', { 'aria-hidden': 'true' }) : null;
  const dot = h('button.op-dot', { type: 'button', 'aria-label': menu.name, 'aria-expanded': 'false', on: { click: () => (open ? close() : grow()) } },
    h('i'), h('span.op-ticks', { 'aria-hidden': 'true' }, h('b'), h('b')));
  const label = h('span.op-label', { 'aria-hidden': 'true' }, menu.name);
  const panel = h('div.op-panel', { role: 'group', 'aria-label': menu.title }, list);
  const el = h(`div.op.${menu.shape}`, h('div.op-box', tag, head, dot, glyph, panel, code), label);

  let open = false, run = 0;
  // what arrives, in order: the box grows, its head, its marks, then each row a frame after the last
  const set = (row, f) => { row.dataset.f = f; };
  async function grow() {
    if (open) return;
    open = true; const mine = ++run;
    opening(api);
    dot.setAttribute('aria-expanded', 'true');
    tune('Menu blooms');
    const step = async cls => { if (mine !== run) return false; if (cls) el.classList.add(cls); await wait(); return mine === run; };
    if (!await step('s1') || !await step('s2') || !await step('s3') || !await step('s4') || !await step('s5')) return;
    // a row comes as a bar of red, turns black, is struck through, and then it is a button
    for (let f = 0; f < 4 + list.length; f++) {
      if (f < list.length) BLEEPS.born();
      list.forEach((row, i) => { const at = f - i; if (at >= 0 && at < 4) set(row, at + 1); });
      if (!await step()) return;
    }
  }
  async function close() {
    if (!open) return;
    open = false; const mine = ++run;
    dot.setAttribute('aria-expanded', 'false');
    BLEEPS.menuClose();
    if (el.contains(document.activeElement)) dot.focus({ preventScroll: true });
    for (const row of [...list].reverse()) { delete row.dataset.f; await wait(); if (mine !== run) return; }
    for (const cls of ['s5', 's4', 's3', 's2', 's1']) { el.classList.remove(cls); await wait(); if (mine !== run) return; }
  }
  el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  const api = { el, close };
  return api;
}

export function buildOpeners(root) {
  if (!root) return;
  let all = [];
  // one open at a time
  all = MENUS.map(menu => opener(menu, me => all.filter(o => o !== me).forEach(o => o.close())));
  root.append(...all.map(o => o.el));
}
