// The way into Throughline (user's pictures, 2026-12-24; to Throughline since 2026-12-31): your name, what you will
// do, how the cards work, the four days, then the board.
// Played with the game-feel kit (../game.js, docs/GAME-FEEL.md).
import { h, icon } from '../ui.js';
import { game, late, show, still, BEAT } from '../game.js';
import { addDays, fromYmd, ymd } from './model.js';
import { createIntro } from './map-intro.js';
import { wingHead } from './ob-head.js';
import { startIntro } from './intro.js';

const HOLD_STEPS = 15;     // frames a hold takes: about 1.2 seconds
const READ = 5000;         // the words are there this long before the checklist and the way in
const WORDS = 8;           // the two columns form this many words a frame, so reading never waits for them
const LEFT = [
  'Writing is not merely recording what you already know; it is the act of thinking itself. It is how you pull the chaos out of your head and pin it to the page before it quietly consumes you.',
  'Forget grammar, and do not try to sound noble. Write with brutal, surgical honesty—tell the truth, or at least do not lie. Stop being a passive casualty of your own history, and start aiming at something actually worth living for.',
];
const RIGHT = [
  '*What *is *it: You decide when to sit down, and for how long. Make a quiet pact with yourself and keep it, because if you cannot be trusted to keep a promise to yourself, you have no solid ground to stand on.',
  'If you don’t know where you’ve been, you have no idea where you are\nIf you don’t know where you are, you are wandering blind into the future. Which is not an ideal path',
];

