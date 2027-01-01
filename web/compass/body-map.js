// The top of the Blindspot home (user's design, 2026-12-26): a figure that wakes and blinks, "Open Your Brain" wired into
// its head, and six cards each wired to a place on its body. A card is one bar (how many are inside it, its icon, its
// name). Each says what it is as it arrives, falls quiet after a while, and says it again when pointed at. The eye has
// three looks (user, 2026-12-28): half open and blinking often on its own, wide open while the figure is pointed at,
// and, tapped, wide with shock and then blinking fast at half. "Open Your Brain" is a secret way into Calibration. Everything sits where it does in the drawing: the numbers here are
// the drawing's own, and the whole thing scales with the page. Until something has been finished in Blindspot the figure
// sits curled up (user, 2026-12-29), its lines ending on that body; after that it stands stretched out.
import { h, icon } from '../ui.js';
import { ALL_ICONS } from '../icons-all.js';
import { OPEN, still, BEAT } from '../game.js';
import { BLEEPS } from '../bleeps.js';

const L = 262, T = 224, W = 1490, H = 680;
const x = v => `${((v - L) / W) * 100}%`, y = v => `${((v - T) / H) * 100}%`;
const wide = v => `${(v / W) * 100}%`;

// left: the card's left edge; path: from the card to the body, starting at the height the card's bar is centred on; dot: where it ends
export const CARDS = [
  { id: 'loop', name: 'Loop Map', icon: 'loop', line: 'A habit, its lie, why it matters, the way out.', side: 'left', colour: '#DF3A34', left: 371, path: 'M693 302H798L909 413V477L927 494H969', dot: [969, 494], curl: { path: 'M693 302H798L880 420V542L900 562H914', dot: [914,562] } },
  { id: 'life', name: 'Life Timeline', icon: 'timeline', line: 'Your eras, their moments, how each one felt.', side: 'left', colour: '#FF9300', left: 262, path: 'M584 498H688L762 545H812', dot: [812, 545], curl: { path: 'M584 498H720L812 590H903', dot: [903,590] } },
  { id: 'calibration', name: 'Calibration', icon: 'calibration', line: 'Sixty statements, drawn as a five-trait map.', side: 'left', colour: '#9B2FDB', left: 331, path: 'M653 765H757L866 699V664L884 652H927', dot: [927, 652], curl: { path: 'M653 765H757L866 699V664L883 647H949', dot: [949,647] } },
  { id: 'fear', name: 'Fear list', icon: 'fire', line: 'Name it, rate it, and follow it down.', side: 'right', colour: '#00C97B', left: 1251, path: 'M1251 303H1180L1103 381V658L1090 671H1060', dot: [1060, 671], curl: { path: 'M1251 303H1180L1103 381V636L1086 653H1068', dot: [1068,653] } },
  { id: 'sectors', name: 'Sector Grid', icon: 'sectors', line: 'Each part of life: now, and as you want it.', side: 'right', colour: '#3B7BD9', left: 1324, path: 'M1324 511H1292L1254 545V630L1151 733V802', dot: [1151, 802], curl: { path: 'M1324 511H1200L1181 530H1042', dot: [1042,530] } },
  { id: 'story', name: 'Your story', icon: 'book', line: 'Past, present and future, in your own words.', side: 'right', colour: '#DDDC2B', left: 1430, path: 'M1430 740H1378L1320 716V657L1160 584V536', dot: [1160, 536], curl: { path: 'M1430 740H1378L1320 716V657L1277 614H1083', dot: [1083,614] } },
];

// from the whole icon set; data-i lets the icon move when its button is pointed at
const picture = name => `<svg class="ic" data-i="${name}" viewBox="0 0 14 14" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="${ALL_ICONS[name]}"/></svg>`;

const SIDE = 18; // squares across the figure's cover
const AGAIN = 3;  // after the first arrival since the app was opened, everything comes this many times quicker
const TAPPED = 12; // and this many once the screen is tapped while it is arriving
let arrived = false;

