// A colour strip down one edge of a box is a sharp rectangle (user, 2026-12-28): the two corners it runs into are 0,
// never a rounded border. Any rule that draws one says its corners itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const web = new URL('../web/', import.meta.url);
const CORNERS = { top: [0, 1], right: [1, 2], bottom: [2, 3], left: [3, 0] }; // top-left, top-right, bottom-right, bottom-left
const four = v => { const [a, b = a, c = a, d = b] = v.trim().split(/\s+/); return [a, b, c, d]; };

export function strips(block) {
  const found = [];
  for (const m of block.matchAll(/(?:^|;|\{)\s*border-(top|right|bottom|left)(?:-width)?\s*:\s*([^;}]+)/g)) {
    const width = parseFloat(m[2]);
    if (width >= 3 && !/transparent/.test(m[2])) found.push(m[1]);
  }
  for (const m of block.matchAll(/inset\s+(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?(?:\s+0(?:px)?)?(?:\s+0(?:px)?)?\s+(?!-?\d)/g)) {
    const x = +m[1], y = +m[2];
    if (!y && Math.abs(x) >= 3) found.push(x > 0 ? 'left' : 'right');
    if (!x && Math.abs(y) >= 3) found.push(y > 0 ? 'top' : 'bottom');
  }
  return found;
}

test('colour strips have square ends', () => {
  const bad = [];
  for (const file of readdirSync(web).filter(f => f.endsWith('.css'))) {
    const css = readFileSync(new URL(file, web), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, selector, block] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/content\s*:/.test(block) && /solid transparent/.test(block)) continue; // a drawn triangle, not a strip
      const sides = strips(block);
      if (!sides.length) continue;
      const radius = /(?:^|;)\s*border-radius\s*:\s*([^;!]+)/.exec(block)?.[1];
      const corners = radius && four(radius);
      if (!corners || sides.some(s => CORNERS[s].some(i => !/^0(px)?$/.test(corners[i])))) bad.push(`${file}: ${selector.trim().replace(/\s+/g, ' ')} (${sides.join(', ')})`);
    }
  }
  assert.deepEqual(bad, []);
});
