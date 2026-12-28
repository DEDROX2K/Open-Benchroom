// The first two screens (user's frames, 2026-12-28): what Benchroom is, in one note with Enter under it, and below it
// the figure on a ruled sheet, wired to its two sides. Each builds piece by piece when it is first seen. Styles in first.css.
import { h, icon } from './kit/ui.js';
import { late, show, still } from './kit/game.js';
import { ARROW, TARGET } from './kit/target.js';
import { beat, arrive, leave, words, type } from './motion.js';
import { figure } from './figure.js';

const WHAT = 'Benchroom is a thinking bench with two sides: one for getting things done, and one, called Compass, for working out what is worth doing. Link them to your Local AI model and it’s free';
const SIDES = [
  { cls: 'bench', name: 'Benchroom', href: '#pages', text: 'For getting the week done—tasks, boards, a shared calendar, quotes, and an always-reachable local AI—built to keep you moving without cloud lock-in.' },
  { cls: 'compass', name: 'Compass', href: '#compass', text: 'For deciding what actually deserves your life. Reflection across past, present, and future, fears, habits, life sectors, and weekly check-ins that work offline with zero AI required and feed straight back into Benchroom as tasks.' },
];

// ---------- the sheet, on the frame's own numbers: 2000 across, from 200 down ----------
const LINES = ['M-2000 225H657', 'M721 225H1281', 'M1345 225H4000', 'M-2000 785H657', 'M721 785H1281', 'M1345 785H4000',
  'M689 -900V193', 'M689 257V753', 'M689 817V1900', 'M1312 -900V193', 'M1312 257V753', 'M1312 817V1900'];
const cross = (x, y) => `<path class="xo-cross gm-later" d="${[[0, -1], [-1, 0], [1, 0], [0, 1]].map(([i, j]) => `M${x - 9 + i * 18} ${y - 9 + j * 18}h18v18h-18z`).join('')}"/>`;
const SHEET = `<svg class="xo-sheet" viewBox="0 200 2000 620" aria-hidden="true">${LINES.map(d => `<path class="xo-line gm-later" pathLength="1" d="${d}"/>`).join('')}${[[689, 225], [1312, 225], [689, 785], [1312, 785]].map(p => cross(...p)).join('')}</svg>`;
const WIRES = `<svg class="xo-wires" viewBox="0 200 2000 620" aria-hidden="true">
  <g class="bench"><path class="gm-later" pathLength="1" d="M639 301H873L933 348V376L965 381"/></g>
  <g class="compass"><path class="gm-later" pathLength="1" d="M1362 486H1307L1253 555H1153L1122 528V441L1106 429H1039"/></g></svg>`;
// where each mark sits on the figure's own square, for the narrow screen's lines
const AT = { bench: [(965 - 764) / 473, (381 - 280) / 473], compass: [(1039 - 764) / 473, (429 - 280) / 473] };

/** Squares beside the note: a fixed scatter, five rows. */
const scatter = side => late(h(`div.xo-squares.${side}`, { 'aria-hidden': 'true' },
  Array.from({ length: 5 }, (_, y) => Array.from({ length: 14 }, (_, x) => h('i' + ((x * 3 + y * 5 + x * y + (side === 'right' ? 2 : 0)) % 7 < 4 ? '' : '.no'), { style: `--x:${x};--y:${y}` })))));

const draw = (path, frames) => {
  path.classList.remove('gm-later');
  if (!still()) path.animate([{ strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDasharray: 1, strokeDashoffset: 0 }], { duration: 80 * frames, easing: `steps(${frames}, end)` });
};

function opening(onEnter) {
  const note = h('p', WHAT), list = words(note);
  const card = late(h('div.xo-note', note));
  const back = late(h('button.xo-back', { type: 'button', disabled: true, 'aria-label': 'Back', html: ARROW }));
  const enter = late(h('button.xo-enter', { type: 'button', on: { click: () => onEnter() } }, h('span', 'Enter'), h('span.xo-arrow', { html: ARROW })));
  const squares = [scatter('left'), scatter('right')];
  const el = h('section.xo-say', squares, h('div.xo-middle', h('h1.vh', 'Benchroom'), card, h('div.xo-go', back, enter)));
  // the way out is the way in played backwards
  async function close() {
    leave(enter, 'grow'); await beat();
    leave(back, 'grow'); await beat();
    for (const block of squares) leave(block);
    leave(card); await beat(4);
  }
  return { el, close, async play() {
    arrive(card); await beat(2);
    for (const block of squares) arrive(block);
    await type(list, 6);
    arrive(back, 'grow'); await beat(); arrive(enter, 'grow');
  } };
}

