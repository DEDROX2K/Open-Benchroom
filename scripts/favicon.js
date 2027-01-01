// The website's favicon as a GIF: the drawn head, its background changing colour once a second.
// Run: node scripts/favicon.js  (writes site/img/favicon.gif). No libraries: the path is rasterised and the GIF
// written here.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const COLOURS = ['#AEF25F', '#F8C537', '#D98BC9', '#55CDDA', '#57DB87', '#FFAC2F'];
const SIZE = 64, SS = 4, SHADES = 5, DELAY = 100; // hundredths of a second

// the path of web/logo.svg as polygons (M, V, H, C and Z are all it uses)
const d = /<path d="([^"]+)"/.exec(fs.readFileSync(path.join(ROOT, 'web', 'logo.svg'), 'utf8'))[1];
const polys = [];
let at = [0, 0], poly = null;
for (const [, cmd, rest] of d.matchAll(/([MVHCZ])([^MVHCZ]*)/g)) {
  const n = (rest.match(/-?\d*\.?\d+/g) || []).map(Number);
  if (cmd === 'M') { poly = [[n[0], n[1]]]; polys.push(poly); at = poly[0]; }
  else if (cmd === 'V') poly.push(at = [at[0], n[0]]);
  else if (cmd === 'H') poly.push(at = [n[0], at[1]]);
  else if (cmd === 'C') for (let i = 0; i < n.length; i += 6) {
    const [p0, p1, p2, p3] = [at, [n[i], n[i + 1]], [n[i + 2], n[i + 3]], [n[i + 4], n[i + 5]]];
    for (let k = 1; k <= 24; k++) { const t = k / 24, u = 1 - t; poly.push([0, 1].map(a => u * u * u * p0[a] + 3 * u * u * t * p1[a] + 3 * u * t * t * p2[a] + t * t * t * p3[a])); }
    at = p3;
  }
}
/** even-odd: inside when a ray to the right crosses an odd number of edges */
const inside = (x, y) => polys.reduce((odd, p) => p.reduce((o, a, i) => {
  const b = p[(i + 1) % p.length];
  return (a[1] > y) !== (b[1] > y) && x < a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]) ? !o : o;
}, odd), false);

// the head at the same place as in site/img/icon.svg, on a 600 square; each pixel is a shade from background to ink
const shade = new Uint8Array(SIZE * SIZE);
for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
  let hit = 0;
  for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) {
    const px = (x + (i + .5) / SS) * 600 / SIZE, py = (y + (j + .5) / SS) * 600 / SIZE;
    if (inside((px - 153.75) / 5, (py - 155) / 5)) hit++;
  }
  shade[y * SIZE + x] = Math.round(hit / (SS * SS) * (SHADES - 1));
}

// one colour table for every frame: each background in SHADES steps down to black
const table = Buffer.alloc(32 * 3);
COLOURS.forEach((hex, c) => {
  for (let s = 0; s < SHADES; s++) for (let k = 0; k < 3; k++) table[(c * SHADES + s) * 3 + k] = Math.round(parseInt(hex.slice(1 + k * 2, 3 + k * 2), 16) * (1 - s / (SHADES - 1)));
});

function lzw(pixels, min = 5) {
  const clear = 1 << min, end = clear + 1, out = [];
  let bits = 0, held = 0, size = min + 1, next = end + 1, dict = new Map();
  const put = code => { held |= code << bits; bits += size; while (bits >= 8) { out.push(held & 255); held >>= 8; bits -= 8; } };
  put(clear);
  let run = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const key = run * 256 + pixels[i];
    if (dict.has(key)) { run = dict.get(key); continue; }
    put(run);
    dict.set(key, next);
    if (next++ === 1 << size && size < 12) size++;
    if (next === 4096) { put(clear); dict = new Map(); next = end + 1; size = min + 1; }
    run = pixels[i];
  }
  put(run); put(end);
  if (bits) out.push(held & 255);
  const blocks = [min];
  for (let i = 0; i < out.length; i += 255) { const b = out.slice(i, i + 255); blocks.push(b.length, ...b); }
  blocks.push(0);
  return Buffer.from(blocks);
}

const word = n => [n & 255, n >> 8];
const parts = [Buffer.from('GIF89a'), Buffer.from([...word(SIZE), ...word(SIZE), 0xf4, 0, 0]), table,
  Buffer.from([0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0])]; // round and round
COLOURS.forEach((_, c) => parts.push(
  Buffer.from([0x21, 0xf9, 4, 4, ...word(DELAY), 0, 0, 0x2c, 0, 0, 0, 0, ...word(SIZE), ...word(SIZE), 0]),
  lzw(shade.map(s => c * SHADES + s))));
parts.push(Buffer.from([0x3b]));
fs.writeFileSync(path.join(ROOT, 'site', 'img', 'favicon.gif'), Buffer.concat(parts));
console.log('site/img/favicon.gif', Buffer.concat(parts).length, 'bytes');
