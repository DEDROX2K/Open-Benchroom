// A short typed startup sequence, once per browser session. Any key or click skips it.
import { look } from './look.js';
import { play } from './sound.js';

const LINES = [
  'BENCHROOM BIOS V26.12',
  'CHECKING MEMORY ........ OK',
  'WAKING THE MODEL ....... OK',
  'MOUNTING DRIVE ......... OK',
  '',
  'READY_',
];

// Switched off for now (user, 2026-12-25): set to false to bring back the screen and its row in Settings.
export const BOOT_HIDDEN = true;

export function showBoot() {
  if (BOOT_HIDDEN) return;
  if (!look().boot || sessionStorage.getItem('benchroom.booted') || /styleguide/.test(location.hash)) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  sessionStorage.setItem('benchroom.booted', '1');
  const box = document.createElement('div');
  box.className = 'boot'; box.setAttribute('aria-hidden', 'true');
  const pre = document.createElement('pre'); box.append(pre);
  document.body.append(box);
  let line = 0, ch = 0, done = false;
  const finish = () => {
    if (done) return; done = true; clearInterval(timer);
    removeEventListener('keydown', finish, true); removeEventListener('pointerdown', finish, true);
    box.classList.add('out'); setTimeout(() => box.remove(), 300);
  };
  const text = () => LINES.slice(0, line).join('\n') + (line ? '\n' : '') + LINES[line]?.slice(0, ch);
  // 20 frames a second, a few characters per frame: it types in jumps, like a slow terminal
  const timer = setInterval(() => {
    if (line >= LINES.length) return setTimeout(finish, 350), clearInterval(timer);
    ch += 3;
    if (ch >= LINES[line].length) { line++; ch = 0; play('type', { gain: 0.6 }); }
    pre.textContent = text() + '█';
  }, 50);
  addEventListener('keydown', finish, true); addEventListener('pointerdown', finish, true);
}
