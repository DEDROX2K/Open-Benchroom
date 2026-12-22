// Lines that look drawn by hand with a pencil. They mark what is the model's doing (the thread from your words to its
// note, the rule beside the note, the fan of next words). The wobble comes from a seed, so a line keeps its shape
// each time it is redrawn instead of shimmering.

const hash = (seed, i) => { const x = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453; return x - Math.floor(x); };
/** Smooth noise from -1 to 1 along the line. */
const noise = (seed, t) => { const i = Math.floor(t), f = t - i, a = hash(seed, i); return (a + (hash(seed, i + 1) - a) * f * f * (3 - 2 * f)) * 2 - 1; };
export const seedOf = s => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7);

/** Points along a cubic curve, ends included. */
export const curve = (p0, p1, p2, p3, n = 24) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n, u = 1 - t;
  return [0, 1].map(k => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]);
});

/** One hand-drawn pass through [[x, y], ...]: a path's "d". */
export function wobble(points, seed, amount = 1.1) {
  const legs = points.slice(1).map((b, i) => { const a = points[i]; return { a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]) }; }).filter(l => l.len > 0);
  const total = legs.reduce((s, l) => s + l.len, 0);
  if (!total) return '';
  const out = [];
  let gone = 0, leg = 0;
  const steps = Math.max(2, Math.ceil(total / 4));
  for (let s = 0; s <= steps; s++) {
    const d = total * s / steps;
    while (leg < legs.length - 1 && d > gone + legs[leg].len) gone += legs[leg++].len;
    const { a, b, len } = legs[leg], f = Math.min(1, (d - gone) / len), dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len;
    const ease = Math.min(1, .3 + Math.min(d, total - d) / 12); // nearly true at the ends, so it meets what it points at
    const off = (noise(seed, d / 22) + noise(seed + 41, d / 5) * .35) * amount * ease;
    out.push(`${(a[0] + (b[0] - a[0]) * f - dy * off).toFixed(1)} ${(a[1] + (b[1] - a[1]) * f + dx * off).toFixed(1)}`);
  }
  return `M${out.join('L')}`;
}

/** The SVG for one pencil line: a firm pass and a faint second one that doesn't quite follow it. */
export const pencil = (points, seed) =>
  `<path class="pc" d="${wobble(points, seed)}"/><path class="pc pc-2" d="${wobble(points, seed + 977, 1.7)}"/>`;
