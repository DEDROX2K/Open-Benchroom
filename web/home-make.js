// Home's "Create a new file" (docs/BOOT-SEQUENCE.md). A slim upright menu that lies over the page (nothing under it
// moves): it boots open, then its choices are born one at a time. The pattern square at its foot lets loose a handful of
// pieces. The button itself never moves. Styles in home-fun.css.
import { h, icon } from './ui.js';
import { still } from './game.js';
import { play } from './sound.js';
import { unfold, unfoldRow } from './unfold.js';
import { bootIn, bootOut } from './opening.js';
import { burst } from './sprites.js';
import { BLEEPS } from './bleeps.js';

// little 3x3 pictures the button's squares step through
const PLUS = '010111010', CROSS = '101010101';
const SPIN = [PLUS, '100010001', '010101010', '001010100', CROSS, PLUS];

/** choices: [{ label, icon, colour, run }] */
export function createMake(choices) {
  const cells = Array.from({ length: 9 }, () => h('i'));
  const glyph = h('span.hm-glyph', { 'aria-hidden': 'true' }, cells);
  const paint = bits => cells.forEach((c, i) => c.classList.toggle('on', bits[i] === '1'));
  paint(PLUS);
  const button = h('button.home-new', { type: 'button', 'data-make': '', 'aria-expanded': 'false' }, glyph, h('span', 'Create a new file'),
    h('span.hm-bits', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')));

  // the squares step through their pictures while the pointer is on the button
  let spin = null, open = false, turn = 0;
  const rest = () => { clearInterval(spin); spin = null; paint(open ? CROSS : PLUS); };
  button.dataset.ownHover = '1';
  button.addEventListener('pointerenter', () => {
    BLEEPS.blips();
    if (still() || spin) return;
    let n = 0;
    spin = setInterval(() => { paint(SPIN[++n]); if (n === SPIN.length - 1) rest(); }, 160);
  });
  button.addEventListener('pointerleave', rest);

  const rows = choices.map(c => unfoldRow({ ...c, run: () => { shut(); c.run(); } }));
  const born = unfold(rows, { sound: false });
  const x = h('button.hm-x', { type: 'button', 'aria-label': 'Close', html: icon('x', 14), on: { click: () => shut() } });
  const mark = h('button.hm-mark', { type: 'button', 'aria-label': 'Let the pieces loose', on: { click: () => burst() } },
    [...'101010001'].map(on => h('i' + (on === '1' ? '.on' : ''))));
  const panel = h('div.hm-panel', { role: 'group', 'aria-label': 'Create a new file', hidden: true },
    h('div.hm-top', h('span.hm-tag', { 'aria-hidden': 'true' }, `x${choices.length}`), h('div.hm-head', h('span', 'New file'), x)),
    rows,
    h('div.hm-foot', h('span.hm-code', { 'aria-hidden': 'true' }), mark));
  const drawer = h('div.hm', panel);

  async function spread(byKeys) {
    if (open) return;
    open = true; const mine = ++turn;
    button.setAttribute('aria-expanded', 'true'); rest();
    panel.hidden = false; play('expand');
    await bootIn(panel);
    if (mine !== turn) return;
    born.open();
    if (byKeys) rows[0].focus();
  }
  async function shut() {
    if (!open) return;
    open = false; const mine = ++turn;
    button.setAttribute('aria-expanded', 'false'); rest();
    if (panel.contains(document.activeElement)) button.focus();
    await born.close();
    if (mine !== turn) return;
    BLEEPS.menuClose();
    await bootOut(panel);
    if (mine === turn) panel.hidden = true;
  }
  button.addEventListener('click', e => (open ? shut() : spread(e.detail === 0)));

  const outside = e => { if (!panel.contains(e.target) && !button.contains(e.target)) shut(); };
  const esc = e => { if (e.key === 'Escape') shut(); };
  addEventListener('pointerdown', outside, true);
  addEventListener('keydown', esc);

  return {
    button, drawer,
    destroy() { turn++; clearInterval(spin); born.close(); removeEventListener('pointerdown', outside, true); removeEventListener('keydown', esc); },
  };
}
