// Going between Benchroom and Blindspot, and to and from Notes, Quotes and Settings: the motion bench's transitions,
// taking turns (user, 2027-01-01: all of them).
// The browser holds a picture of the side being left (a view transition) and the new side opens over it in whole
// frames, with its lines drawn while it changes, never before. Where the browser can't, the switch is simply made.
// Styles in compass.css.
import { h } from './ui.js';
import { BEAT, still } from './game.js';

const W = () => innerWidth, H = () => innerHeight;
const mix = (m, n, p) => m + (n - m) * p;
const between = (a, b, p) => ({ x: mix(a.x, b.x, p), y: mix(a.y, b.y, p), w: mix(a.w, b.w, p), h: mix(a.h, b.h, p) });
const full = () => ({ x: 0, y: 0, w: W(), h: H() });
const inside = r => `clip-path:inset(${r.y}px ${W() - r.x - r.w}px ${H() - r.y - r.h}px ${r.x}px round 4px)`;
const slats = s => (s >= 28 ? '' : `;mask-image:repeating-linear-gradient(#000 0 ${s}px,transparent ${s}px 28px)`);
const step = (list, i) => list[Math.min(i, list.length - 1)];

// the lines: each is its own element, so the browser draws it over the two pictures
const put = (el, x, y, w, ht) => Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${ht}px` });
const away = el => put(el, -99, -99, 1, 1);
const rects = make => [0, 1, 2].map(() => make('zoom-rect'));
/** Three rectangles chasing each other from `a` to `b`; `i` counts from their start. */
const chase = (lines, a, b, i) => lines.forEach((e, k) => {
  const p = (i - k) / 5;
  if (p < 0 || p > 1) return away(e);
  const r = between(a, b, p); put(e, r.x, r.y, r.w, r.h);
});
const corners = make => [0, 1, 2, 3].map(k => make(`switch-corner c${k}`));
const hold = (marks, r) => marks.forEach((m, k) => put(m, k % 2 ? r.x + r.w - 24 : r.x, k > 1 ? r.y + r.h - 24 : r.y, 24, 24));

/* Each one: how many frames, and what frame `i` looks like: css for the new picture, the old one, and its lines. */
const ALL = {
  T7: ({ from, make }) => { const l = rects(make); return [8, i => { const p = Math.min(i / 5, 1); chase(l, from, full(), i); return { n: inside(between(from, full(), p)) + slats([3, 7, 12, 18, 24, 28][Math.round(p * 5)]) }; }]; },
  T1: ({ from, make }) => { const l = rects(make); return [8, i => { chase(l, from, full(), i); return { n: inside(between(from, full(), Math.min(i / 5, 1))) }; }]; },
  T4: () => [6, i => ({ n: slats(step([4, 9, 14, 19, 24, 28], i)).slice(1) })],
  T5: ({ back, make }) => {
    const way = back ? -1 : 1;
    return [7, i => { const p = step([0, 8, 30, 62, 88, 104, 100], i); return { n: `transform:translateY(${(100 - p) * way}%)`, o: `transform:translateY(${-p * way}%)`, bar: true }; }];
  },
  T6: ({ from, make }) => {
    const marks = corners(make);
    return [8, i => {
      const r = between(from, full(), step([0, 0, .08, .25, .55, .82, 1, 1], i)), out = i === 0 ? 10 : 0;
      if (i < 7) hold(marks, { x: r.x - out, y: r.y - out, w: r.w + 2 * out, h: r.h + 2 * out }); else marks.forEach(away);
      return { n: i < 2 ? 'opacity:0' : inside(r) };
    }];
  },
  T8: ({ back, make }) => {
    const edge = make('switch-edge');
    return [9, i => {
      const p = step([0, 6, 20, 42, 66, 86, 102, 99, 100], i), way = back ? -1 : 1;
      if (i < 8) { put(edge, 0, Math.min(Math.max((back ? p : 100 - p) / 100 * H(), 0), H() - 4), W(), 4); edge.style.backgroundPosition = `${i * 4 % 16}px 0`; } else away(edge);
      return { n: `transform:translateY(${(100 - p) * way}%)`, o: `transform:translateY(${-p * way}%)`, bar: true };
    }];
  },
  T9: ({ make }) => {
    const rules = [make('switch-rule'), make('switch-rule')];
    return [8, i => {
      const wide = step([46, 30, 8, 0, 0, 0, 0, 0], i), tall = step([49, 49, 49, 40, 26, 12, 3, 0], i);
      rules.forEach((e, k) => (i < 7 ? put(e, W() * wide / 100, k ? H() * (1 - tall / 100) : H() * tall / 100 - 2, W() * (1 - wide / 50), 2) : away(e)));
      return { n: i < 7 ? `clip-path:inset(${tall}% ${wide}% round 4px)` : '' };
    }];
  },
  // the new side lands band by band, from the top
  T10: () => [10, i => { const y = Math.min((i + 1) / 9, 1) * 100; return { n: `clip-path:inset(0 0 ${100 - y}% 0)` }; }],
  // four quarters of the new side fly out of the button one after another, each with its rectangles
  T11: ({ from, make }) => {
    const l = rects(make);
    const quarter = k => ({ x: (k % 2) * W() / 2, y: (k > 1 ? 1 : 0) * H() / 2, w: W() / 2, h: H() / 2 });
    return [16, i => {
      const k = Math.min(Math.floor(i / 4), 3), now = i - k * 4;
      if (i < 15) chase(l, from, quarter(k), now * 2); else l.forEach(away);
      const shown = [0, 1, 2, 3].filter(q => q <= k).map(q => between(from, quarter(q), q < k ? 1 : Math.min(now * 2 / 5, 1)));
      return { n: i < 15 ? `mask-image:${shown.map(() => 'linear-gradient(#000,#000)').join(',')};mask-repeat:no-repeat;mask-size:${shown.map(r => `${r.w}px ${r.h}px`).join(',')};mask-position:${shown.map(r => `${r.x}px ${r.y}px`).join(',')}` : '' };
    }];
  },
  // the side being left parts like doors, and the brackets close in on what is behind
  T12: ({ make }) => {
    const marks = corners(make);
    return [8, i => {
      const x = step([50, 46, 38, 26, 14, 6, 0, 0], i), gap = step([160, 120, 88, 56, 32, 16, 8, 8], i);
      if (i > 1 && i < 7) hold(marks, { x: gap, y: gap, w: W() - 2 * gap, h: H() - 2 * gap }); else marks.forEach(away);
      return { o: x ? `z-index:2;mask-image:linear-gradient(90deg,#000 ${x}%,transparent ${x}% ${100 - x}%,#000 ${100 - x}%)` : 'opacity:0' };
    }];
  },
};
const ORDER = Object.keys(ALL);

