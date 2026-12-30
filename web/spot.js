// Pointing at one task after going to it (user, 2026-12-30: it landed at the top of the list and left you to look).
// Three approved moves from the motion bench, one after another: zoom rectangles close in on the row (F5), the row wears
// marching ants, and a pixel arrow knocks at its name (F6). The first press or key sends the arrow and ants away.
// Styles in workbench.css, with the row.
import { zoomRects } from './zoom-rects.js';
import { play } from './sound.js';
import { still } from './game.js';

let wanted = null;
/** Say which task to point at once its list is open. */
export const wantTask = (fileId, id) => { wanted = { fileId, id, at: Date.now() }; };
/** The task asked for in this list, once. One asked for long ago is forgotten. */
export function wantedTask(fileId) {
  if (wanted?.fileId !== fileId || Date.now() - wanted.at > 15000) return null;
  const { id } = wanted; wanted = null; return id;
}

const ARROW = '<svg width="32" height="28" viewBox="0 0 8 7" shape-rendering="crispEdges" fill="currentColor"><path d="M3 0h1v2h4v3H4v2H3V6H2V5H1V4H0V3h1V2h1V1h1z"/></svg>';
const KNOCKS = [44, 28, 8, 18, 8, 18]; // how far off the name's end, a frame each
const FRAME = 160, STAYS = 8000;
let stop = null;

/** How far along its box the name's words end: the arrow stops there, not at the far end of an empty box. */
function wordsEnd(input) {
  const s = getComputedStyle(input), pen = document.createElement('canvas').getContext('2d');
  pen.font = s.font || `${s.fontSize} ${s.fontFamily}`;
  return input.offsetLeft + parseFloat(s.paddingLeft) + pen.measureText(input.value).width;
}

export function pointAt(row) {
  stop?.();
  const name = row.querySelector('input.name'), cell = name?.closest('.namecell');
  if (!cell) return;
  row.scrollIntoView({ block: 'center', inline: 'nearest' });
  const to = row.getBoundingClientRect(), wide = Math.min(innerWidth - 16, to.width * 1.6), tall = Math.min(innerHeight - 16, to.height * 9);
  play('expand');
  zoomRects({ left: (innerWidth - wide) / 2, top: (innerHeight - tall) / 2, width: wide, height: tall }, row);

  const arrow = document.createElement('i'), timers = [];
  arrow.className = 'spot-arrow'; arrow.setAttribute('aria-hidden', 'true'); arrow.innerHTML = ARROW;
  const mine = () => {
    stop = null; timers.forEach(clearTimeout); clearInterval(knock);
    arrow.remove(); row.classList.remove('march', 'is-spot');
    removeEventListener('pointerdown', mine, true); removeEventListener('keydown', mine, true);
  };
  stop = mine;
  let knock = 0;
  const land = () => {
    row.classList.add('march', 'is-spot');
    // past the end of the words; a name longer than its box has the arrow just outside the box, never on the words
    const from = Math.min(cell.clientWidth, Math.max(0, wordsEnd(name)));
    cell.append(arrow);
    let n = 0;
    const step = () => { arrow.style.left = `${from + KNOCKS[n++ % KNOCKS.length]}px`; };
    step();
    if (!still()) knock = setInterval(step, FRAME);
    play('pick');
    timers.push(setTimeout(mine, STAYS));
  };
  timers.push(setTimeout(land, still() ? 0 : 240)); // the rectangles are there by then
  // a press or a key and it has been found
  timers.push(setTimeout(() => { addEventListener('pointerdown', mine, true); addEventListener('keydown', mine, true); }, 300));
}

export const stopPointing = () => stop?.();
