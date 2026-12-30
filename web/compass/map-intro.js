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

// three scenes, one idea each, in everyday words (user's tester: the longer one was not clear)
const SCENES = [
  {
    title: 'Answer a card',
    text: 'Each grey card is a question. Press one and write a line or two. Skip any you like, or remove it.',
    art: () => [card('event', 'What did you stop doing?'), join('you write'), card('repeat', 'I go quiet when stuck')],
  },
  {
    title: 'Join what led to what',
    text: 'Drag from one card to another. A chain of joined cards shows a pattern. Point at a card to see what it is joined to.',
    art: () => [card('event', 'Hid the bad grades'), join('led to'), card('cost', 'Found out too late', '.in'), join('was excused by'), card('excuse', '"It was one term"', '.in')],
  },
  {
    title: 'One part a day',
    text: 'Past, Present, Future, then the Reckoning, where you pick one thing to do. You can skip ahead whenever you want.',
    art: () => ZONES.map(z => h('div.ni-day', h('small', `Day ${z.day}`), h('b', z.name), mark(z.day === 1 ? 'unlock' : 'lock'))),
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
