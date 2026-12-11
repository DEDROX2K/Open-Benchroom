// Node shapes and highlight labels: the visual language of the nodes view.
// Every kind of thought has a shape and a colour: the first thought is a black disc of dots, your thoughts
// are blue rings, model replies red sparkles, notes grey squares, and each voice or lens gets its own
// shape (trefoil, star, diamond, petal) in its own colour. The same shapes are drawn on the graph canvas
// (Path2D) and in the page (inline SVG), from one set of paths in a 24 × 24 box.

export const BRAND = '#000DC0';
export const PALETTE = { blue: BRAND, red: '#E5372F', black: '#111111', yellow: '#FFBE55', green: '#6CCB45', grey: '#8A8A8A', violet: '#8E6CF0', orange: '#FF8A3D', teal: '#1FB2C2' };
const VOICE_COLOURS = [PALETTE.yellow, PALETTE.green, PALETTE.violet, PALETTE.orange, PALETTE.teal];
const VOICE_SHAPES = ['trefoil', 'star', 'diamond', 'petal'];
const REPLY_TYPES = new Set(['reply', 'voiceReply', 'lensReply', 'summary', 'argument', 'rebuttal', 'judgeSummary', 'outcome', 'counter']);

const circle = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
function star(points, outer, inner) {
  let d = '';
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer, a = -Math.PI / 2 + i * Math.PI / points;
    d += `${i ? 'L' : 'M'}${(12 + r * Math.cos(a)).toFixed(2)} ${(12 + r * Math.sin(a)).toFixed(2)}`;
  }
  return d + 'Z';
}
const ring6 = (r, dot) => Array.from({ length: 6 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 3; return circle(12 + r * Math.cos(a), 12 + r * Math.sin(a), dot); }).join('');

// Each shape: subpaths filled with the node colour (c) or a contrasting white or black (w); round = drawn with a round-joined
// stroke of the same colour so points look soft.
export const SHAPES = {
  dots: [{ d: circle(12, 12, 12), f: 'c' }, { d: circle(12, 12, 2.1) + ring6(6, 2.1), f: 'w' }],
  ring: [{ d: circle(12, 12, 11), f: 'c' }, { d: circle(12, 12, 3.4), f: 'w' }],
  sparkle: [{ d: 'M12 0.5C12.9 8.4 15.6 11.1 23.5 12C15.6 12.9 12.9 15.6 12 23.5C11.1 15.6 8.4 12.9 0.5 12C8.4 11.1 11.1 8.4 12 0.5Z', f: 'c' }],
  square: [{ d: 'M4 4H20V20H4Z', f: 'c', round: true }],
  trefoil: [{ d: circle(12, 6.2, 5.2) + circle(6.6, 16.6, 5.2) + circle(17.4, 16.6, 5.2) + circle(12, 13, 4.6), f: 'c' }],
  star: [{ d: star(5, 11, 5.4), f: 'c', round: true }],
  diamond: [{ d: 'M12 1.5L22.5 12L12 22.5L1.5 12Z', f: 'c', round: true }],
  petal: [{ d: circle(12, 7, 5) + circle(12, 17, 5) + circle(7, 12, 5) + circle(17, 12, 5), f: 'c' }],
};

const hash = s => { let x = 0; for (const ch of String(s)) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return x; };

// "Black" follows the theme (near-white in dark). Only the first thought uses it, so reading it each time is cheap.
const themeBlack = () => getComputedStyle(document.documentElement).getPropertyValue('--hl-black').trim() || PALETTE.black;

// { shape, color } for a node. root: it has no parent and is a prompt. voices: the canvas's voice and lens
// names in order of first appearance, so each one on a canvas gets its own shape (and colour, if it has none).
export function look(n, root = false, voices = null) {
  if (root) return { shape: 'dots', color: n.color || themeBlack() };
  const voice = n.voiceName || n.lensName;
  if (voice) { const i = voices?.indexOf(voice) ?? -1, k = i >= 0 ? i : hash(voice); return { shape: VOICE_SHAPES[k % VOICE_SHAPES.length], color: n.color || VOICE_COLOURS[k % VOICE_COLOURS.length] }; }
  if (n.color) return { shape: REPLY_TYPES.has(n.type) ? 'sparkle' : 'ring', color: n.color };
  if (n.type === 'prompt') return { shape: 'ring', color: PALETTE.blue };
  if (n.type === 'note') return { shape: 'square', color: PALETTE.grey };
  return { shape: 'sparkle', color: PALETTE.red };
}

