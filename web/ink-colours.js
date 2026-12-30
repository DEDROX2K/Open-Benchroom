// The colours of the Pages writing box, light and dark (user, 2026-12-30: in the dark they could not be read). A colour
// is stored as its light value and only shown differently, so nothing in a file changes with the theme. The theme's own
// guess (theme.js) can't do these: what a colour is for, ink or highlight, is not to be read from its value. No DOM.

export const HUES = ['Black', 'Blue', 'Teal', 'Green', 'Lime', 'Yellow', 'Orange', 'Red', 'Pink', 'Purple'];
export const TEXT = [
  ['#292A2E', '#1558BC', '#206A83', '#216E4E', '#4C6B1F', '#7F5F01', '#9E4C00', '#AE2E24', '#943D73', '#803FA5'],
  ['#7D818A', '#357DE8', '#2898BD', '#22A06B', '#6A9A23', '#B38600', '#E06C00', '#C9372C', '#CD519D', '#AF59E1'],
  ['#FFFFFF', '#CFE1FD', '#C6EDFB', '#BAF3DB', '#D3F1A7', '#F5E989', '#FCE4A6', '#FFD5D2', '#FDD0EC', '#EED7FC'],
];
export const MARK = ['#DDDEE1', ...TEXT[2].slice(1)];
/** The editor's own named colours (the block menu, and pages brought in from elsewhere). */
export const NAMED = { gray: '#9B9A97', brown: '#64473A', red: '#E03E3E', orange: '#D9730D', yellow: '#DFAB01', green: '#4D6461', blue: '#0B6E99', purple: '#6940A5', pink: '#AD1A72' };

function hsl(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const h = !d ? 0 : 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
  return { h, s: d ? d / (1 - Math.abs(2 * l - 1)) : 0, l };
}
function hex(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  return '#' + [0, 8, 4].map(n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('').toUpperCase();
}
const grey = p => p.s < .15;

/** Ink on the dark page: the deep row and the middle row come up light, the deep one a little less; the pale row stays. */
export function darkInk(colour) {
  const row = TEXT.findIndex(r => r.includes(colour));
  if (row === 2) return colour;
  const p = hsl(colour);
  if (grey(p)) return row === 0 ? '#EDEDEF' : '#B9BAC2';
  return hex(p.h, Math.min(p.s, .85), row === 0 ? .74 : .8);
}
/** A highlight on the dark page: the same hue, deep enough for light ink to sit on it. */
export function darkMark(colour) {
  const p = hsl(colour);
  return grey(p) || colour === MARK[0] ? '#33343C' : hex(p.h, .48, .18);
}
export const darkNamedInk = name => { const p = hsl(NAMED[name]); return grey(p) ? '#B9BAC2' : hex(p.h, Math.min(Math.max(p.s, .35), .85), .78); };
export const darkNamedMark = name => { const p = hsl(NAMED[name]); return grey(p) ? '#33343C' : hex(p.h, Math.min(Math.max(p.s, .3), .48), .18); };

const ink = (v, c) => `[data-style-type="textColor"][data-value="${v}"]{color:${c}}`;
const mark = (v, c) => `[data-style-type="backgroundColor"][data-value="${v}"]{background-color:${c}}`;

/** The rules that paint the colours. The named ones are the editor's own in the light. */
export function colourRules(dark) {
  const light = [...TEXT.flat().map(c => ink(c, c)), ...MARK.map(c => mark(c, c))].join('');
  if (!dark) return light;
  const named = Object.keys(NAMED).map(n => `.bn-container :is([data-style-type="textColor"][data-value="${n}"],[data-text-color="${n}"]){color:${darkNamedInk(n)}}` +
    `.bn-container :is([data-style-type="backgroundColor"][data-value="${n}"],[data-background-color="${n}"]){background-color:${darkNamedMark(n)}}`);
  return [...TEXT.flat().map(c => ink(c, darkInk(c))), ...MARK.map(c => mark(c, darkMark(c))), ...named, `@media print{${light}}`].join('');
}
