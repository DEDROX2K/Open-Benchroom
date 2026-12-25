// Dark and light. The computer's own setting is followed until you choose here; the choice stays in this browser.
// The change itself is squares closing over the window, corner to corner, and opening on the other theme.
import { h } from './kit/ui.js';
import { still, BEAT } from './kit/game.js';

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

const wait = () => new Promise(done => setTimeout(done, BEAT));
let changing = false;
async function change(theme) {
  if (changing) return;
  if (still()) return set(theme);
  changing = true;
  const cols = Math.ceil(innerWidth / 120), rows = Math.ceil(innerHeight / 120);
  const cells = Array.from({ length: cols * rows }, () => h('i'));
  const cover = h('div.sweep', { 'aria-hidden': 'true' }, cells);
  cover.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  cover.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
  const colour = theme === 'dark' ? '#161619' : '#EDEDEF';
  cells.forEach(c => { c.style.background = colour; });
  document.body.append(cover);
  // five bands from one corner to the other, a band a frame
  const band = i => Math.floor(((i % cols) + Math.floor(i / cols)) * 5 / (cols + rows - 1));
  const sweep = async on => {
    for (let b = 0; b < 5; b++) {
      cells.forEach((c, i) => { if (band(i) === b) c.classList.toggle('on', on); });
      await wait();
    }
  };
  await sweep(true);
  set(theme);
  await sweep(false);
  cover.remove();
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
