// Pixel art drawn from text grids: empty-state pictures and the mascot. Each character is one square:
//   #  outline (ink)   o  fill (paper)   h  accent (--hot)   e  dark (eyes, mouth)   .  empty
// Colours come from CSS variables, so every accent preset and the paper theme recolour the art for free.
const COLOR = { '#': 'var(--ink)', o: 'var(--paper)', h: 'var(--hot)', e: 'var(--paper-ink)' };

export function sprite(rows, px = 6) {
  const w = Math.max(...rows.map(r => r.length)), rects = [];
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (COLOR[c]) rects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${COLOR[c]}"/>`); }));
  return `<svg class="px" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${rows.length}" width="${w * px}" height="${rows.length * px}" shape-rendering="crispEdges" aria-hidden="true">${rects.join('')}</svg>`;
}

export const ART = {
  folder: ['.####.......', '#hhhh#####..', '#hhhhhhhhhh#', '#oooooooooo#', '#oooooooooo#', '#oooooooooo#', '#oooooooooo#', '############'],
  doc: ['##########', '#oooooooo#', '#ohhhhhoo#', '#oooooooo#', '#ohhhhhhh#', '#oooooooo#', '#ohhhhooo#', '#oooooooo#', '#oooooooo#', '##########'],
  canvas: ['hh.........##', 'hh.......####', '.#.......##.#', '..#.....#....', '...#...#.....', '....###......', '....#oo#.....', '....#oo#.....', '....####.....'],
  bench: ['############', '#hhhh#oo#oo#', '############', '#oooo#oo#oo#', '############', '#oooo#oo#oo#', '############'],
  search: ['..######..', '.#oooooo#.', '#oo....oo#', '#o......o#', '#o......o#', '#oo....oo#', '.#oooooo#.', '..######.#', '.......###', '........##'],
  prompt: ['#########.', '#ooooooo#.', '#ohoooo##.', '#oohooo#..', '#ohoooo#..', '#ooooooo#..', '#########..'],
};
export const art = (name, px = 6) => sprite(ART[name] || ART.doc, px);

// ---------- the mascot: a little monitor with legs ----------
const BASE = [
  '......h.......', '......#.......', '.############.', '.#oooooooooo#.', '.#oooooooooo#.', '.#oooooooooo#.', '.#oooooooooo#.', '.#oooooooooo#.',
  '.############.', '....#....#....', '...###..###...',
].map(r => r.slice(0, 14));
// eyes and mouth per mood: [frame A, frame B] as lists of [x, y, char]
const E = (...p) => p.map(([x, y]) => [x, y, 'e']);
const MOODS = {
  idle:     [[...E([4, 4], [5, 4], [4, 5], [5, 5], [8, 4], [9, 4], [8, 5], [9, 5]), ...E([6, 7], [7, 7])],
             [...E([4, 5], [5, 5], [8, 5], [9, 5]), ...E([6, 7], [7, 7])]],                                    // second frame: a blink
  thinking: [[...E([3, 4], [4, 4], [3, 5], [4, 5], [7, 4], [8, 4], [7, 5], [8, 5]), ...E([6, 7]), ['10', 1, 'h']],
             [...E([5, 4], [6, 4], [5, 5], [6, 5], [9, 4], [10, 4], [9, 5], [10, 5]), ...E([7, 7]), ['12', 1, 'h']]], // eyes look left, then right
  happy:    [[...E([5, 4], [8, 4], [4, 5], [6, 5], [7, 5], [9, 5]), ...E([4, 6], [9, 6], [5, 7], [6, 7], [7, 7], [8, 7])],
             [...E([5, 3], [8, 3], [4, 4], [6, 4], [7, 4], [9, 4]), ...E([4, 6], [9, 6], [5, 7], [6, 7], [7, 7], [8, 7])]],
  sleeping: [[...E([4, 5], [5, 5], [8, 5], [9, 5]), ['10', 1, 'h']],
             [...E([4, 5], [5, 5], [8, 5], [9, 5]), ['10', 1, 'h'], ['11', 0, 'h'], ['12', 0, 'h']]],
};
export const MOOD_NAMES = Object.keys(MOODS);
export function mascotFrame(mood = 'idle', frame = 0, px = 3) {
  const rows = BASE.map(r => r.split(''));
  for (const [x, y, c] of (MOODS[mood] || MOODS.idle)[frame % 2]) { rows[y] ||= []; rows[y][Number(x)] = c; }
  return sprite(rows.map(r => Array.from({ length: 14 }, (_, i) => r[i] || '.').join('')), px);
}
