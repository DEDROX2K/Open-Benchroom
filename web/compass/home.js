// Blindspot home, as a game (docs/GAME-FEEL.md): the figure and its six cards (body-map.js), then the other spaces, your
// story (past, present, future) and the links. The list of spaces is the user's first draft (2026-12-24); the ones without
// `open` are not built yet and say "Soon".
import { h, icon, toast } from '../ui.js';
import { ALL_ICONS } from '../icons-all.js';
import { game, late, show, away, still } from '../game.js';
import { STAGE_SHAPES } from './onboard.js';
import { createBodyMap } from './body-map.js';

export const GROUPS = [
  { name: 'Start here', spaces: [
    { name: 'Calibration', icon: 'calibration', open: 'calibration', line: 'Sixty statements about you, in five stops, drawn as a five-trait map.' },
  ] },
  { name: 'Notice what repeats', spaces: [
    { name: 'Loop Map', icon: 'loop', open: 'loop', line: 'A habit, its lie, why it matters, the way out.' },
    { name: 'Weather Log', icon: 'cloud', line: 'The feeling you had, hour by hour.' },
    { name: 'Body Map', icon: 'body-map', line: 'Where you feel it, and what it is.' },
    { name: 'Energy Ledger', icon: 'battery', open: 'energy', line: 'What drained you and what restored you.' },
  ] },
  { name: 'Say what it is', spaces: [
    { name: 'Feeling Ladder', icon: 'ladder', open: 'feelings', line: 'Climb from “okay” to the exact feeling.' },
    { name: 'Unsaid Board', icon: 'sticky-note', line: 'Things you would say, kept unsent.' },
    { name: 'Letter to yourself', icon: 'mail', open: 'letter', line: 'Write now. It opens on the day you set.' },
    { name: 'Rehearsal Room', icon: 'rehearse', open: 'rehearse', line: 'Practise a hard conversation.' },
  ] },
  { name: 'Weigh it', spaces: [
    { name: 'Fear', icon: 'fire', open: 'fear', line: 'Name it, rate it, and follow it down to what is beneath.' },
    { name: 'Control Grid', icon: 'grid-2x2', line: 'What you can control, and what matters.' },
    { name: 'Worst-Case Ladder', icon: 'warning', open: 'ladder', line: 'Test your fears against what is true.' },
    { name: 'Sector Grid', icon: 'sectors', open: 'sectors', line: 'Each part of life: now, and as you want it.' },
  ] },
  { name: 'Know yourself', spaces: [
    { name: 'Role Wheel', icon: 'mask', line: 'The roles you play and what they cost.' },
    { name: 'Life Timeline', icon: 'timeline', open: 'life', line: 'Your eras, their moments, how each felt.' },
    { name: 'Permission Slips', icon: 'key', line: 'What you are waiting to be allowed to do.' },
    { name: 'Comparison Trace', icon: 'users', open: 'compare', line: 'Who you measure yourself against.' },
  ] },
];
const picture = name => `<svg class="ic" data-i="${name}" viewBox="0 0 14 14" width="21" height="21" fill="currentColor" aria-hidden="true"><path d="${ALL_ICONS[name]}"/></svg>`;

