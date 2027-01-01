// What a Blindspot space is, told on a slab of its colour (user's reference, 2027-01-01): notched edges, registration
// marks, the name in a white block, three things as marked tiles, and its icon cut huge out of the right side.
// Opened from a card on the website's Blindspot screen; the card never leaves the site.
import { h } from './kit/ui.js';
import { ALL_ICONS } from './kit/icons-all.js';
import { build, still, OPEN, SHUT, BEAT } from './kit/game.js';
import { CARDS } from './kit/compass/body-map.js';

const FACTS = {
  loop: [['loop', 'The habit you keep repeating'], ['eye', 'The lie that keeps it going'], ['log-out', 'One way out of it']],
  life: [['timeline', 'Your life in eras'], ['map-pin', 'The moments that mattered'], ['heart', 'How each one felt']],
  calibration: [['checklist', '60 short statements'], ['user', 'Five traits, drawn as a shape'], ['clock', 'Five stops, at your pace']],
  fear: [['fire', 'Name what scares you'], ['progress', 'Rate how much it does'], ['arrow-down', 'Follow it to the worst case']],
  sectors: [['grid', 'Work, health, money and more'], ['map-pin', 'Where each one is now'], ['target', 'Where you want it to be']],
  story: [['clock', 'The past, in your words'], ['today', 'What is true now'], ['flag', 'The future you want']],
};
// dark words on the light colours, white on the rest
const LIGHT = new Set(['life', 'fear', 'story']);

const glyph = (name, size) => `<svg viewBox="0 0 14 14" width="${size}" height="${size}" fill="currentColor" aria-hidden="true"><path d="${ALL_ICONS[name] || ''}"/></svg>`;
const marks = () => [0, 1, 2, 3].map(i => h(`i.bf-corner.c${i}`));

let shown = null;

export function brief(id, from = document.activeElement) {
  shown?.remove();
  const at = CARDS.findIndex(c => c.id === id), card = CARDS[at];
  const next = CARDS[(at + 1) % CARDS.length];
  const title = h('h2.bf-title#bf-title', card.name);
  const tiles = FACTS[id].map(([icon, text]) => h('li', h('span.bf-tile', { html: glyph(icon, 28) }, marks()), h('span', text)));
  const close = h('button.bf-btn.main', { type: 'button' }, 'Close');
  const more = h('button.bf-btn', { type: 'button' }, `Next: ${next.name}`);
  const parts = [
    h('p.bf-meta', 'Blindspot · space ' + (at + 1) + ' of ' + CARDS.length),
    title,
    h('p.bf-line', card.line),
    h('ul.bf-facts', tiles),
    h('div.bf-actions', close, more),
  ];
  const cut = h('div.bf-cut', { 'aria-hidden': 'true' }, h('span', { html: glyph(card.icon, '100%') }), [0, 1, 2, 3].map(i => h(`i.bf-cross.x${i}`)));
  const slab = h('div.bf-slab', [0, 1, 2, 3].map(i => h(`i.bf-stub.s${i}`)), [0, 1, 2, 3].map(i => h(`i.bf-tab.t${i}`)), h('div.bf-body', parts), cut);
  const el = h('dialog.bf' + (LIGHT.has(id) ? '.light' : ''), { style: `--bf:${card.colour}`, 'aria-labelledby': 'bf-title' }, slab);

  let leaving = false;
  const leave = () => {
    if (leaving) return;
    leaving = true;
    const gone = () => { el.remove(); if (shown === el) shown = null; from?.focus?.({ preventScroll: true }); };
    if (still()) return gone();
    slab.animate(SHUT, { duration: BEAT * 3, fill: 'forwards' });
    setTimeout(gone, BEAT * 3);
  };
  close.addEventListener('click', leave);
  more.addEventListener('click', () => brief(next.id, from));
  el.addEventListener('cancel', e => { e.preventDefault(); leave(); });
  el.addEventListener('click', e => { if (e.target === el) leave(); });

  document.body.append(el);
  shown = el;
  el.showModal();
  close.focus({ preventScroll: true });
  if (!still()) slab.animate(OPEN, { duration: BEAT * 3, fill: 'backwards' });
  build([...parts, ...cut.querySelectorAll('i')], BEAT * 3);
}
