// How Throughline works, shown the first time it opens and from the ? button: six short scenes, each a small drawing
// built a piece at a time beside a few words (docs/GAME-FEEL.md). Nothing eases; arrows and buttons move between them.
import { h, icon } from '../ui.js';
import { game, late, show, build } from '../game.js';
import { ALL_ICONS } from '../icons-all.js';
import { TYPES, ZONES } from './map-data.js';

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
  // the same stage as the way into Compass: a card and its squares, the drawing under it, the arrows at the bottom
  const g = game(), { beat, alive } = g;
  let at = 0, turn = 0;
  const art = h('div.ni-art', { 'aria-hidden': 'true' });
  const sliver = late(h('div.gm-sliver', { 'aria-hidden': 'true' }));
  const words = h('div.ni-words'), card = late(h('div.gm-card', words)), squares = g.squares();
  const arrow = (cls, name, label, run) => late(h(`button.${cls}`, { type: 'button', 'aria-label': label, title: label, html: icon(name, 21), on: { click: run } }));
  const back = arrow('ob-prev', 'back', 'Back', () => (at ? go(at - 1) : close()));
  const next = arrow('ob-next', 'right', 'Next', () => (at === SCENES.length - 1 ? close() : go(at + 1)));
  const el = h('div.gm-stage.ob-screen.nm-way.nm-how', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'How Throughline works', on: { keydown: e => {
    if (e.key === 'ArrowRight') go(at + 1);
    else if (e.key === 'ArrowLeft') go(at - 1);
    else if (e.key === 'Escape') close();
    else if (e.key === 'Tab') { // the keyboard stays in here
      const all = [...el.querySelectorAll('button:not(:disabled)')], i = all.indexOf(document.activeElement);
      e.preventDefault(); all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus();
    } else return;
    e.preventDefault(); e.stopPropagation();
  } } }, h('div.gm-strip', sliver, card, squares.el), art, h('div.ob-arrows', back, next));

  async function go(to) {
    at = Math.max(0, Math.min(SCENES.length - 1, to));
    const scene = SCENES[at], mine = ++turn;
    const title = g.say('h2', scene.title), text = g.say('p', scene.text);
    words.replaceChildren(h('small', `${at + 1} of ${SCENES.length}`), title, text);
    art.replaceChildren(...scene.art());
    build(art.children, 160, 240);
    back.title = at ? 'Back' : 'Exit'; back.setAttribute('aria-label', back.title);
    next.title = at === SCENES.length - 1 ? 'Start' : 'Next'; next.setAttribute('aria-label', next.title);
    next.focus({ preventScroll: true });
    await title.enter(); if (mine !== turn || !alive()) return;
    await text.enter();
  }
  function close() {
    try { localStorage.setItem(SEEN, '1'); } catch { /* shown again next time */ }
    done();
  }

  return {
    el,
    async start() {
      await beat(); if (!alive()) return;
      show(sliver); await beat(); show(card); show(back); show(next); await beat(2);
      squares.pattern();
      go(0);
    },
    destroy() { g.destroy(); el.remove(); },
  };
}
