// Touch (user, 2026-12-28). A finger on a button: it grows a little and its neighbours move out of its way, and all of
// it comes back when the finger lifts. A small button can be touched over 44px without looking any bigger. Only for
// touch and pen; a mouse has hover. Frames are held, never tweened. It moves with `scale` and `translate`, so layout
// stays put and nothing else's `transform` is disturbed. See docs/DESIGN-SYSTEM.md ("Touch").
import { still } from './game.js';

const PRESSABLE = 'button:not(:disabled), a[href], summary, [role="button"], [role="menuitem"], [role="tab"], [role="switch"]';
const OWN = 'input, textarea, select, label, canvas, .namecell, [contenteditable="true"]'; // a touch here is never handed to a button
const REACH = 44;   // the smallest a touch area is
const FRAME = 80;
const BIG = r => r.width > 480 || r.height > 160;

const deepAt = (x, y) => {
  let el = document.elementFromPoint(x, y);
  while (el?.shadowRoot) { const inner = el.shadowRoot.elementFromPoint(x, y); if (!inner || inner === el) break; el = inner; }
  return el;
};
/** The small button a touch just missed, if it landed on bare ground within its 44px. */
function near(target, x, y) {
  if (!target?.closest || target.closest(PRESSABLE) || target.closest(OWN) || /pointer|grab/.test(getComputedStyle(target).cursor)) return null;
  let best = null, least = Infinity;
  for (const r of [6, 12]) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const el = deepAt(x + dx * r, y + dy * r)?.closest(PRESSABLE);
    if (!el) continue;
    const b = el.getBoundingClientRect(), mx = Math.max(0, (REACH - b.width) / 2), my = Math.max(0, (REACH - b.height) / 2);
    if (x < b.left - mx || x > b.right + mx || y < b.top - my || y > b.bottom + my) continue;
    const d = Math.hypot(x - (b.left + b.width / 2), y - (b.top + b.height / 2));
    if (d < least) { least = d; best = el; }
  }
  return best;
}

/** Each neighbour in the same box, and which way it gives way. */
function neighbours(el, b) {
  return [...(el.parentElement?.children || [])].filter(n => n !== el).map(n => {
    const r = n.getBoundingClientRect();
    if (!r.width || BIG(r)) return null;
    const gx = Math.max(r.left - b.right, b.left - r.right), gy = Math.max(r.top - b.bottom, b.top - r.bottom);
    if (gy < 0 && gx >= 0 && gx <= 16) return [n, r.left > b.left ? '4px 0px' : '-4px 0px'];
    if (gx < 0 && gy >= 0 && gy <= 16) return [n, r.top > b.top ? '0px 4px' : '0px -4px'];
    return null;
  }).filter(Boolean).slice(0, 8);
}

// two frames out, held until let go
const out = (el, key, mid, full) => el.animate([{ [key]: mid, easing: 'step-end' }, { [key]: full, offset: 0.5, easing: 'step-end' }, { [key]: full }], { duration: FRAME * 2, fill: 'forwards' });
function press(el) {
  const b = el.getBoundingClientRect();
  if (still() || !b.width || BIG(b) || el.closest('[contenteditable="true"]')) return () => {};
  const grow = Math.min(0.12, 8 / Math.max(b.width, b.height));
  const held = [[el, 'scale', String(1 + grow / 2), String(1 + grow), '1'], ...neighbours(el, b).map(([n, by]) => [n, 'translate', by, by, '0px 0px'])]
    .map(([n, key, mid, full, rest]) => ({ n, key, mid, rest, run: out(n, key, mid, full) }));
  return () => held.forEach(({ n, key, mid, rest, run }) => { // and back, by way of the middle frame
    run.cancel();
    n.animate([{ [key]: mid, easing: 'step-end' }, { [key]: rest, offset: 0.5, easing: 'step-end' }, { [key]: rest }], { duration: FRAME * 2 });
  });
}

let type = 'mouse', finger = null;
function let_go(tapped) {
  if (!finger) return;
  const f = finger; finger = null;
  clearTimeout(f.wait);
  if (!f.release && tapped) f.release = press(f.el); // a tap quicker than the wait still shows
  if (f.release) setTimeout(f.release, Math.max(0, f.since + FRAME * 2 - performance.now()));
}
addEventListener('pointerdown', e => {
  type = e.pointerType;
  if (type === 'mouse' || !e.isPrimary) return;
  let_go(false);
  const at = e.composedPath()[0], el = at.closest?.(PRESSABLE) || near(at, e.clientX, e.clientY);
  if (!el) return;
  const f = finger = { el, x: e.clientX, y: e.clientY, since: performance.now(), release: null };
  f.wait = setTimeout(() => { f.since = performance.now(); f.release = press(el); }, 60); // a scroll that starts here shows nothing
}, true);
addEventListener('pointermove', e => { if (finger && Math.hypot(e.clientX - finger.x, e.clientY - finger.y) > 8) let_go(false); }, true);
addEventListener('pointerup', () => let_go(true), true);
addEventListener('pointercancel', () => let_go(false), true);
addEventListener('click', e => {
  if (type === 'mouse' || !e.isTrusted) return;
  const el = near(e.composedPath()[0], e.clientX, e.clientY);
  if (!el) return;
  e.preventDefault(); e.stopPropagation(); el.click();
}, true);
document.body.addEventListener('click', () => {}); // iPhone only sends a click from bare ground if something listens
