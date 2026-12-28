// The pixel folder and the pixel file (user's picture, 2026-12-28): drawn cell by cell so every state is a whole new
// frame, never a tween. Cells are 2px for a folder, 1px for a file. Motion: 40ms frames for arriving and leaving,
// 80ms for the rest (user, 2026-12-28: twice as quick as the rest of the app).
import { ICONS } from './icons.js';
import { still } from './game.js';

export const FOLDER_COLOURS = {
  yellow: { y: '#F8C537', h: '#FFEC8A', o: '#E8902E', b: '#A85A28' },
  teal: { y: '#14D3A8', h: '#A6F5E2', o: '#0C9C7C', b: '#0A6B55' },
  blue: { y: '#55CDDA', h: '#C4F4F9', o: '#2F97A8', b: '#1F6675' },
  pink: { y: '#D98BC9', h: '#F8CDEF', o: '#B25FA2', b: '#7A3D6E' },
  green: { y: '#57DB87', h: '#C3F7D4', o: '#35A862', b: '#246F43' },
  red: { y: '#F0645C', h: '#FFC0BA', o: '#C23A33', b: '#832520' },
};
const INK = '#111014', PAPER = '#FFFFFF', SHADE = '#C9C4BE';

/* ---------- a grid of cells, painted in layers, each with its own black outline ---------- */
function canvas(w, h) {
  const at = new Map();
  const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < w && y < h) at.set(y * w + x, c); };
  return {
    w, h, at, put,
    /** cells: [x, y, colour] */
    layer(cells) {
      const mine = new Set(cells.map(([x, y]) => `${x},${y}`));
      for (const [x, y] of cells) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!mine.has(`${x + dx},${y + dy}`)) put(x + dx, y + dy, INK);
      for (const [x, y, c] of cells) put(x, y, c);
    },
  };
}
const rect = (x0, y0, x1, y1, colour) => {
  const out = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push([x, y, typeof colour === 'function' ? colour(x, y) : colour]);
  return out;
};
/** One path for each colour, runs of cells joined. keep(x, y) and move(x, y) let the frames take it apart. */
function paths(g, keep, move) {
  const by = new Map();
  for (let y = 0; y < g.h; y++) {
    let run = null;
    const close = () => { if (!run) return; const [dx, dy] = move ? move(run.x, y) : [0, 0]; by.set(run.c, `${by.get(run.c) || ''}M${run.x + dx} ${y + dy}h${run.n}v1h-${run.n}z`); run = null; };
    for (let x = 0; x < g.w; x++) {
      const c = g.at.get(y * g.w + x);
      if (!c || (keep && !keep(x, y))) { close(); continue; }
      // while it is in pieces, runs stop at the block's edge, so each block can fall on its own
      if (run && run.c === c && !(move && x % 4 === 0)) run.n++; else { close(); run = { x, c, n: 1 }; }
    }
    close();
  }
  return [...by].map(([c, d]) => `<path fill="${c}" d="${d}"/>`).join('');
}
const svg = (w, h, cell, body, cls) => `<svg class="${cls}" width="${w * cell}" height="${h * cell}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;

/* ---------- the folder ---------- */
const W = 38, H = 33;
/** Flat, seen straight on, traced cell for cell from the user's picture (2026-12-28): the front with its stepped tab,
 *  the edge of each paper down its right, the back cover's edge last, one strip of floor along the bottom.
 *  count 0..3: papers in it, one a file. open 0..3: the front tilts towards you and the papers come out a little. build 0..1: how much of it
 *  exists. fall 0..4: coming apart. drop: the front paper is on its way in, this many cells above its place. squash: the
 *  front's one bounce. */
export function folderSvg({ colour = 'yellow', icon = null, count = 0, open = 0, build = 1, fall = 0, drop = null, squash = 0, cell = 2 } = {}) {
  const c = FOLDER_COLOURS[colour] || FOLDER_COLOURS.yellow;
  const g = canvas(W, H);
  const n = Math.max(0, Math.min(3, count));
  const x0 = 3 + (3 - n), y0 = 8;      // thin ones stay in the middle of their box
  const edge = x0 + 23 + n * 2;        // the back cover's edge, one paper further right for each file
  const at = (cells, colour_) => cells.map(([x, y]) => [x0 + x, y0 + y, colour_]);

  // the back cover: its edge on the right, and the bit of its tab that shows behind the front's
  const back = rect(edge, y0 + 7 + n, edge, y0 + 22, c.b)
    .concat(at([[11, 1], [12, 1], [13, 1], [14, 1], [12, 2], [13, 2], [14, 2], [15, 2]], c.b));
  g.layer(back);
  for (const [x, y] of [[10, 0], [16, 1], [17, 2]]) g.put(x0 + x, y0 + y, INK); // the picture's heavier corners
  // the papers, furthest first; tilted, they slide up out of it
  const rise = [0, 3, 5, 6][open] || 0;
  for (let i = n - 1; i >= 0; i--) {
    // one on its way in is the front sheet itself, coming straight down into its own place: it never crosses another
    const above = i === 0 && drop ? drop : 0;
    g.layer(rect(x0 + 9, y0 + 6 + i - Math.max(0, rise - i) - above, x0 + 23 + i * 2, y0 + 21 - above, PAPER));
  }
  // the front: tilted, each row leans a little further out than the one under it. Only the front, so the papers stay crisp
  const tilt = y => Math.round((Math.max(0, y0 + 22 - y) * Math.min(open, 3)) / 22);
  const top = x => (x <= 9 ? 1 : x === 10 ? 2 : x === 11 ? 3 : x <= 18 ? 4 : x - 14); // its top edge, down from the tab
  const front = [];
  for (let x = 1; x <= 21; x++) {
    for (let y = top(x) + squash; y <= 22; y++) front.push([x0 + x - tilt(y0 + y), y0 + y, y === top(x) + squash || x === 21 ? c.h : x === 1 ? c.o : c.y]);
  }
  g.layer(front);
  for (let x = x0 + 1; x <= edge; x++) { g.put(x, y0 + 22, c.o); g.put(x, y0 + 23, INK); } // the floor, unbroken
  const noise = (x, y) => (x * 7 + y * 13 + ((x * y) % 5)) % 7;
  const keep = build < 1 ? (x, y) => (H - y) + noise(x, y) <= build * (H + 6) : fall ? (x, y) => noise(x >> 2, y >> 2) >= fall * 2 - 2 : null;
  const move = fall ? (x, y) => [((x >> 2) - 4) * Math.floor(fall / 2), Math.floor((fall * fall * (1 + noise(x >> 2, y >> 2))) / 5)] : null;
  let body = paths(g, keep, move);
  if (icon && build >= 1 && !fall) body += `<path transform="translate(${x0 + 4 - tilt(y0 + 14)} ${y0 + 7 + squash})" fill="${c.b}" d="${icon}"/>`;
  return svg(W, H, cell, body, 'px-folder');
}

/** The path of an icon the app ships, for the front of a folder (the whole pack is fetched only when one isn't here). */
export function appIconPath(name) {
  const s = ICONS[name];
  return s ? [...s.matchAll(/ d="([^"]+)"/g)].map(m => m[1]).join('') : null;
}

/* ---------- the file ---------- */
const BAND = { page: '#55CDDA', workbench: '#FFAC2F', plan: '#57DB87', canvas: '#D98BC9' };
/** frame: fold 0|1 (the corner lifts), build 0..1 (printed from the top), shred 0..4. */
export function fileSvg({ kind = 'page', fold = 0, build = 1, shred = 0, cell = 1 } = {}) {
  const g = canvas(20, 25);
  const cut = 5 + fold * 2;
  const sheet = [];
  for (let y = 1; y <= 23; y++) for (let x = 2; x <= 17; x++) {
    if (x - (17 - cut) > y - 1 + 0 && x > 17 - cut && y < 1 + cut) continue; // the corner that is folded away
    sheet.push([x, y, y >= 19 ? BAND[kind] || SHADE : x === 2 ? SHADE : PAPER]);
  }
  g.layer(sheet);
  g.layer(rect(17 - cut + 1, 2, 17 - cut + 1, cut, SHADE).concat(rect(17 - cut + 2, cut, 16, cut, SHADE)));
  const ink = (x0, y0, x1, y1, col = INK) => rect(x0, y0, x1, y1, col).forEach(([x, y]) => g.put(x, y, col));
  if (kind === 'page') { ink(5, 7, 10, 8); ink(5, 11, 14, 11); ink(5, 13, 13, 13); ink(5, 15, 14, 15); ink(5, 17, 10, 17); }
  else if (kind === 'workbench') for (const y of [8, 12, 16]) { ink(4, y - 1, 6, y + 1); ink(5, y, 5, y, y === 16 ? PAPER : BAND.workbench); ink(9, y, y === 12 ? 13 : 15, y); }
  else if (kind === 'canvas') { ink(4, 7, 8, 11, BAND.canvas); ink(11, 10, 15, 14, BAND.plan); ink(5, 14, 8, 17, BAND.page); ink(9, 9, 10, 9); ink(10, 10, 10, 11); }
  else { ink(4, 8, 15, 9, BAND.plan); for (const y of [12, 15]) for (const x of [4, 7, 10, 13]) ink(x, y, x + 1, y + 1, x === 10 && y === 12 ? BAND.workbench : SHADE); }
  const keep = build < 1 ? (x, y) => y <= build * 25 : null;
  const move = shred ? (x) => [0, ((x >> 2) % 2 ? 2 : -1) * shred + shred * shred] : null;
  return svg(20, 25, cell, paths(g, shred > 2 ? (x, y) => (x + y) % (shred - 1) === 0 : keep, move), 'px-file');
}

/* ---------- playing frames: whole pictures, one after another ---------- */
const playing = new WeakMap();
/** frames: strings of SVG. The last one stays. Resolves when it is done; a newer play on the same box wins. */
export function frames(box, list, ms = 80) {
  clearTimeout(playing.get(box));
  if (still()) { box.innerHTML = list[list.length - 1]; return Promise.resolve(); }
  return new Promise(done => {
    let n = 0;
    const step = () => { box.innerHTML = list[n]; if (++n < list.length) playing.set(box, setTimeout(step, ms)); else playing.set(box, setTimeout(done, ms)); };
    step();
  });
}
