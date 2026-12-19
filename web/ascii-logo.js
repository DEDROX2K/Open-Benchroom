// The logo as moving ASCII: each frame draws the figures (heads nodding, arms swaying) into a small hidden canvas, then
// every character cell takes the weight of the ink under it. Runs at about 14 frames a second, stops when the picture
// leaves the page or the tab is hidden, and is a single still frame when the person asks for less motion.
import { drawFrame, VIEW } from './logo-anim.js';

const RAMP = ' .:-=+*#%@';
const hash = (x, y, z) => { let n = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };

export function mountAscii({ cols = 88 } = {}) {
  const pre = document.createElement('pre');
  pre.className = 'ascii'; pre.setAttribute('aria-hidden', 'true');
  const rows = Math.round(cols * VIEW.h / VIEW.w * 0.5);        // characters are about twice as tall as wide
  const SX = 4, SY = 8;                                          // sample pixels per character cell
  const cv = document.createElement('canvas'); cv.width = cols * SX; cv.height = rows * SY;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const scale = cv.width / VIEW.w;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const t0 = performance.now();

  function frame() {
    const t = still ? 0.6 : (performance.now() - t0) / 1000;
    drawFrame(ctx, scale, t);
    const d = ctx.getImageData(0, 0, cv.width, cv.height).data, tick = Math.floor(t * 3);
    let out = '';
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        let sum = 0;
        for (let j = 0; j < SY; j++) for (let i = 0; i < SX; i++) sum += d[((y * SY + j) * cv.width + x * SX + i) * 4];
        const v = sum / (SX * SY * 255);
        if (v < 0.06) out += hash(x, y, tick) < 0.006 ? '.' : ' ';
        else out += RAMP[Math.min(RAMP.length - 1, 1 + Math.floor(v * (RAMP.length - 1) + (hash(x, y, tick) < 0.04 ? -1 : 0)))] || '.';
      }
      out += '\n';
    }
    pre.textContent = out;
  }
  frame();
  if (!still) {
    const id = setInterval(() => {
      if (!pre.isConnected) { if (pre.dataset.seen) clearInterval(id); return; }
      pre.dataset.seen = '1';
      if (!document.hidden) frame();
    }, 70);
  }
  // keep the picture inside the window: the font size follows the width it has
  const fit = () => { const w = pre.parentElement?.clientWidth || innerWidth; pre.style.fontSize = Math.max(5, Math.min(11, w / cols / 0.6)) + 'px'; };
  new ResizeObserver(fit).observe(document.documentElement); queueMicrotask(fit); setTimeout(fit, 60);
  return pre;
}