/** `on`: { start(), justify(), stage(id), open(screen), story(), timeline(), checkin(), cycle(id), next(), pause() }. Returns { el, update(state), play() }. */
export function createHome(on) {
  const g = game(), { beat, alive } = g;

  const tiles = [];
  let trace = null;
  // Calibration has its card on the figure, so the list starts where the drawing does: "Notice what repeats"
  const groups = GROUPS.slice(1).map(group => h('section.cmh-group', h('h3', group.name), h('div.cmh-tiles', group.spaces.map(space => {
    const tile = late(h(`button.cmh-tile${space.open ? '' : '.soon'}`, { type: 'button', on: { click: () => (space.open ? on.open(space.open) : toast(`${space.name} isn’t built yet`)) } },
      h('span.cmh-name', h('span.cmh-ic', { html: picture(space.icon) }), h('span', space.name), space.open ? null : h('em', 'Soon')),
      h('small', space.line)));
    if (space.open === 'compare') { trace = tile; tile.hidden = true; } // it appears once Calibration is finished
    tiles.push(tile);
    return tile;
  }))));
  const map = createBodyMap({ card: id => (id === 'story' ? on.story() : on.open(id)), justify: () => on.justify() }, late, show);

  const story = h('section.cmh-story');
  const foot = h('footer.cmh-foot');
  const el = h('div.cmh', map.el, h('div.cmh-spaces', groups), story, foot);
  // Light and shadow sits under the figure too, above Review.
  const sides = late(h('button.cmh-review.cmh-sides', { type: 'button', on: { click: () => on.open('sides') } },
    h('span.cmh-ic', { html: picture('light-shadow') }), h('b', 'Light and shadow'), h('small', 'What helps you can also cost you. One quality, two sides.')));
  // Review sits under the figure. It only opens when pressed: nothing asks you to.
  const review = late(h('button.cmh-review', { type: 'button', on: { click: () => on.open('review') } },
    h('span.cmh-ic', { html: picture('clock') }), h('b', 'Review'), h('small', 'Your own words and ratings, then and now.')));
  // Throughline, the map of it all, sits above both.
  const nodeMap = late(h('button.cmh-review.cmh-map', { type: 'button', on: { click: () => on.open('map') } },
    h('span.cmh-ic', { html: picture('mind-map') }), h('b', 'Throughline'), h('small', 'What happened, what it cost and what comes next, linked on one map and a timeline.')));
  map.el.after(nodeMap, sides, review);
  const link = (label, iconName, click, cls = '') => h(`button.cmh-link${cls}`, { type: 'button', on: { click } }, h('span.cmh-ic', { html: icon(iconName, 16) }), h('span', label));

  /** The parts that follow the data: the story, the check-in and the links under everything. */
  function update(state) {
    const stops = state.stages.map((s, i) => h(`button.cmh-stop${s.done ? '.done' : ''}`, { type: 'button', on: { click: () => on.stage(s.id) } },
      h('span', s.label), h('i', { html: STAGE_SHAPES[i] }), s.text ? h('small', s.text) : h('small', s.done ? 'Done' : 'Write')));
    map.update(state.counts, state.curled);
    trace.hidden = !state.calibrated;
    story.replaceChildren(...[
      h('h3', 'Your story'),
      h('div.cmh-path', stops.flatMap((stop, i) => (i ? [h('b', { 'aria-hidden': 'true' }), stop] : [stop]))),
      h('p', state.status),
      state.start ? link('Start', 'right', on.start, '.go.start') : null,
      state.checkin ? link('Check in for this week', 'check', on.checkin, '.go') : null,
      state.startNext ? link('Start the next cycle', 'right', on.next, '.go') : null,
    ].filter(Boolean));
    foot.replaceChildren(...[
      state.dates ? link('Dates and check-in day', 'calendar-check', on.timeline) : null,
      link(state.paused ? 'Resume Blindspot' : 'Pause Blindspot', state.paused ? 'right' : 'pause', on.pause),
      ...state.cycles.map(c => link(c.label, 'back', () => on.cycle(c.id))),
    ].filter(Boolean));
  }

  let run = 0, undo = null;
  const around = () => [nodeMap, sides, review, ...el.querySelectorAll('.cmh-group h3'), foot];
  /** On a narrow screen the rest is below the fold: each part arrives as it is scrolled to, twice as quick. */
  let watch = null;
  const stopWatching = () => { watch?.disconnect(); watch = null; };
  g.onEnd(stopWatching);
  function onScroll(mine) {
    const queue = [];
    let busy = false;
    const drain = async () => {
      if (busy) return;
      busy = true;
      while (queue.length && mine === run && alive()) {
        const node = queue.shift();
        show(node);
        node.getAnimations().forEach(a => { a.playbackRate = 2; });
        await beat(.5);
      }
      busy = false;
    };
    watch = new IntersectionObserver(seen => {
      for (const e of seen) if (e.isIntersecting) { watch.unobserve(e.target); queue.push(e.target); }
      drain();
    });
    el.querySelectorAll('.cmh-review, .cmh-group h3, .cmh-tile, .cmh-story, .cmh-foot').forEach(node => watch.observe(node));
  }
  /** Everything arrives each time the home is shown. */
  async function play() {
    const mine = ++run;
    undo?.(); undo = null; el.style.pointerEvents = '';
    const parts = [story, ...tiles, ...around()];
    stopWatching();
    parts.forEach(late); map.hide();
    await beat(); if (mine !== run || !alive()) return;
    const scrolled = !still() && matchMedia('(max-width: 900px)').matches;
    if (scrolled) onScroll(mine);
    const speed = (await map.arrive(beat, () => mine === run && alive())) || 1; if (mine !== run || !alive()) return;
    if (scrolled) return g.showOff(el);
    show(story); around().forEach(show);
    for (let i = 0; alive() && mine === run && i < tiles.length; i += 3) { tiles.slice(i, i + 3).forEach(show); await beat(1 / speed); }
    if (mine === run) g.showOff(el);
  }
  async function leave() {
    ++run;
    stopWatching();
    el.style.pointerEvents = 'none';
    undo = await away([['shrink', map.parts()], ['wipe', story], ['wipe', around()], ['shrink', tiles]]);
  }

  return { el, update, play, leave };
}
