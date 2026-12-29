// How Throughline works, shown the first time it opens and from the ? button: six short scenes, each a small drawing
// built a piece at a time beside a few words (docs/GAME-FEEL.md). Nothing eases; arrows and buttons move between them.
import { h } from '../ui.js';
import { build, still } from '../game.js';
import { ALL_ICONS } from '../icons-all.js';
import { TYPES, ZONES } from './map-data.js';
import { ARROW } from '../target.js';

const SEEN = 'benchroom.compass.map.intro';
export const introSeen = () => { try { return !!localStorage.getItem(SEEN); } catch { return true; } };

const picture = (name, size = 14) => `<svg class="ic" data-i="${name}" viewBox="0 0 14 14" width="${size}" height="${size}" fill="currentColor" aria-hidden="true"><path d="${ALL_ICONS[name]}"/></svg>`;
const mark = (name, size) => h('span.ni-ic', { html: picture(name, size) });
const card = (type, words, cls = '') => h(`div.ni-card.nm-t-${type}${cls}`, mark(TYPES[type].icon), h('span', h('small', TYPES[type].name), h('b', words)));
const join = words => h('div.ni-join', h('i'), h('span', words));
const chip = (type, words) => h(`div.ni-chip.nm-t-${type}`, mark(TYPES[type].icon), h('span', words));

const SCENES = [
  {
    title: 'Find the throughline',
    text: 'One thread usually runs from what happened to you, to what you do now, to where you are heading. This is where you see it, on one page, in your own words.',
    art: () => [card('event', 'I stopped asking for help'), join('still true'), card('repeat', 'I go quiet when stuck'), join('unless'), card('aim', 'Ask on day one')],
  },
  {
    title: 'Four days, four parts',
    text: 'One part opens each day, so nothing is rushed. Past, then Present, then Future, then the Reckoning. Skip to next day, above the map, opens the next one now.',
    art: () => ZONES.map(z => h('div.ni-day', h('small', `Day ${z.day}`), h('b', z.name), mark(z.day === 1 ? 'unlock' : 'lock'))),
  },
  {
    title: 'One card, one thing',
    text: 'Press a grey card and answer it in a line or two. Say when it was. Every card has a kind, and every kind has one of four colours.',
    art: () => [chip('event', 'White: what happened'), chip('cost', 'Red: what it cost'), chip('excuse', 'Amber: the story you told'), chip('aim', 'Green: what is ahead')],
  },
  {
    title: 'You draw the links',
    text: 'Drag from one card to another to say what led to what. The links are the point: a single card is a memory, a chain of them is a pattern.',
    art: () => [card('event', 'Hid the bad grades'), join('caused'), card('cost', 'Found out too late', '.in'), join('excused by'), card('excuse', '"It was one term"', '.in')],
  },
  {
    title: 'Walk it, then see it in time',
    text: 'Walk the chain takes you through a story one card at a time. Timeline puts the same cards in the order of your life. The colour dots show one colour alone.',
    art: () => ['Childhood', 'Teens', 'Now', 'Next'].map((when, i) => h('div.ni-year', chip(['event', 'cost', 'repeat', 'aim'][i], when), h('i'))),
  },
  {
    title: 'End on one action',
    text: 'After the Reckoning, pick one card and write one next step with a date. It goes straight to Tasks. Everything you write stays yours, in your own Drive.',
    art: () => [card('turn', 'The moment it could go differently'), join('so'), h('div.ni-task', mark('checkbox', 16), h('span', 'Ask Sam for help on the deck'), h('small', 'Thursday'))],
  },
];

export function createIntro(done) {
  let at = 0;
  const stageArt = h('div.ni-art', { 'aria-hidden': 'true' });
  // the same parts as Calibration's way in (calibrate-intro.js): the name on its strip, a card, Exit and Next
  const step = h('p.ni-step'), title = h('div.ci-name', { role: 'heading', 'aria-level': '3' }), text = h('p.ni-text');
  const dots = h('div.ni-dots', { 'aria-hidden': 'true' }, SCENES.map(() => h('i')));
  const arrow = () => h('span.ci-arrow', { html: ARROW });
  const back = h('button.ci-back', { type: 'button', on: { click: () => (at ? go(at - 1) : close()) } }, arrow(), h('span', 'Exit'));
  const next = h('button.ci-go', { type: 'button', on: { click: () => (at === SCENES.length - 1 ? close() : go(at + 1)) } }, h('span', 'Next'), arrow());
  const box = h('div.ni-box', stageArt, h('div.ni-say', title, h('div.ci-card.why', step, text, dots), h('div.ci-nav', back, next)));
  const el = h('div.ni', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'How Throughline works', on: { keydown: e => {
    if (e.key === 'ArrowRight') go(at + 1);
    else if (e.key === 'ArrowLeft') go(at - 1);
    else if (e.key === 'Escape') close();
    else if (e.key === 'Tab') { // the keyboard stays in here
      const all = [...el.querySelectorAll('button:not(:disabled)')], i = all.indexOf(document.activeElement);
      e.preventDefault(); all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus();
    } else return;
    e.preventDefault(); e.stopPropagation();
  } } }, box);

  let timers = [];
  function go(to) {
    at = Math.max(0, Math.min(SCENES.length - 1, to));
    const scene = SCENES[at];
    timers.forEach(clearTimeout); timers = [];
    stageArt.replaceChildren(...scene.art());
    stageArt.dataset.scene = String(at);
    step.textContent = `${at + 1} of ${SCENES.length}`;
    title.textContent = scene.title;
    // the words form one by one
    const words = scene.text.split(' ').map(w => h('span.ni-word', w));
    text.replaceChildren(...words.flatMap(w => [w, ' ']));
    if (!still()) words.forEach((w, i) => { w.classList.add('gm-later'); timers.push(setTimeout(() => w.classList.remove('gm-later'), 400 + i * 80)); });
    // the drawing, a piece at a time
    build(stageArt.children, 160, 240);
    [...dots.children].forEach((d, i) => d.classList.toggle('on', i <= at));
    back.lastChild.textContent = at ? 'Back' : 'Exit';
    next.firstChild.textContent = at === SCENES.length - 1 ? 'Start' : 'Next';
    next.focus({ preventScroll: true });
  }
  function close() {
    try { localStorage.setItem(SEEN, '1'); } catch { /* shown again next time */ }
    done();
  }

  return {
    el,
    start() { build([box]); go(0); },
    destroy() { timers.forEach(clearTimeout); el.remove(); },
  };
}