/** The figure comes through a cover of squares, which shrink away a ring at a time from the middle. */
function pixels(figure, speed) {
  if (still()) return 0;
  const cover = h('div.cmb-pixels', { 'aria-hidden': 'true' });
  let last = 0;
  for (let row = 0; row < SIDE; row++) for (let col = 0; col < SIDE; col++) {
    const ring = Math.floor(Math.hypot(col - (SIDE - 1) / 2, row - (SIDE - 1) / 2));
    const cell = h('i', { style: `left:${(col / SIDE) * 100}%;top:${(row / SIDE) * 100}%` });
    cover.append(cell);
    last = Math.max(last, ring);
    // whole, then two smaller squares, then gone: each look held
    cell.animate([{ transform: 'scale(1)' }, { transform: 'scale(0)' }], { duration: (BEAT * 3) / speed, delay: (BEAT * ring) / speed, easing: 'steps(3, end)', fill: 'both' });
  }
  figure.append(cover);
  setTimeout(() => cover.remove(), (BEAT * (last + 4)) / speed);
  return last + 4;
}

/** A line grows out of the body: from the end of its path back to the start. */
function grow(path, beats, speed) {
  if (still()) return;
  const n = path.getTotalLength(), dash = `${n} ${n}`;
  path.animate([{ strokeDasharray: dash, strokeDashoffset: n }, { strokeDasharray: dash, strokeDashoffset: n * 2 }], { duration: (BEAT * beats) / speed, easing: `steps(${beats}, end)`, fill: 'backwards' });
}

const wires = () => `<svg class="cmb-wires" viewBox="${L} ${T} ${W} ${H}" aria-hidden="true">
  <g class="cmb-stem"><path d="M1011 275V414" fill="none" stroke="#0F0F0A" stroke-width="3"/>${[282, 343, 354, 387].map(v => `<rect x="1005.5" y="${v}" width="11" height="6" fill="#EDEDEF" stroke="#0F0F0A" stroke-width="2.5"/>`).join('')}</g>
  ${CARDS.map(c => `<g class="cmb-wire gm-later" data-id="${c.id}" stroke="${c.colour}" fill="${c.colour}">
    <path d="${c.path}" fill="none" stroke-width="2.5"/>
    ${c.id === 'loop' ? [0, 60, 120].map(a => `<ellipse cx="${c.dot[0]}" cy="${c.dot[1]}" rx="28" ry="10" fill="none" stroke-width="2" transform="rotate(${a} ${c.dot[0]} ${c.dot[1]})"/>`).join('') : ''}
    <circle cx="${c.dot[0]}" cy="${c.dot[1]}" r="9" fill="none" stroke-width="2.5"/><circle cx="${c.dot[0]}" cy="${c.dot[1]}" r="4" stroke="none"/></g>`).join('')}</svg>`;

/** Narrow screens, where the cards sit under the figure: from each place on the body to the side of the screen, down it, into its card. */
function edgeRuns(el, figure, cards, at) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'cmb-runs'); svg.setAttribute('aria-hidden', 'true');
  const groups = CARDS.map(c => {
    const g = svg.appendChild(document.createElementNS(ns, 'g'));
    g.setAttribute('class', 'gm-later'); g.setAttribute('stroke', c.colour); g.setAttribute('fill', c.colour);
    g.innerHTML = '<path fill="none" stroke-width="2"/><circle r="5" stroke="none"/>';
    return g;
  });
  const route = () => {
    if (!figure.offsetWidth) return;
    const lane = { left: 0, right: 0 };
    CARDS.forEach((c, i) => {
      const card = cards[i], left = c.side === 'left', out = 6 + 6 * lane[c.side]++; // the first card takes the inside lane
      const [dx, dy] = at(c).dot;
      const x = figure.offsetLeft + ((dx - 785.5) / 430.3) * figure.offsetWidth, y = figure.offsetTop + ((dy - 402) / 430.3) * figure.offsetHeight;
      const edge = left ? card.offsetLeft : card.offsetLeft + card.offsetWidth;
      groups[i].firstChild.setAttribute('d', `M${x} ${y} H${left ? edge - out : edge + out} V${card.offsetTop + 22} H${edge}`);
      groups[i].lastChild.setAttribute('cx', x); groups[i].lastChild.setAttribute('cy', y);
    });
  };
  const watcher = new ResizeObserver(route);
  [el, figure, ...cards].forEach(e => watcher.observe(e));
  return { svg, groups, route };
}

