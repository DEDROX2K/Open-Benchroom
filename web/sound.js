// Sound effects: the "Mechanical" feel from UI SFX (uisfx.com, audio CC0; files in web/sfx). Off by default.
// Key clicks while typing, button presses, toggles, menus opening and closing, and a soft loop while the model works.
const KEY = 'benchroom.sound';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
let state = { on: false, volume: 0.5, ...read() };
const save = () => localStorage.setItem(KEY, JSON.stringify(state));
export const soundOn = () => state.on;
export const soundVolume = () => state.volume;
export const setSound = on => { state.on = !!on; save(); if (on) play('toggle-on', true); };
export const setVolume = v => { state.volume = Math.min(1, Math.max(0, Number(v) || 0)); save(); };

let ctx = null;
const buffers = new Map(), last = new Map();
const MIN_GAP = { typing: 45, press: 60 };            // ms between two plays of the same cue
const GAIN = { typing: 0.55, press: 0.8, processing: 0.35 };

function context() {
  if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC(); }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
async function buffer(name) {
  if (!buffers.has(name)) {
    buffers.set(name, fetch(new URL(`sfx/${name}.mp3`, document.baseURI)).then(r => r.arrayBuffer()).then(b => context().decodeAudioData(b)).catch(() => null));
  }
  return buffers.get(name);
}
/** Play a cue once. Returns a stop() function (used for loops). `force` plays even when sound is off (the switch itself). */
export function play(name, force = false, loop = false) {
  if ((!state.on && !force) || !context()) return () => {};
  const now = performance.now();
  if (!loop && now - (last.get(name) || 0) < (MIN_GAP[name] || 25)) return () => {};
  last.set(name, now);
  let src = null, stopped = false;
  buffer(name).then(buf => {
    if (!buf || stopped) return;
    src = ctx.createBufferSource(); src.buffer = buf; src.loop = loop;
    const g = ctx.createGain(); g.gain.value = state.volume * (GAIN[name] ?? 1);
    src.connect(g).connect(ctx.destination); src.start();
  });
  return () => { stopped = true; try { src?.stop(); } catch { /* already stopped */ } };
}

/** Wire the sounds to the whole app once: clicks, typing, toggles, menus and the model's work. */
export function installSound(host) {
  const clickable = 'button, a[href], [role="option"], [role="button"], .opts > *, summary, select';
  addEventListener('pointerdown', e => {
    if (!state.on || e.button !== 0) return;
    const t = e.target.closest?.(clickable);
    if (t && !t.disabled && !t.classList.contains('tg')) play('press');
  }, true);
  addEventListener('click', e => {
    const t = e.target.closest?.('.tg');
    if (t) play(t.getAttribute('aria-checked') === 'true' ? 'toggle-on' : 'toggle-off');
  }, true);
  addEventListener('keydown', e => {
    if (!state.on || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!e.target.closest?.('input, textarea, [contenteditable="true"], .ProseMirror')) return;
    if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Enter') play('typing');
  }, true);
  // menus, the command window, popups and toasts: a sound when they appear, another when the command window closes
  new MutationObserver(list => {
    if (!state.on) return;
    for (const m of list) {
      for (const n of m.addedNodes) if (n.nodeType === 1 && n.matches?.('.menu, .cmd, .pop, #toast, .dlg-scrim')) play('open');
      for (const n of m.removedNodes) if (n.nodeType === 1 && n.matches?.('.cmd')) play('close');
    }
  }).observe(document.body, { childList: true });
  // the model: a quiet loop while it works, then a sound for how it went
  let loopStop = null, busy = 0;
  const stopLoop = () => { loopStop?.(); loopStop = null; };
  host.on('request.queued', () => { busy++; });
  host.on('request.started', () => { if (state.on && !loopStop) loopStop = play('processing', false, true); });
  host.on('run.finished', p => { busy = Math.max(0, busy - 1); if (!busy) stopLoop(); play(p?.status === 'error' ? 'error' : 'receive'); });
}
