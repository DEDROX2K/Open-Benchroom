// The little old computer in "Try it" (user, 2026-12-29): the pretend model's state, drawn. Dark when off, boot
// lines while it loads, a cursor when ready. Its own button loads and unloads.
import { h } from './kit/ui.js';
import { still } from './kit/game.js';

const CELL = 4, INK = '#111014', BODY = '#E4DBC6', LIGHT = '#F6F0E2', SHADE = '#B8AD92', GLASS = '#0B0D0C', GREEN = '#57DB87';
const LED = { off: '#5A554A', starting: '#F8C537', ready: GREEN, thinking: GREEN, failed: '#F0645C' };
const STEP = 240; // one frame: old machines are not quick

const r = (x, y, w, h_, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h_}" fill="${fill}"/>`;
const box = (x, y, w, h_, fill) => r(x, y, w, h_, INK) + r(x + 1, y + 1, w - 2, h_ - 2, fill);

function machine(state, frame) {
  let s = box(3, 0, 58, 36, BODY) + r(4, 1, 56, 1, LIGHT) + r(4, 1, 1, 33, LIGHT) + r(59, 2, 1, 33, SHADE) + r(5, 34, 55, 1, SHADE);
  s += box(7, 3, 50, 26, GLASS);
  s += r(9, 31, 10, 1, SHADE) + r(9, 33, 10, 1, SHADE);
  // the fan: a plus, then a cross, while it is working
  const turned = (state === 'thinking' || state === 'starting') && frame % 2;
  s += box(23, 30, 7, 5, '#8F856D') + (turned ? [[24, 31], [26, 32], [28, 33], [28, 31], [24, 33]] : [[26, 31], [24, 32], [25, 32], [26, 32], [27, 32], [28, 32], [26, 33]]).map(([x, y]) => r(x, y, 1, 1, LIGHT)).join('');
  const lit = state === 'starting' && frame % 4 > 1 ? LED.off : LED[state];
  s += box(38, 30, 5, 4, lit);
  s += box(47, 29, 9, 7, '#D5CBB2') ;
  // its mark, at half a cell so it reads: a ring open at the top, and the stem through the gap
  s += [[51, 30, 1, 2.5], [49, 31.5, 0.5, 2], [53.5, 31.5, 0.5, 2], [49.5, 31, 0.5, 0.5], [53, 31, 0.5, 0.5], [49.5, 33.5, 0.5, 0.5], [53, 33.5, 0.5, 0.5], [50, 34, 3, 0.5]].map(a => r(...a, INK)).join('');
  s += box(24, 35, 16, 6, SHADE) + box(5, 40, 54, 8, BODY) + r(6, 41, 52, 1, LIGHT);
  for (let x = 9; x <= 53; x += 3) s += r(x, 43, 2, 1, SHADE);
  s += r(9, 45, 5, 1, SHADE) + r(17, 45, 28, 1, SHADE) + r(48, 45, 6, 1, SHADE);
  return `<svg width="${64 * CELL}" height="${48 * CELL}" viewBox="0 0 64 48" shape-rendering="crispEdges" aria-hidden="true">${s}</svg>`;
}

const SAD = `<svg width="36" height="28" viewBox="0 0 9 7" fill="${GREEN}" shape-rendering="crispEdges" aria-hidden="true">${[[1, 0], [1, 1], [7, 0], [7, 1], [3, 4], [4, 4], [5, 4], [2, 5], [6, 5], [1, 6], [7, 6]].map(([x, y]) => r(x, y, 1, 1, GREEN)).join('')}</svg>`;

/** onPower(): the machine's own button was pressed. set({ state, model }): off | starting | ready | thinking | failed. */
export function createComputer({ onPower }) {
  const art = h('div.ai-pc-art'), screen = h('div.ai-screen', { 'aria-hidden': 'true', style: `color:${GREEN}` });
  const power = h('button.ai-power', { type: 'button', on: { click: onPower } });
  const el = h('div.ai-pc', art, screen, power);
  let state = 'off', model = '', frame = 0, timer = 0;
  const cursor = () => h('i.ai-cursor', { style: `background:${frame % 4 < 2 ? GREEN : 'transparent'}` });
  const line = (text, more) => h('p', text, more);

  function draw() {
    art.innerHTML = machine(state, frame);
    screen.classList.toggle('mid', state === 'failed');
    if (state === 'off') return screen.replaceChildren();
    if (state === 'failed') { screen.innerHTML = SAD; return screen.append(line('NO SIGNAL')); }
    if (state === 'ready') return screen.replaceChildren(line('READY'), h('p.ai-model', model), line('> ', cursor()));
    if (state === 'thinking') {
      const filled = still() ? 24 : frame % 37;
      return screen.replaceChildren(line('THINKING'), h('div.ai-blocks', Array.from({ length: 36 }, (_, i) => h('i', { style: `background:${i < filled ? GREEN : '#1C3326'}` }))));
    }
    // starting: the lines come one by one, the last one holds with its cursor
    const lines = ['BENCHROOM', 'MEMORY .... OK', 'SCREEN .... OK', 'LOADING MODEL'];
    const shown = lines.slice(0, still() ? lines.length : 1 + Math.floor(frame / 2));
    screen.replaceChildren(...shown.map((t, i) => line(t, i === shown.length - 1 ? [' ', cursor()] : null)));
  }
  const tick = () => {
    if (!el.isConnected || state === 'off' || state === 'failed') { clearInterval(timer); timer = 0; return; }
    frame++; draw();
  };
  return {
    el,
    set(next) {
      if (next.state !== state) frame = 0;
      state = next.state; model = next.model || '';
      const on = state === 'ready' || state === 'thinking';
      power.setAttribute('aria-label', on ? 'Turn AI off' : state === 'starting' ? 'AI is starting' : 'Turn AI on');
      power.title = power.getAttribute('aria-label'); power.setAttribute('aria-pressed', String(on));
      draw();
      if (!timer && !still() && state !== 'off' && state !== 'failed') timer = setInterval(tick, STEP);
    },
    stop() { clearInterval(timer); timer = 0; },
  };
}
