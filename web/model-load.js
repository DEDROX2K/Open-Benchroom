// The model's five states (user, 2027-01-01): nothing loaded, loading (from the press), running, unloading. The one
// picture: the model is 36 layers, each a square, and loading moves them off the disk into memory a square at a time.
// `modelLoad()` only draws what it is told (`set`); whoever knows what LM Studio is doing feeds it. Styles in
// model-load.css. Nothing here talks to the model.
import { h, icon } from './ui.js';
import { still } from './game.js';

export const LAYERS = 36;
export const STAGES = ['Read header', 'Map weights', 'Place layers', 'Reserve context', 'Warm up', 'Ready'];
const MEMORY = [['base', 'System and apps'], ['weights', 'Model'], ['context', 'Context'], ['scratch', 'Working space']];
const gb = mb => `${(mb / 1024).toFixed(2)} GB`;

export function modelLoad() {
  const word = h('span.ml-word', { role: 'status' });
  let pressed = null;
  const go = h('button.ml-go', { type: 'button', on: { click: () => pressed?.() } });
  const title = h('h2'), fileName = h('span.ml-file');
  const stages = STAGES.map((label, i) => h('li.ml-stage', h('i'), h('span.ml-n', String(i + 1)), h('span', label)));

  // three trays of the same 36 places: a layer is in exactly one of them
  const tray = (kind, title) => {
    const cells = Array.from({ length: LAYERS }, () => h('i'));
    const count = h('span.ml-count');
    return { cells, count, el: h(`section.ml-tray.${kind}`, h('header', h('h3', title), count), h('div.ml-cells', { 'aria-hidden': 'true' }, cells)) };
  };
  const disk = tray('disk', 'On disk'), gpu = tray('gpu', 'Graphics card'), ram = tray('ram', 'Memory');

  const parts = MEMORY.map(([k]) => h(`i.${k}`));
  const used = h('span.ml-count'), keys = MEMORY.map(([k, label]) => h('span.ml-key', h(`i.${k}`), label, h('b')));
  const slots = Array.from({ length: 32 }, () => h('i'));
  const room = h('span.ml-count'), roomMore = h('p.ml-fine');
  const line = h('p.ml-line'), said = h('span.ml-said'), rate = h('span.ml-count');
  const log = h('ol.ml-log', { hidden: true });
  const more = h('button.ml-more', { type: 'button', 'aria-expanded': 'false', on: { click: () => { log.hidden = !log.hidden; more.setAttribute('aria-expanded', String(!log.hidden)); more.textContent = log.hidden ? 'Show the log' : 'Hide the log'; log.scrollTop = log.scrollHeight; } } }, 'Show the log');

  const el = h('div.ml',
    h('header.ml-head', h('div.ml-who', title, fileName), word, go),
    h('ol.ml-stages', stages),
    h('div.ml-trays', disk.el, gpu.el, ram.el),
    h('section.ml-block', h('header', h('h3', 'Memory used'), used), h('div.ml-bar', parts), h('div.ml-keys', keys)),
    h('section.ml-block', h('header', h('h3', 'Room to remember'), room), h('div.ml-slots', { 'aria-hidden': 'true' }, slots), roomMore),
    h('section.ml-block', h('header', h('h3', 'First words'), rate), h('p.ml-words', said)),
    h('section.ml-block', h('div.ml-tail', line, more), log));

  let state = '', was = [], logged = '', looks = '';
  /** `s`: { state, word, name, file, go {label, icon, cls, disabled, run}, stage (0..5, -1 none), moved (layers off the disk), gpuLayers, memory {base, weights, context,
   *  scratch, total} in MB, context {tokens, reserved 0..1, note}, words, rate, log [text] } */
  function set(s) {
    if (s.state !== state) {
      state = s.state; el.dataset.state = state;
    }
    word.textContent = s.word;
    title.textContent = s.name;
    fileName.textContent = s.file;
    pressed = s.go.run;
    // only redrawn when it changes, so a press isn't lost on a button swapped under it
    const now = [s.go.label, s.go.icon, s.go.cls, s.go.disabled].join();
    if (now !== looks) {
      looks = now;
      go.disabled = !!s.go.disabled;
      go.className = `ml-go${s.go.cls ? ` ${s.go.cls}` : ''}`;
      go.replaceChildren(h('span', { html: icon(s.go.icon, 14) }), s.go.label);
    }
    stages.forEach((e, i) => e.dataset.is = i < s.stage ? 'done' : i === s.stage ? (state === 'running' ? 'done' : 'now') : 'next');
    // each layer's place: 0 disk, 1 graphics card, 2 memory
    const at = Array.from({ length: LAYERS }, (_, i) => (i >= s.moved ? 0 : i < s.gpuLayers ? 1 : 2));
    // a square lands when it moves by itself; a jump to another state is simply there
    const walking = !still() && was.length > 0 && at.filter((w, i) => was[i] !== w).length <= 2;
    at.forEach((where, i) => {
      [disk, gpu, ram].forEach((t, k) => {
        const c = t.cells[i], on = k === where;
        c.classList.toggle('on', on);
        c.classList.toggle('new', on && walking && was[i] !== where);
      });
    });
    was = at;
    const count = k => at.filter(w => w === k).length;
    disk.count.textContent = `${count(0)}`; gpu.count.textContent = `${count(1)}`; ram.count.textContent = `${count(2)}`;
    gpu.el.classList.toggle('none', !s.gpuLayers);

    const m = s.memory, sum = m.base + m.weights + m.context + m.scratch;
    parts.forEach((p, i) => { p.style.width = `${m[MEMORY[i][0]] / m.total * 100}%`; });
    keys.forEach((k, i) => { k.lastChild.textContent = gb(m[MEMORY[i][0]]); });
    used.textContent = `${gb(sum)} of ${(m.total / 1024).toFixed(0)} GB`;

    const c = s.context;
    slots.forEach((e, i) => e.classList.toggle('on', i < Math.round(c.reserved * slots.length)));
    room.textContent = `${c.tokens.toLocaleString()} tokens`;
    roomMore.textContent = c.note;

    said.textContent = s.words || (state === 'empty' ? 'Quiet until a model is loaded.' : '…');
    said.classList.toggle('quiet', !s.words);
    rate.textContent = s.rate || '';

    const all = s.log.join('\n');
    if (all !== logged) { logged = all; log.replaceChildren(...s.log.map(text => h('li', text))); }
    line.textContent = s.log.at(-1) || '';
    if (!log.hidden) log.scrollTop = log.scrollHeight;
  }

  // running: a square in memory blinks now and then, so it is seen to be awake
  const blink = setInterval(() => {
    if (!el.isConnected || state !== 'running' || still()) return;
    const lit = [...gpu.cells, ...ram.cells].filter(c => c.classList.contains('on'));
    const c = lit[Math.floor(Math.random() * lit.length)];
    if (!c) return;
    c.classList.add('wink'); setTimeout(() => c.classList.remove('wink'), 320);
  }, 700);

  return { el, set, destroy: () => clearInterval(blink) };
}