const svg = (d, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="currentColor"${extra}/></svg>`;
const star = (points, outer, inner) => Array.from({ length: points * 2 }, (_, i) => {
  const r = i % 2 ? inner : outer, a = i * Math.PI / points - Math.PI / 2;
  return `${i ? 'L' : 'M'}${(12 + r * Math.cos(a)).toFixed(2)} ${(12 + r * Math.sin(a)).toFixed(2)}`;
}).join('') + 'Z';
const FOUR = 'M12 1C15 1 14.5 6 16 8S23 9 23 12 17.500 14.500 16 16 15 23 12 23 9.500 17.500 8 16 1 15 1 12 6.500 9.500 8 8 9 1 12 1Z';
const SHAPES = [
  ['Past', svg(FOUR)],
  ['Present', svg('M12 4L22 21H2Z', ' stroke="currentColor" stroke-width="4" stroke-linejoin="round"')],
  ['Future', svg(star(8, 12, 6))],
];
/** Past, present, future, in that order. */
export const STAGE_SHAPES = SHAPES.map(([, shape]) => shape);

/** `onNo()` leaves Blindspot, `onName(name)` keeps the name, `onDone()` opens Throughline. Returns { el, destroy }. */
export function startOnboarding({ name = '', onNo, onName, onDone }) {
  const el = h('div.ob');
  let screen = null, who = name, agreed = false;
  const put = next => { screen?.destroy(); screen = next; el.replaceChildren(next.el); };
  const about = () => put(aboutScreen({ name: who, agreed, onAgree: v => { agreed = v; }, onBack: ask, onNext: how }));
  // the ? button's scenes, without "one part a day": the chart after them says that
  const how = () => { const intro = createIntro(timeline, { back: about, leave: onNo, days: false }); put(intro); intro.start(); };
  const timeline = () => put(timelineScreen({ onBack: how, onNext: onDone }));
  const ask = () => put(startIntro({ name: who, onNo, onName: value => { who = value; onName(value); about(); } }));
  ask();
  return { el, destroy() { screen?.destroy(); el.remove(); } };
}

/** The ← → pair at the bottom right. */
function arrows(onBack, onNext) {
  const make = (cls, name, label, on) => late(h(`button.${cls}`, { type: 'button', 'aria-label': label, html: icon(name, 21), on: { click: on } }));
  const back = make('ob-prev', 'back', 'Back', onBack), next = make('ob-next', 'right', 'Next', onNext);
  return { el: h('div.ob-arrows', back, next), back, next };
}

/** Leave the way it came, then move on. Only the first call counts. */
function leaver(g, el) {
  let going = false;
  return async to => {
    if (going) return;
    going = true;
    el.classList.add('ob-leaving');
    await g.beat(3);
    if (g.alive()) to();
  };
}

function aboutScreen({ name, agreed, onAgree, onBack, onNext }) {
  const g = game(), { beat, alive } = g;

  const title = g.say('h2', `${name}... You will write about your`);
  const head = wingHead(g, title);

  const stops = SHAPES.map(([label, shape], i) => late(h(`div.ob-stop${i ? '' : '.now'}`, h('span', label), h('i', { html: shape }))));
  const dashes = Array.from({ length: 7 }, (_, i) => late(h(i < 2 ? 'i.on' : 'i')));
  const line = late(h('b'));
  const path = h('div.ob-path', stops[0], h('div.ob-dashes', dashes), stops[1], h('div.ob-line', line), stops[2]);

  const words = [];
  // "*word" is bold; a newline breaks the line
  const para = text => h('p', text.split('\n').flatMap((row, i) => [i ? h('br') : null, ...row.split(' ').flatMap(w => {
    const bold = w.startsWith('*'), span = late(h(bold ? 'b.gm-word' : 'span.gm-word', bold ? w.slice(1) : w));
    words.push(span);
    return [span, ' '];
  })]));
  const columns = h('div.ob-columns', h('div', LEFT.map(para)), h('div', RIGHT.map(para)));

  const box = h('span.ob-box', { html: icon('square', 24) });
  const check = late(h('button.ob-check', { type: 'button', role: 'checkbox', on: { click: () => tick(!agreed) } }, box, h('span', 'My Phone is face down - in another room')));
  const fill = h('span.ob-fill', { 'aria-hidden': 'true' });
  const hold = g.button('button.ob-hold', null, 'Hold to enter', {}, { lead: fill, trail: h('span.ob-star', { html: icon('send', 16) }) });
  const nav = arrows(() => leave(onBack), () => leave(onNext));

  const el = h('div.gm-stage.ob-screen.ob-about', head.el, h('div.ob-middle', path, columns, h('div.ob-enter', check, hold)), nav.el);
  const leave = leaver(g, el);

  // the tick is drawn in three frames, and undrawn the same way; an already ticked box is simply ticked
  let drawing = 0;
  async function draw(value, animate) {
    const mine = ++drawing;
    const frame = n => { box.innerHTML = n ? `<i class="ob-tick" data-f="${n}"></i>` : icon('square', 24); };
    for (const n of animate && !still() ? (value ? [1, 2, 3] : [2, 1, 0]) : [value ? 3 : 0]) {
      if (mine !== drawing) return;
      frame(n);
      if (animate) await beat();
    }
  }

  function tick(value) {
    const changed = value !== agreed;
    agreed = value; onAgree(value);
    check.setAttribute('aria-checked', String(value));
    draw(value, changed);
    hold.setAttribute('aria-disabled', String(!value));
    nav.next.disabled = !value;
    stop?.();
  }

  // Press and hold: the button fills a step a frame; letting go early empties it.
  let held = null, stop = null;
  const paint = n => { fill.style.width = `${n / HOLD_STEPS * 100}%`; };
  stop = () => { held?.(); held = null; paint(0); hold.classList.remove('holding'); };
  const start = () => {
    if (!agreed || held) return;
    let n = 0;
    hold.classList.add('holding');
    held = g.every(BEAT, () => { paint(++n); if (n >= HOLD_STEPS) { held(); leave(onNext); } });
  };
  const press = e => e.key === ' ' || e.key === 'Enter';
  hold.addEventListener('pointerdown', e => { if (e.button === 0) start(); });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) hold.addEventListener(type, () => stop());
  hold.addEventListener('keydown', e => { if (!press(e)) return; e.preventDefault(); if (!e.repeat) start(); });
  hold.addEventListener('keyup', e => { if (press(e)) stop(); });
  hold.addEventListener('contextmenu', e => e.preventDefault()); // a long touch is a hold, not a menu
  hold.addEventListener('click', e => { if (e.detail === 0 && agreed) leave(onNext); }); // screen readers only click
  tick(agreed);

  async function write() {
    for (let i = 0; alive() && i < words.length; i += WORDS) { words.slice(i, i + WORDS).forEach(show); await beat(); }
  }
  async function open() {
    await beat(); if (!alive()) return;
    show(head.box); await beat(2);
    head.open();
    await title.enter(); if (!alive()) return;
    for (const part of [stops[0], ...dashes, stops[1], line, stops[2]]) { show(part); await beat(); if (!alive()) return; }
    show(nav.back);
    await write(); if (!alive()) return;
    if (!agreed) await new Promise(done => setTimeout(done, READ)); // time to read before being asked (someone coming back has read it)
    if (!alive()) return;
    show(check); await beat(2); if (!alive()) return;
    await hold.enter(); if (!alive()) return;
    show(nav.next);
    g.showOff(el);
  }

  open();
  return { el, destroy() { g.destroy(); el.remove(); } };
}

/** The four days on the chart: each part has a day of its own, evenly spaced from today. */
export function timeline(now = new Date()) {
  const today = ymd(now);
  return ['Past', 'Present', 'Future', 'Reckoning'].map((label, i) => ({ label, date: fromYmd(addDays(today, i)), at: 10 + i * 20 }));
}

function timelineScreen({ onBack, onNext }) {
  const g = game(), { beat, alive } = g;
  const days = timeline();
  const month = d => d.toLocaleDateString('en-GB', { month: 'short' });
  const sliver = late(h('div.gm-sliver', { 'aria-hidden': 'true' }));
  const lines = [g.say('h2', 'One part a day.'), g.say('h2', 'On the fourth you choose one thing to do. Skip ahead if you like.')];
  const card = late(h('div.gm-card.answered', h('div', lines)));
  const squares = g.squares();

  const band = late(h('div.ob-band', h('i')));
  const ticks = days.map((day, i) => late(h('div.ob-month', { style: `--at:${day.at}%` }, h('b', `Day ${i + 1}`), h('small', `${day.date.getDate()} ${month(day.date)}`))));
  const blocks = days.map((day, i) => late(h(`div.ob-block.b${i}`, { style: `--at:${day.at}%; --len:20%` }, day.label)));
  const mark = late(h('div.ob-mark.today', { style: `--at:${days[0].at}%` }, h('span', 'Today')));
  const chart = h('div.ob-chart', { role: 'img', 'aria-label': 'Past, Present, Future and the Reckoning, one a day from today' }, band, ticks, mark, blocks);

  const nav = arrows(() => leave(onBack), () => leave(onNext));
  const el = h('div.gm-stage.ob-screen.ob-time', h('div.gm-strip', sliver, card, squares.el), chart, nav.el);
  const leave = leaver(g, el);

  async function open() {
    await beat(); if (!alive()) return;
    show(sliver); await beat(); show(card); await beat(2);
    for (const line of lines) { await line.enter(); if (!alive()) return; }
    squares.pattern();
    show(nav.back); show(nav.next); // the way on is there while the timeline draws
    show(band); await beat(3);
    for (const part of [...ticks, mark, ...blocks]) { if (!alive()) return; show(part); await beat(part.classList.contains('ob-block') ? 3 : 1); }
    g.showOff(el);
  }

  open();
  return { el, destroy() { g.destroy(); el.remove(); } };
}
