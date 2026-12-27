// The model bay (user's design, 2026-12-27). The model sits on the disk on the left; a pipe runs to the tank on the
// right, where it wakes up: the pipe pinches, the signal streams through, the tank fills and the organ appears.
// Unloading is the same run backwards, and with nothing loaded the pipe hangs open and everything is grey.
// Drawn in the mockup's own coordinates. Nothing is made up: the tank follows the percentage LM Studio prints.
// Styles in model-stage.css (every colour is there, so dark mode is derived). Frames are swapped whole.
import { h } from './ui.js';
import { still } from './game.js';
import { play } from './sound.js';
import { BLEEPS, LOOPS } from './bleeps.js';

const FRAME = 80, LEAST = 2400, CY = 728;
const BUSY = new Set(['loading', 'unloading', 'switching', 'checking']);
const HEAD = {
  ready: ['Wide awake //', '^-^'], empty: ['No signs of AI life', 'x-x'], offline: ['No signs of AI life', 'x-x'], failed: ['No signs of AI life', 'x-x'],
  checking: ['Looking for signs of life //', 'o-o'], loading: ['Waking up neurons //'], switching: ['Swapping brains //'], unloading: ['Putting neurons to sleep //'],
};
const time = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s}S` : `${Math.floor(s / 60)}MIN${s % 60}S`; };

// ---------- the pipe: half its height at each x, hanging open (no model) and pinched (working) ----------
const OPEN_PIPE = [[466, 392], [540, 368], [610, 354], [670, 349], [930, 349], [976, 349], [984, 349], [1024, 349], [1040, 349], [1074, 346], [1094, 343], [1124, 337], [1148, 331], [1170, 326], [1206, 309], [1218, 305], [1262, 286], [1270, 283]];
const TIGHT_PIPE = [[466, 392], [480, 358], [500, 313], [540, 243], [600, 170], [660, 123], [720, 92], [800, 68], [860, 59], [910, 57], [930, 58], [976, 62], [984, 64], [1024, 72], [1040, 78], [1074, 91], [1094, 103], [1124, 119], [1148, 135], [1170, 152], [1206, 185], [1218, 200], [1262, 249], [1270, 250]];
const SLATS = [[930, 976], [984, 1024], [1040, 1074], [1094, 1124], [1148, 1170], [1206, 1218], [1262, 1270]];
const at = (table, x) => {
  const i = Math.max(1, table.findIndex(p => p[0] >= x)), [a, u] = table[i - 1], [b, v] = table[i];
  return u + (v - u) * (x - a) / (b - a || 1);
};
/** One solid piece of the pipe from x0 to x1, `t` of the way from open to pinched. */
function piece(x0, x1, t) {
  const xs = [x0];
  for (let x = x0 + 12; x < x1; x += 12) xs.push(x);
  xs.push(x1);
  const half = x => { const a = at(OPEN_PIPE, x); return a + (at(TIGHT_PIPE, x) - a) * t; };
  const top = xs.map(x => `${x} ${(CY - half(x)).toFixed(1)}`), bottom = xs.reverse().map(x => `${x} ${(CY + half(x)).toFixed(1)}`);
  return `M${top.join('L')}L${bottom.join('L')}Z`;
}

// ---------- the liquid: a surface of blocks ----------
const STEPS_ = [0, -8, -8, 6, 0, -14, -14, 0, 8, -6, 0, -10];
function liquid(level, turn) {
  let d = `M1280 1140V${level}`;
  for (let i = 0; i < 24; i++) d += `V${(level + STEPS_[(i * 5 + turn) % STEPS_.length]).toFixed(0)}H${1288 + (i + 1) * 19}`;
  return `${d}V1140Z`;
}

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
};
let made = 0;

export function createModelStage() {
  const id = `ms${++made}`;
  const word = h('span.ms-word'), clock = h('span.ms-clock');

  const main = s('path', { class: 'ms-pipe' }), slats = SLATS.map(() => s('path', { class: 'ms-pipe' }));
  const name = s('text', { class: 'ms-name', x: 292, y: 1071, 'text-anchor': 'middle' }), nameTip = s('title');
  const bars = Array.from({ length: 11 }, (_, i) => s('rect', { class: 'ms-bar', x: 162, y: 432 + i * 54, width: 260, height: 50, style: `--i:${i}` }));
  const disk = s('g', { class: 'ms-disk' },
    s('rect', { class: 'ms-card', x: 144, y: 356, width: 296, height: 746, rx: 8 }),
    s('text', { class: 'ms-name', x: 178, y: 413 }, document.createTextNode('Disk:')), ...bars, name);

  const fade = s('linearGradient', { id: `${id}f`, gradientUnits: 'userSpaceOnUse', x1: 440, y1: 0, x2: 860, y2: 0 },
    s('stop', { offset: 0, 'stop-color': 'currentColor', 'stop-opacity': 0 }), s('stop', { offset: 1, 'stop-color': 'currentColor' }));
  // three runs of dashes, each with its own rhythm
  const DASH = ['70 8 46 10 70 2 6 6 6 8 40 12', '92 10 6 8 6 8 56 12 38 14', '48 12 84 8 40 2 8 6 8 10 66 14'];
  const lines = DASH.map((dash, i) => s('line', { class: 'ms-signal', x1: 440, x2: 1400, y1: 708 + i * 20, y2: 708 + i * 20, 'stroke-dasharray': dash, stroke: `url(#${id}f)` }));

  const fluid = s('path', { class: 'ms-liquid' });
  const organ = s('image', { class: 'ms-organ', href: './model-organ.png', x: 1372, y: 505, width: 281, height: 453 });
  const tank = s('g', {},
    s('clipPath', { id: `${id}c` }, s('rect', { x: 1288, y: 336, width: 450, height: 786, rx: 225 })),
    s('rect', { class: 'ms-card', x: 1288, y: 336, width: 450, height: 786, rx: 225 }),
    s('g', { 'clip-path': `url(#${id}c)` }, fluid));
  const bit = (x, y, w, i) => s('rect', { class: 'ms-bit', x, y, width: w, height: w, rx: w > 20 ? 8 : w / 2, style: `--i:${i}` });
  const bits = s('g', {}, bit(1684, 342, 38, 0), bit(1726, 342, 38, 1), bit(1726, 386, 38, 2), bit(1288, 1080, 38, 3),
    bit(1330, 1080, 18, 4), bit(1330, 1100, 18, 5), bit(1352, 1100, 18, 6), bit(1374, 1100, 18, 7));

  const scene = s('svg', { class: 'ms-scene', 'aria-hidden': 'true' },
    s('defs', {}, fade),
    s('path', { class: 'ms-pipe', d: 'M466 336H130Q122 336 122 344V1112Q122 1120 130 1120H466Z' }),
    main, ...slats, s('g', { class: 'ms-signals' }, ...lines), disk, tank, organ, bits);
  // a phone has room for the tank alone
  const narrow = matchMedia('(max-width: 640px)');
  const frame = () => scene.setAttribute('viewBox', narrow.matches ? '1282 336 484 786' : '122 336 1642 786');
  frame();
  narrow.addEventListener('change', frame);

  const under = h('b.ms-under-name');
  const el = h('div.ms', { 'data-phase': 'checking' }, h('div.ms-head', { role: 'status' }, word, clock), scene, under);

  // pinch: 0 open, 1 pinched. level: how full, 0..1. Both walk toward where they are heading.
  let phase = '', pinch = 0, pinchTo = 0, level = 0, levelTo = 0, turn = 0, run = 0, timer = null, since = 0, held = null, hum = null, drawn = -1;

  const paint = () => {
    if (drawn !== pinch) {
      drawn = pinch;
      main.setAttribute('d', piece(466, 926, pinch));
      slats.forEach((p, i) => p.setAttribute('d', piece(...SLATS[i], pinch)));
    }
    // empty leaves a grey puddle; loaded, the tank is green to the top
    fluid.setAttribute('d', liquid(1072 - level * 760, turn));
    fluid.classList.toggle('dry', level < .02);
    const back = phase === 'unloading';
    lines.forEach((l, i) => l.setAttribute('stroke-dashoffset', (back ? 1 : -1) * run * (26 + i * 4)));
  };
  const toward = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
  let beat = 0;
  const tick = () => {
    beat++;
    pinch = toward(pinch, pinchTo, .2);
    // the liquid and the signal move at half the pace of the pipe
    if (beat % 2 === 0) {
      level = toward(level, levelTo, Math.max(.02, Math.abs(levelTo - level) / 6));
      if (BUSY.has(phase)) { turn++; run++; }
    }
    paint();
    if (!BUSY.has(phase) && pinch === pinchTo && level === levelTo) { clearInterval(timer); timer = null; }
  };
  const go = () => {
    if (still()) { pinch = pinchTo; level = levelTo; paint(); return; }
    paint();
    timer ||= setInterval(tick, FRAME);
  };

  function show(next) {
    const was = phase;
    phase = next.phase;
    el.dataset.phase = phase;
    const [text, face] = HEAD[phase];
    word.textContent = text;
    if (face) clock.textContent = face;
    const model = next.name || next.from || '';
    const short = model.length > 17 ? `${model.slice(0, 16)}…` : model;
    name.replaceChildren(document.createTextNode(short || 'No model'), nameTip);
    nameTip.textContent = model;
    under.textContent = model;
    if (was !== phase) {
      if (BUSY.has(phase)) since = performance.now();
      hum?.(); hum = null;
      if (BUSY.has(phase) && phase !== 'checking') hum = LOOPS.loading();
      if (was && phase === 'loading') BLEEPS.loadStart();
      if (was && phase === 'switching') BLEEPS.switch();
      if (was && phase === 'unloading') BLEEPS.unload();
      if (was && phase === 'failed') BLEEPS.stuck();
      if (was && was !== 'checking' && phase === 'offline') BLEEPS.offline();
      if (was === 'offline' && (phase === 'ready' || phase === 'empty')) BLEEPS.online();
      if (BUSY.has(was) && was !== 'checking' && (phase === 'ready' || phase === 'empty')) play('success');
      // unloading starts from a full tank
      if (phase === 'unloading') { level ||= 1; pinch ||= 1; }
    }
    pinchTo = phase === 'ready' || phase === 'loading' || phase === 'switching' ? 1 : 0;
    // the pipe stays pinched while it drains, and opens once the tank is nearly dry
    if (phase === 'unloading') pinchTo = 1;
    if (phase === 'ready') levelTo = 1;
    else if (phase === 'loading' || phase === 'switching') levelTo = next.progress == null ? .3 : Math.max(.08, next.progress / 100);
    else levelTo = 0;
    // opening the page on a settled state: it is simply there
    if (!was || (was === 'checking' && !BUSY.has(phase))) { pinch = pinchTo; level = levelTo; drawn = -1; }
    go();
  }

  show({ phase: 'checking' });
  return {
    el,
    /** next: { phase, name, from, progress, ms } */
    set(next) {
      clearTimeout(held);
      // a quick job is still seen happening before it is called done
      const left = BUSY.has(phase) && phase !== 'checking' && !BUSY.has(next.phase) && !still() ? LEAST - (performance.now() - since) : 0;
      if (left > 0) held = setTimeout(() => show(next), left); else show(next);
      if (BUSY.has(next.phase) && next.phase !== 'checking') clock.textContent = time(next.ms || 0);
    },
    destroy() { clearInterval(timer); clearTimeout(held); hum?.(); narrow.removeEventListener('change', frame); },
  };
}