let running = false, turn = -1;

/** Make the `change`, opening the new side with the next transition. `from` is the button pressed; `back` the way home. */
export function blindsSwitch(from, change, { back = false } = {}) {
  if (!from || running || still() || !document.startViewTransition || document.hidden) return change();
  running = true;
  if (!back || turn < 0) turn = (turn + 1) % ORDER.length; // there and back by the same one
  const code = ORDER[turn], root = document.documentElement, a = from.getBoundingClientRect();
  const sheet = document.createElement('style'), lines = [];
  sheet.dataset.themeOwn = ''; // it holds no colours: the theme has nothing to turn
  const make = cls => {
    const e = document.createElement('i');
    e.className = cls; e.setAttribute('aria-hidden', 'true');
    e.style.viewTransitionName = `switch-line-${lines.length}`;
    document.body.append(e); away(e); lines.push(e);
    return e;
  };
  const bar = document.querySelector('header.chrome');
  let frames = null;
  const done = () => { lines.forEach(e => e.remove()); sheet.remove(); if (bar) bar.style.viewTransitionName = ''; root.classList.remove('cm-switching'); running = false; };
  root.classList.add('cm-switching');
  // the lifts move the screens under a bar that stays where it is
  const lifting = code === 'T5' || code === 'T8';
  if (bar && lifting) bar.style.viewTransitionName = 'switch-bar';
  const ready = () => {
    frames = ALL[code]({ from: { x: a.left, y: a.top, w: a.width, h: a.height }, back, make });
    if (window.benchroomDemo) tell(code);
  };
  // a screen that has to fetch is waited for a moment only: the window holds still until then
  const transition = document.startViewTransition(() => {
    const made = change();
    return made?.then ? Promise.race([made, new Promise(r => setTimeout(r, 600))]).then(ready) : ready();
  });
  transition.ready.then(() => {
    const [count, frame] = frames;
    // an animation that does nothing keeps the pictures up while the frames are drawn
    root.animate([{ visibility: 'visible' }, { visibility: 'visible' }], { duration: BEAT * count, pseudoElement: '::view-transition-new(root)' });
    document.head.append(sheet);
    let i = 0;
    (function draw() {
      const f = frame(i);
      sheet.textContent = `html.cm-switching::view-transition-new(root){${f.n || ''}}html.cm-switching::view-transition-old(root){${f.o || ''}}`;
      if (++i < count && running) setTimeout(draw, BEAT);
    })();
  }).catch(() => {});
  transition.finished.then(done, done);
}

// in the demo only: which one is playing, so it can be picked or thrown out
let label = null, gone = 0;
function tell(code) {
  label?.remove(); clearTimeout(gone);
  label = h('div.switch-code', { 'aria-hidden': 'true' }, code);
  label.style.viewTransitionName = 'switch-code';
  document.body.append(label);
  gone = setTimeout(() => label?.remove(), 2000);
}
