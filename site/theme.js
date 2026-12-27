// Dark and light. The computer's own setting is followed until you choose here; the choice stays in this browser.
// The change itself is the other theme coming over this one, corner to corner, a stair of small squares at its edge.
import { still } from './kit/game.js';

const KEY = 'ob.site.theme';
const root = document.documentElement;
const system = matchMedia('(prefers-color-scheme: dark)');
const chosen = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const remember = v => { try { localStorage.setItem(KEY, v); } catch { /* storage switched off: it lasts until the page closes */ } };

// pixel drawings on the 14px grid: the button shows the theme a press would give you
const SUN = 'M6 0h2v3H6zM6 11h2v3H6zM0 6h3v2H0zM11 6h3v2h-3zM2 2h2v2H2zM10 2h2v2h-2zM2 10h2v2H2zM10 10h2v2h-2zM5 4h4v1h1v4H9v1H5V9H4V5h1z';
const MOON = 'M5 1h4v1H7v2H6v5h1v1h2v1h3V9h1v2h-1v1h-1v1H5v-1H3v-1H2v-2H1V5h1V3h1V2h2z';
const picture = d => `<svg class="ic px14" viewBox="0 0 14 14" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`;

function set(theme) {
  root.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#161619' : '#EDEDEF');
  const button = document.getElementById('theme');
  if (!button) return;
  const label = theme === 'dark' ? 'Switch to light' : 'Switch to dark';
  button.innerHTML = picture(theme === 'dark' ? SUN : MOON);
  button.setAttribute('aria-label', label);
  button.setAttribute('data-tip', label);
}

// The new theme is laid over the old one, corner to corner, in small squares: the page is never covered or blank.
const SQUARE = 24, FRAMES = 6, FRAME = 80;
// everything up to `far` pixels from the top left corner (measured across plus down), as whole squares
function stair(far) {
  const points = ['0 0'];
  for (let y = 0; y < innerHeight; y += SQUARE) {
    const x = Math.max(0, Math.floor((far - y) / SQUARE) * SQUARE);
    points.push(`${x}px ${y}px`, `${x}px ${y + SQUARE}px`);
  }
  points.push(`0 ${Math.ceil(innerHeight / SQUARE) * SQUARE}px`);
  return `polygon(${points.join(', ')})`;
}

let changing = false;
async function change(theme) {
  if (changing) return;
  if (still() || !document.startViewTransition) return set(theme); // an older browser changes at once
  changing = true;
  const turn = document.startViewTransition(() => set(theme));
  try {
    await turn.ready;
    const far = innerWidth + innerHeight + SQUARE;
    // step-end: each frame is held, then swapped whole
    root.animate(Array.from({ length: FRAMES + 1 }, (_, i) => ({ clipPath: stair((far * i) / FRAMES), easing: 'step-end' })),
      { duration: FRAMES * FRAME, fill: 'both', pseudoElement: '::view-transition-new(root)' });
    await turn.finished;
  } catch { /* the browser skipped it (a hidden tab): the theme has changed all the same */ }
  changing = false;
}

export function installTheme() {
  set(root.dataset.theme || (system.matches ? 'dark' : 'light'));
  const button = document.getElementById('theme');
  button.hidden = false;
  button.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    remember(next);
    change(next);
  });
  system.addEventListener('change', () => { if (!chosen()) set(system.matches ? 'dark' : 'light'); });
}
