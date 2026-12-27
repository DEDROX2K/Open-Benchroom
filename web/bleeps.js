// Sounds for the moments tonette has none for. Every other moment keeps the
// sound it has (user, 2026-12-27: those are subtle and soft, sharp synth ticks hurt). So these are made from the same
// pack, lower, darker and quieter; the slow ticks too. The app and the website both use them.
import * as tonette from './vendor/tonette/index.js';
import { SOUNDS } from './sound.js';

/** One of today's sounds, only ever made softer, `wait` ms from now. */
function like(name, change = {}, wait = 0) {
  const s = SOUNDS[name];
  const shaped = { ...s, ...change, volume: s.volume * (change.volume ?? 0.6), filter: 'lowpass', cutoff: change.cutoff ?? 900, click: s.click * (change.click ?? 0.2), attack: Math.max(s.attack, change.attack ?? 8), metal: 0, vary: 0 };
  if (!(navigator.userActivation?.hasBeenActive ?? true)) return;   // a browser is silent until the first press
  const go = () => { if (change.claim !== false) tonette.claim(); try { tonette.play(shaped); } catch { /* the browser may refuse audio */ } };
  if (wait) setTimeout(go, wait); else go();
}
const tick = (wait = 0, volume = 0.3, claim) => like('tap', { pitch: 230, volume, decay: 45, click: 0, claim }, wait);
const ticks = (waits, volume) => waits.forEach(w => tick(w, volume));
const land = (wait = 0, pitch = 200, volume = 0.5) => like('expand', { pitch, volume, decay: 130 }, wait);

export const BLEEPS = {
  hover: () => tick(0, 0.15, false),
  disabled: () => ticks([0, 130], 0.25),
  stepper: () => tick(),
  menuClose: () => like('expand', { pitch: 200, bend: 3 }),
  dialogClose: () => like('expand', { pitch: 170, bend: 3 }),
  born: () => tick(0, 0.2, false),
  tooltip: () => tick(0, 0.12),
  scrollEnd: () => like('drop', { pitch: 120, volume: 0.3 }),
  enter: () => like('type', { pitch: 200, volume: 0.9 }),
  focus: () => like('type', { pitch: 220, volume: 0.4 }),
  word: () => like('type', { pitch: 180, volume: 0.3, claim: false }),
  redo: () => like('undo'),
  paste: () => like('drop', { pitch: 150, volume: 0.45 }),
  slot: () => tick(0, 0.2),
  flyHome: () => like('drop', { pitch: 140, volume: 0.45 }),
  resize: () => tick(0, 0.2),
  pin: () => like('drop', { pitch: 170, volume: 0.55 }),
  download: () => { ticks([0, 220]); land(440, 180); },
  thinking: () => ticks([0, 400], 0.2),
  loadStart: () => { land(0, 180); ticks([420, 840]); },
  stuck: () => ticks([0, 300, 1200, 1500]),
  unload: () => { ticks([0, 300, 700]); land(1150, 150); },
  switch: () => { ticks([0, 280]); land(580, 210); },
  offline: () => { land(0, 190); land(220, 150); },
  online: () => { land(0, 150); land(220, 200); },
  blips: () => ticks([0, 90, 180, 270], 0.2),
  eye: () => ticks([0, 110], 0.18),
  line: () => ticks([0, 150], 0.22),
  signIn: () => like('success', { pitch: 260, cutoff: 1100 }),
  quote: () => like('lift', { pitch: 200 }),
};

/** Things that go on for as long as something is happening: nothing but slow, soft ticks. Each returns stop(). */
const every = (ms, turn) => { turn(); const timer = setInterval(turn, ms); return () => clearInterval(timer); };
export const LOOPS = {
  loading: () => every(800, () => tick(0, 0.3)),
  writing: () => every(1400, () => tick(0, 0.2)),
  waiting: () => every(2000, () => tick(0, 0.18)),
};