function sides() {
  const fig = figure({ bare: true });
  const marks = SIDES.map(s => late(h(`div.xo-mark.tc-target.${s.cls}`, { 'aria-hidden': 'true', html: TARGET })));
  const cards = SIDES.map(s => {
    const text = h('span.xo-text', s.text);
    return { list: words(text), head: late(h('span.xo-head', s.name)), body: late(h('span.xo-body', text)), el: null };
  });
  cards.forEach((c, i) => { c.el = h(`a.xo-card.${SIDES[i].cls}`, { href: SIDES[i].href }, c.head, c.body); });
  const sheet = h('div.xo-under', { html: SHEET }), wires = h('div.xo-over', { html: WIRES });
  const runs = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  runs.setAttribute('class', 'xo-runs'); runs.setAttribute('aria-hidden', 'true');
  runs.innerHTML = SIDES.map(s => `<g class="${s.cls}"><path class="gm-later" pathLength="1"/></g>`).join('');
  const stage = h('div.xo-stage', sheet, fig.el, wires, marks, cards.map(c => c.el), runs);
  const chevrons = () => h('span', { html: '<svg viewBox="0 0 39 14" width="39" height="14" aria-hidden="true"><path fill="currentColor" d="M0 0h3v4h2v4h2V4h2V0h3v5h-2v4H8v5H4V9H2V5H0zM13 0h3v4h2v4h2V4h2V0h3v5h-2v4h-2v5h-4V9h-2V5h-2zM26 0h3v4h2v4h2V4h2V0h3v5h-2v4h-2v5h-4V9h-2V5h-2z"/></svg>' });
  const next = h('a.xo-next', { href: '#pages', 'aria-label': 'Scroll to look inside' }, chevrons(), chevrons(), chevrons(), chevrons());
  const el = h('section.xo-two', { id: 'sides', 'aria-label': 'The two sides' }, stage, next);

  // narrow: the cards sit under the figure, and each line goes out to a side of the screen and down it to its card
  function route() {
    if (!fig.el.offsetWidth) return;
    cards.forEach((c, i) => {
      const s = SIDES[i], left = i === 0, x = fig.el.offsetLeft + AT[s.cls][0] * fig.el.offsetWidth, y = fig.el.offsetTop + AT[s.cls][1] * fig.el.offsetHeight;
      const edge = left ? c.el.offsetLeft : c.el.offsetLeft + c.el.offsetWidth, lane = left ? edge - 8 : edge + 8;
      runs.querySelector(`.${s.cls} path`).setAttribute('d', `M${x} ${y}H${lane}V${c.body.offsetTop + 22}H${edge}`);
      if (matchMedia('(max-width: 900px)').matches) Object.assign(marks[i].style, { left: `${x}px`, top: `${y}px` });
      else marks[i].style.left = marks[i].style.top = '';
    });
  }
  new ResizeObserver(route).observe(stage);

  // the sheet and the figure show under the first screen; the rest waits until you come down to it
  let drawn, held = false; // held: the way in brings the figure itself
  const peek = () => drawn ||= (async () => {
    const lines = [...sheet.querySelectorAll('.xo-line')], crosses = [...sheet.querySelectorAll('.xo-cross')];
    lines.forEach(l => draw(l, 3)); await beat(2);
    for (const c of crosses) arrive(c, 'grow');
    if (!held) { fig.arrive(); await beat(5); }
  })();
  let played;
  const play = () => played ||= build();
  async function build() {
    await peek();
    route();
    // both sides at once
    await Promise.all(cards.map(async (c, i) => {
      const cls = SIDES[i].cls;
      arrive(marks[i], 'grow'); await beat();
      draw(wires.querySelector(`.${cls} path`), 4); draw(runs.querySelector(`.${cls} path`), 4); await beat(3);
      arrive(c.head); await beat();
      arrive(c.body); await beat(2);
      await type(c.list, 6);
    }));
    arrive(next);
  }
  late(next);
  return { el, peek, play, stage, picture: fig.el.querySelector('img'), hold() { held = true; }, settle() { fig.arrive(false); } };
}

/**
 * Puts the two screens in `root`. `brought`: the way in is bringing the figure. `open` builds the first screen (the
 * second builds when it is reached); `picture` is where the figure lands, `settle()` once it has.
 */
export function firstScreens(root, brought = false) {
  const two = sides();
  if (brought) two.hold();
  let entered = false;
  // while the note is above it, the sheet rides high so the figure shows under the note; alone, it sits in the middle
  function centre(change = () => {}) {
    if (!root.classList.contains('noted')) return;
    const from = two.picture.getBoundingClientRect().top;
    change();
    root.classList.remove('noted');
    const by = from - two.picture.getBoundingClientRect().top;
    if (!still() && by) two.stage.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 320, easing: 'steps(4, end)' });
  }
  // Enter: the note goes, and the home screen is built on the sheet as it comes up into the middle
  const one = opening(async () => {
    if (entered) return;
    entered = true;
    await one.close();
    centre(() => { one.el.remove(); scrollTo({ top: 0, behavior: 'instant' }); });
    await two.play();
  });
  root.replaceChildren(one.el, two.el);
  if (!still()) root.classList.add('noted');
  const open = async () => {
    if (still()) { root.querySelectorAll('.gm-later').forEach(show); return two.play(); }
    two.peek();
    await one.play();
    const there = new IntersectionObserver(([e]) => { if (e.intersectionRatio >= .6) { there.disconnect(); centre(); two.play(); } }, { threshold: [.6] });
    there.observe(two.el);
  };
  return { open, picture: two.picture, settle: two.settle };
}
