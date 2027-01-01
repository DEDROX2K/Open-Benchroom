// The Blindspot side's first screen is the app's own Blindspot home: the figure wakes, then a line grows out of it to each
// card (kit/compass/body-map.js, the app's file as it is). Only the words on the cards are the website's: plainer.
import { h, icon } from './kit/ui.js';
import { brief } from './brief.js';
import { late, show, still } from './kit/game.js';
import { createBodyMap, CARDS } from './kit/compass/body-map.js';
import { beat } from './motion.js';

const PLAIN = {
  loop: 'A habit you keep repeating: see what feeds it, and how to get out.',
  life: 'Your life on one line: the big moments and how they felt.',
  calibration: 'Answer 60 short questions and see your personality as a shape.',
  fear: 'Write down what scares you, then dig into why.',
  sectors: 'Work, health, money and more: where you are, and where you want to be.',
  story: 'Write your past, present and future in your own words.',
};

export function compassMap(root, next) {
  for (const card of CARDS) card.line = PLAIN[card.id] || card.line;
  // this is the website: a card says what its space is, and stays here (user, 2027-01-01)
  const map = createBodyMap({ card: id => brief(id), justify: () => {} }, late, show);
  map.el.querySelectorAll('.cmb-count').forEach(count => { count.innerHTML = icon('plus', 14); });
  const down = late(h('a.down', { href: next }, 'Scroll to look inside ↓'));
  root.replaceChildren(h('div.cmh.site-map', map.el, down));
  if (still()) { [...map.parts(), down].forEach(show); map.el.classList.add('awake'); map.el.querySelectorAll('.gm-later').forEach(show); map.el.querySelectorAll('.cmb-card').forEach(c => c.classList.add('say')); }
  return async () => {
    if (still()) return;
    await map.arrive(n => beat(n), () => true);
    show(down);
  };
}
