// The model bay (user, 2026-12-27: "something's running" while a model loads, unloads or is switched). Disk on one
// side, the model's memory on the other, packets running between them in the direction things are going. The block of
// cells in the middle is the model: it fills from its centre as LM Studio reports progress, and drains from its edge.
// Nothing is made up: a percentage shows only when LM Studio prints one. Styles in model-stage.css (Boot Sequence).
import { h, icon } from './ui.js';
import { still } from './game.js';
import { play } from './sound.js';
import { moveIcon } from './icon-life.js';
import { BLEEPS, LOOPS } from './bleeps.js';

const SIDE = 9, CELLS = SIDE * SIDE, FRAME = 160, LEAST = 2400;
// the order cells fill in: from the centre out, ring by ring
const ORDER = [...Array(CELLS).keys()].sort((a, b) => {
  const at = i => { const x = i % SIDE - 4, y = Math.floor(i / SIDE) - 4; return [Math.max(Math.abs(x), Math.abs(y)), Math.atan2(y, x)]; };
  const [ra, ta] = at(a), [rb, tb] = at(b);
  return ra - rb || ta - tb;
});
const HEAD = { ready: 'In memory', empty: 'Memory empty', offline: 'No signal', checking: 'Looking', loading: 'Loading', unloading: 'Unloading', switching: 'Switching', failed: 'It stopped' };
const PICTURE = { ready: 'check', empty: 'model', offline: 'warn', checking: 'search', loading: 'download', unloading: 'up', switching: 'retry', failed: 'warn' };
const BUSY = new Set(['loading', 'unloading', 'switching', 'checking']);

export function createModelStage() {
  const cells = Array.from({ length: CELLS }, () => h('i'));
  const word = h('span.ms-word'), pic = h('span.ms-pic', { 'aria-hidden': 'true' });
  const pct = h('span.ms-pct'), clock = h('span.ms-clock');
  const lane = n => h(`div.ms-lane.l${n}`, { 'aria-hidden': 'true' }, Array.from({ length: 10 }, (_, i) => h('i', { style: `--i:${i}` })));
  const fromName = h('b'), toName = h('b');
  const disk = h('div.ms-bay.disk', h('span.ms-label', 'Disk'), h('div.ms-stack', { 'aria-hidden': 'true' }, Array.from({ length: 6 }, (_, i) => h('i', { style: `--i:${i}` }))), fromName);
  const core = h('div.ms-bay.core', h('span.ms-label', 'Memory'),
    h('div.ms-frame', { 'aria-hidden': 'true' }, h('span.ms-corners', h('i'), h('i'), h('i'), h('i')), h('div.ms-grid', cells), h('i.ms-scan')), toName);
  const feed = h('span.ms-feed');
  const eq = h('div.ms-eq', { 'aria-hidden': 'true' }, Array.from({ length: 40 }, (_, i) => h('i', { style: `--i:${i % 8}` })));
  const el = h('div.ms', { 'data-phase': 'checking' },
    h('div.ms-head', { role: 'status' }, pic, word, h('span.ms-gap'), pct, clock),
    h('div.ms-floor', disk, h('div.ms-lanes', lane(1), lane(2), lane(3)), core),
    eq,
    h('div.ms-line', h('span.ms-prompt', { 'aria-hidden': 'true' }, '>'), feed, h('i.ms-caret', { 'aria-hidden': 'true' })));

  let phase = '', filled = 0, target = 0, step = 0, timer = null, since = 0, held = null, said = '', hum = null;

  const paint = () => {
    const head = phase === 'loading' || phase === 'switching';
    ORDER.forEach((c, n) => {
      cells[c].className = n < filled ? 'on' : '';
      // the edge of what is arriving or leaving flickers between two shades
      if (BUSY.has(phase) && n >= filled - 1 && n < filled + 6) cells[c].className = (n + step) % 3 ? (n < filled ? 'on' : 'half') : 'half';
    });
    el.classList.toggle('is-head', head);
  };
  const tick = () => {
    step++;
    if (filled < target) filled = Math.min(target, filled + Math.max(1, Math.ceil((target - filled) / 8)));
    else if (filled > target) filled = Math.max(target, filled - Math.max(1, Math.ceil((filled - target) / 8)));
    paint();
    if (!BUSY.has(phase) && filled === target) { clearInterval(timer); timer = null; paint(); }
  };
  const run = () => { if (still()) { filled = target; paint(); return; } timer ||= setInterval(tick, FRAME); };

  function show(next) {
    const was = phase;
    phase = next.phase;
    el.dataset.phase = phase;
    word.textContent = HEAD[phase];
    fromName.textContent = next.from || next.name || '—';
    toName.textContent = phase === 'empty' || phase === 'offline' ? 'nothing' : next.name || '—';
    if (was !== phase) {
      pic.innerHTML = icon(PICTURE[phase], 21); moveIcon(pic.firstElementChild);
      if (BUSY.has(phase)) since = performance.now();
      hum?.(); hum = null;
      if (BUSY.has(phase) && phase !== 'checking') hum = LOOPS.loading();
      if (was && phase === 'loading') BLEEPS.loadStart();
      if (was && phase === 'switching') BLEEPS.switch();
      if (was && phase === 'unloading') BLEEPS.unload();
      if (was && phase === 'failed') BLEEPS.stuck();
      if (was && was !== 'checking' && phase === 'offline') BLEEPS.offline();
      if (was === 'offline' && (phase === 'ready' || phase === 'empty')) BLEEPS.online();
      if (BUSY.has(was) && was !== 'checking' && (phase === 'ready' || phase === 'empty')) play('success');
      // a switch starts from the old model, still in memory
      if (phase === 'switching') filled = CELLS;
      if (phase === 'unloading') filled = filled || CELLS;
    }
    // where the block is heading: known progress, or a little at a time while nobody says
    if (phase === 'ready') target = CELLS;
    else if (phase === 'unloading' || phase === 'empty' || phase === 'offline' || phase === 'failed') target = 0;
    else if (phase === 'switching') target = next.progress == null ? 9 : Math.max(9, Math.round(CELLS * next.progress / 100));
    else target = next.progress == null ? 25 : Math.max(1, Math.round(CELLS * next.progress / 100));
    run();
  }

  return {
    el,
    /** next: { phase, name, from, progress, seconds, line } */
    set(next) {
      clearTimeout(held);
      // a quick job is still seen happening before it is called done
      const left = BUSY.has(phase) && phase !== 'checking' && !BUSY.has(next.phase) && !still() ? LEAST - (performance.now() - since) : 0;
      if (left > 0) held = setTimeout(() => show(next), left); else show(next);
      pct.textContent = BUSY.has(next.phase) && next.progress != null ? `${Math.round(next.progress)}%` : '';
      clock.textContent = BUSY.has(next.phase) ? next.seconds || '' : '';
      const line = next.line || '';
      if (line !== said) { said = line; feed.textContent = line; }
    },
    destroy() { clearInterval(timer); clearTimeout(held); hum?.(); },
  };
}