// Black or white text, whichever reads better on this colour.
export function inkOn(color) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(color).trim());
  if (!m) return '#fff';
  const v = parseInt(m[1], 16), r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255;
  const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) > 0.4 ? '#111' : '#fff';
}

export function shapeSvg(name, color, size = 16) {
  const parts = SHAPES[name] || SHAPES.ring;
  const body = parts.map(p => {
    const fill = p.f === 'w' ? inkOn(color) : color; // the dots and centres contrast with the shape
    return `<path d="${p.d}" fill="${fill}"${p.round ? ` stroke="${fill}" stroke-width="2.4" stroke-linejoin="round"` : ''}/>`;
  }).join('');
  return `<svg class="shape" viewBox="-1.5 -1.5 27 27" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
}

const cache = new Map();
const path2d = d => { if (!cache.has(d)) cache.set(d, new Path2D(d)); return cache.get(d); };

// Draws a shape centred on (x, y), `r` px from the centre to the edge.
export function drawShape(g, name, x, y, r, color) {
  const k = r / 12;
  g.save(); g.translate(x - 12 * k, y - 12 * k); g.scale(k, k);
  for (const p of SHAPES[name] || SHAPES.ring) {
    const fill = p.f === 'w' ? inkOn(color) : color, path = path2d(p.d);
    g.fillStyle = fill; g.fill(path);
    if (p.round) { g.strokeStyle = fill; g.lineWidth = 2.4; g.lineJoin = 'round'; g.stroke(path); }
  }
  g.restore();
}

// A highlight label like the iOS one: every line gets its own solid block behind the text.
export function hl(text, color = PALETTE.black, tag = 'span') {
  const el = document.createElement(tag);
  el.className = 'hl';
  el.textContent = text;
  el.style.setProperty('--hl', color); el.style.setProperty('--hl-ink', inkOn(color));
  return el;
}

// The same label on a canvas: wraps to maxW, centred on x, the block's bottom edge at y (or top, below=true).
export function drawLabel(g, text, x, y, { color = PALETTE.black, maxW = 230, size = 11.5, below = false, font, maxLines = 1 } = {}) {
  g.font = font || `500 ${size}px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`;
  const words = String(text).split(/\s+/), lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (!lines.length) lines.push(words[0] || '');
  // Cut the last line to fit, with an ellipsis, when there is more text than lines.
  if (words.join(' ').length > lines.join(' ').length || g.measureText(lines[lines.length - 1]).width > maxW) {
    let l = lines[lines.length - 1];
    while (l.length > 1 && g.measureText(l + '…').width > maxW) l = l.slice(0, -1);
    lines[lines.length - 1] = l.replace(/\s+$/, '') + '…';
  }
  const bh = Math.round(size * 1.15) + 6, padX = 6; // one block per line, stacked so they touch
  let top = below ? y : y - lines.length * bh;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const l of lines) {
    const w = Math.min(maxW, g.measureText(l).width) + padX * 2;
    g.fillStyle = color; g.fillRect(Math.round(x - w / 2), Math.round(top), Math.round(w), bh);
    g.fillStyle = inkOn(color);
    g.fillText(l, x, top + bh / 2 + 0.5, maxW);
    top += bh;
  }
}

// An octilinear route from a to b, like a circuit trace: straight, 45°, straight.
// vertical: the long legs run up and down (card view); otherwise they follow the longer direction.
export function trace(x1, y1, x2, y2, vertical = null) {
  const dx = x2 - x1, dy = y2 - y1, ax = Math.abs(dx), ay = Math.abs(dy);
  const v = vertical ?? ay > ax;
  const diag = Math.min(ax, ay), sx = Math.sign(dx) || 1, sy = Math.sign(dy) || 1;
  const pts = [[x1, y1]];
  if (v) {
    const leg = (ay - diag) / 2;
    pts.push([x1, y1 + sy * leg], [x1 + sx * diag, y1 + sy * (leg + diag)]);
  } else {
    const leg = (ax - diag) / 2;
    pts.push([x1 + sx * leg, y1], [x1 + sx * (leg + diag), y1 + sy * diag]);
  }
  pts.push([x2, y2]);
  return pts;
}