/** The eyelids, in the figure's own 1158 square. They only ever show inside the eye's hole (centre 626.5, 81, radius 27). */
// each figure masks with its own name: with a shared one, a hidden figure's mask is the one found, and the lids spill out
let eyes = 0;
const eye = ([cx, cy, tilt]) => { const id = `cmb-socket-${++eyes}`; return `<svg class="cmb-eye" viewBox="0 0 1158 1158" aria-hidden="true"><clipPath id="${id}"><circle cx="${cx}" cy="${cy}" r="29"/></clipPath><g clip-path="url(#${id})"><g transform="rotate(${tilt} ${cx} ${cy})"><rect class="cmb-lid top" x="${cx - 46.5}" y="${cy - 80}" width="94" height="80"/><rect class="cmb-lid low" x="${cx - 46.5}" y="${cy}" width="94" height="80"/></g></g></svg>`; };
// the two ways it sits: the drawing, where its eye is in it, and how far down the line from the title reaches
const POSES = {
  open: { src: new URL('./figure.png', import.meta.url).href, eye: [626.5, 81, -4], stem: 414 },
  curled: { src: new URL('./figure-curled.png', import.meta.url).href, eye: [461, 312, 0], stem: 484 },
};

/** `on`: { card(id), justify() }. Returns { el, parts(), arrive(beat, going), update(counts, curled) }. */
export function createBodyMap(on, late, show) {
  const title = late(h('h2.cmb-title', { style: `left:${x(879)};top:${y(237)};width:${wide(265)}` }, 'Open Your Brain'));
  const figure = late(h('div.cmb-figure', { style: `left:${x(785.5)};top:${y(402)};width:${wide(430.3)}` },
    h('img', { src: POSES.open.src, alt: '', width: 1158, height: 1158 }), h('span', { html: eye(POSES.open.eye) })));
  // no look of a button on purpose: it is a secret. The Calibration card is the way in that shows.
  title.addEventListener('click', () => on.card('calibration'));
  const lines = h('div.cmb-lines', { html: wires() });
  const counts = new Map();
  const cards = CARDS.map(c => {
    const count = h('b.cmb-count', '0');
    counts.set(c.id, count);
    const height = Number(c.path.split(/[H ]/)[1]); // 'M693 302H…': the bar sits centred on where its line leaves
    return late(h(`button.cmb-card.${c.side}`, { type: 'button', 'data-id': c.id, style: `left:round(${x(c.left)}, 1px);top:round(calc(${y(height)} - 22px), 1px);width:round(${wide(322)}, 1px);--c:${c.colour}`, on: { click: () => on.card(c.id) } },
      count, h('span.cmb-name', h('span.cmb-ic', { html: picture(c.icon) }), h('span', c.name)), h('small', c.line)));
  });
  const justify = late(h('button.cmb-justify', { type: 'button', style: `left:${x(785)};top:${y(870)};width:${wide(431)}`, on: { click: () => on.justify() } },
    h('span', { html: icon('right', 16) }), h('span', 'Justify your existence'), h('span.back', { html: icon('right', 16) })));
  const el = h('div.cmb', lines, title, figure, cards, justify);
  let curled = false;
  const at = c => (curled ? c.curl : c);
  const runs = edgeRuns(el, figure, cards, at);
  el.append(runs.svg);
  // the figure answers: shock
  figure.setAttribute('role', 'button'); figure.setAttribute('aria-label', 'Look at me'); figure.tabIndex = 0;
  const look = () => {
    if (!el.classList.contains('awake')) return;
    el.classList.remove('seen'); figure.getBoundingClientRect(); el.classList.add('seen'); // from the start every time
    BLEEPS.eye();
  };
  figure.addEventListener('click', look);
  figure.addEventListener('animationend', e => { if (e.animationName === 'cmb-shock-top') el.classList.remove('seen'); }); // back to itself
  figure.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); look(); } });
  const wire = id => lines.querySelector(`.cmb-wire[data-id="${id}"]`);
  const stem = () => lines.querySelector('.cmb-stem');

  /** The other drawing, and every line moved to end on it. */
  function pose(next) {
    if (next === curled) return;
    curled = next;
    const p = POSES[curled ? 'curled' : 'open'];
    figure.querySelector('img').src = p.src;
    figure.querySelector('span').innerHTML = eye(p.eye);
    stem().querySelector('path').setAttribute('d', `M1011 275V${p.stem}`);
    for (const c of CARDS) {
      const g = wire(c.id), { path, dot } = at(c);
      g.querySelector('path').setAttribute('d', path);
      for (const round of g.querySelectorAll('circle, ellipse')) {
        round.setAttribute('cx', dot[0]); round.setAttribute('cy', dot[1]);
        const turn = round.getAttribute('transform');
        if (turn) round.setAttribute('transform', turn.replace(/^rotate\((\d+).*/, `rotate($1 ${dot[0]} ${dot[1]})`));
      }
    }
    runs.route();
  }

  return {
    el,
    parts: () => [title, figure, ...cards, justify],
    hide() { cards.forEach(card => card.classList.remove('say')); el.classList.remove('awake', 'seen'); [title, figure, justify, ...cards, ...CARDS.map(c => wire(c.id)), ...runs.groups, stem()].forEach(late); },
    /** The figure comes through its squares with the eye shut and wakes; then, one card at a time, a line grows out of the body and the card opens at its end. */
    async arrive(wait, going) {
      let speed = arrived ? AGAIN : 1, skip;
      arrived = true;
      el.style.setProperty('--wake', `${0.48 / speed}s`);
      // a tap anywhere hurries the rest: the wait in hand ends, what is half way finishes, and the rest comes quickly
      const tapped = new Promise(done => { skip = done; });
      const hurry = () => {
        speed = TAPPED;
        el.style.setProperty('--wake', `${0.48 / speed}s`);
        for (const a of el.getAnimations({ subtree: true })) if (a.effect.getComputedTiming().endTime !== Infinity) a.finish();
        figure.querySelector('.cmb-pixels')?.remove();
        skip();
      };
      addEventListener('pointerdown', hurry, { once: true, capture: true });
      const done = () => removeEventListener('pointerdown', hurry, { capture: true });
      const beat = n => (speed === TAPPED ? wait(n / speed) : Promise.race([wait(n / speed), tapped]));
      const open = node => { show(node); if (!still()) node.animate(OPEN, { duration: (BEAT * 3) / speed, fill: 'backwards' }); };
      const line = (node, beats) => grow(node, beats, speed);
      try {
        show(figure);
        await beat(pixels(figure, speed) + 2); if (!going()) return;
        el.classList.add('awake');
        BLEEPS.eye();
        await beat(8); if (!going()) return;
        show(stem()); line(stem().querySelector('path'), 4);
        await beat(4); if (!going()) return;
        open(title);
        await beat(3);
        for (const [i, c] of CARDS.entries()) {
          if (!going()) return;
          show(wire(c.id)); line(wire(c.id).querySelector('path'), 6); if (speed < TAPPED) BLEEPS.line();
          await beat(6); if (!going()) return;
          cards[i].classList.add('say');
          runs.route(); show(runs.groups[i]); line(runs.groups[i].firstChild, 6);
          open(cards[i]);
          await beat(3);
        }
        if (going()) open(justify);
        return speed;
      } finally { done(); }
    },
    update(now, rested) {
      for (const [id, node] of counts) node.textContent = String(now?.[id] ?? 0);
      pose(!!rested);
    },
  };
}
