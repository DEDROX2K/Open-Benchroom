// Home's "Create a new file" (docs/OPENING-MOTION.md). Pressed, it builds in pieces that go different ways: a bar drops,
// opens into a square, a head grows out of it, a count slides off to the left, the choices fly out of the square to both
// sides, and a code strip and a pattern of squares follow. The page under it moves down as it grows. The button itself
// never moves. Styles in home-fun.css.
import { h, icon } from './ui.js';
import { BEAT, still } from './game.js';
import { play } from './sound.js';
import { unfold } from './unfold.js';

// little 3x3 pictures the button's squares step through
const PLUS = '010111010', CROSS = '101010101';
const SPIN = [PLUS, '100010001', '010101010', '001010100', CROSS, PLUS];
// how far down the page is pushed after each stage: the bar, the square, and then everything
const HEIGHTS = [0, 56, 184, 184, 184, 232];

const wait = (n = 1) => new Promise(done => setTimeout(done, still() ? 0 : BEAT * n));

/** choices: [{ label, icon, colour, run }], four of them: left top, left bottom, right top, right bottom. */
export function createMake(choices) {
  const cells = Array.from({ length: 9 }, () => h('i'));
  const glyph = h('span.hm-glyph', { 'aria-hidden': 'true' }, cells);
  const paint = bits => cells.forEach((c, i) => c.classList.toggle('on', bits[i] === '1'));
  paint(PLUS);
  const button = h('button.home-new', { type: 'button', 'data-make': '', 'aria-expanded': 'false' }, glyph, h('span', 'Create a new file'),
    h('span.hm-bits', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')));

  // the squares step through their pictures while the pointer is on the button
  let spin = null;
  const rest = () => { clearInterval(spin); spin = null; paint(open ? CROSS : PLUS); };
  button.addEventListener('pointerenter', () => {
    if (still() || spin) return;
    let n = 0;
    spin = setInterval(() => { paint(SPIN[++n]); if (n === SPIN.length - 1) rest(); }, BEAT * 2);
  });
  button.addEventListener('pointerleave', rest);

  const core = h('span.hm-core', { 'aria-hidden': 'true' }, h('i.hm-tick'), h('span.hm-face'), h('i.hm-tick'));
  const face = core.querySelector('.hm-face');
  const tiles = choices.map((c, i) => {
    const tile = h('button.uf-tile', { type: 'button', style: `--uf:${c.colour}`, on: { click: () => { shut(); c.run(); } } },
      h('span.uf-text', h('span.uf-pic', { html: icon(c.icon, 14) }), h('span', c.label)));
    // pointed at, the square in the middle shows that choice and its ticks lean that way
    const point = () => { core.dataset.to = i; core.style.setProperty('--uf', c.colour); face.innerHTML = icon(c.icon, 32); };
    const leave = () => { delete core.dataset.to; face.innerHTML = ''; };
    tile.addEventListener('pointerenter', point); tile.addEventListener('focus', point);
    tile.addEventListener('pointerleave', leave); tile.addEventListener('blur', leave);
    return tile;
  });
  const x = h('button.hm-x', { type: 'button', 'aria-label': 'Close', html: icon('x', 14), on: { click: () => shut() } });
  const panel = h('div.hm-panel', { role: 'group', 'aria-label': 'Create a new file' },
    h('i.hm-bar'),
    h('span.hm-tag', { 'aria-hidden': 'true' }, `x${choices.length}`),
    h('div.hm-head', h('span', 'New file'), x),
    core, tiles,
    h('span.hm-code', { 'aria-hidden': 'true' }),
    h('span.hm-mark', { 'aria-hidden': 'true' }, [...'101010001'].map(on => h('i' + (on === '1' ? '.on' : '')))));
  const drawer = h('div.hm', panel);

  // the order the tiles are born in: the two top ones, then the two under them, each pair going apart
  const born = unfold([tiles[0], tiles[2], tiles[1], tiles[3]].filter(Boolean), { sound: false });
  let open = false, turn = 0, stage = 0;
  const set = n => {
    stage = n;
    panel.dataset.s = n;
    drawer.style.height = `${HEIGHTS[n]}px`;
  };
  async function spread(byKeys) {
    if (open) return;
    open = true; const mine = ++turn;
    button.setAttribute('aria-expanded', 'true'); rest();
    play('expand');
    while (stage < 5) { set(stage + 1); await wait(); if (mine !== turn) return; }
    born.open();
    if (byKeys) tiles[0].focus();
  }
  async function shut() {
    if (!open) return;
    open = false; const mine = ++turn;
    button.setAttribute('aria-expanded', 'false'); rest();
    if (drawer.contains(document.activeElement)) button.focus();
    await born.close();
    if (mine !== turn) return;
    while (stage > 0) { set(stage - 1); await wait(); if (mine !== turn) return; }
  }
  button.addEventListener('click', e => (open ? shut() : spread(e.detail === 0)));

  const outside = e => { if (!panel.contains(e.target) && !button.contains(e.target)) shut(); };
  const esc = e => { if (e.key === 'Escape') shut(); };
  addEventListener('pointerdown', outside, true);
  addEventListener('keydown', esc);
  set(0);

  return {
    button, drawer,
    destroy() { turn++; clearInterval(spin); born.close(); removeEventListener('pointerdown', outside, true); removeEventListener('keydown', esc); },
  };
}
