// Home's "Create a new file" (user's drawing, 2026-12-27). Pressed, a slab drops under the button and
// its choices slide in one after another; they leave the same way, last first. The two little pills at its foot let the
// pieces loose. The button itself never moves. Styles in home-fun.css.
import { h, icon } from './ui.js';
import { BEAT, still } from './game.js';
import { play } from './sound.js';
import { unfoldRow } from './unfold.js';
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
  rows.forEach((row, i) => { row.dataset.f = 4; row.style.setProperty('--i', i + 2); });
  const loose = h('button.hm-loose', { type: 'button', 'aria-label': 'Let the pieces loose', on: { click: () => burst() } }, h('i'), h('i'));
  const panel = h('div.hm-panel', { role: 'group', 'aria-label': 'Create a new file', hidden: true },
    h('div.hm-list', h('span.hm-slab', { 'aria-hidden': 'true' }), rows),
    h('div.hm-foot', h('i.hm-tick'), h('i.hm-rule'), loose, h('i.hm-rule.end')));
  panel.style.setProperty('--last', rows.length + 2);
  const drawer = h('div.hm', panel);
  const pause = frames => new Promise(done => setTimeout(done, still() ? 0 : frames * BEAT));

  async function spread(byKeys) {
    if (open) return;
    open = true; turn++;
    button.setAttribute('aria-expanded', 'true'); rest();
    panel.classList.remove('closing'); panel.hidden = false; play('expand');
    if (!byKeys) return;
    const mine = turn;
    await pause(5);
    if (mine === turn) rows[0].focus();
  }
  async function shut() {
    if (!open) return;
    open = false; const mine = ++turn;
    button.setAttribute('aria-expanded', 'false'); rest();
    if (panel.contains(document.activeElement)) button.focus();
    BLEEPS.menuClose();
    panel.classList.add('closing');
    await pause(rows.length + 5);
    if (mine === turn) panel.hidden = true;
  }
  button.addEventListener('click', e => (open ? shut() : spread(e.detail === 0)));

  const outside = e => { if (!panel.contains(e.target) && !button.contains(e.target)) shut(); };
  const esc = e => { if (e.key === 'Escape') shut(); };
  addEventListener('pointerdown', outside, true);
  addEventListener('keydown', esc);

  return {
    button, drawer,
    destroy() { turn++; clearInterval(spin); removeEventListener('pointerdown', outside, true); removeEventListener('keydown', esc); },
  };
}
