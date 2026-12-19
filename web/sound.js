// Sound effects, made by ruido (ruido.ana.sh, MIT; vendored in web/vendor/ruido): short sounds synthesized live with Web Audio, no
// audio files. On by default; the switch is at the bottom of the left panel and in Settings. Key clicks while typing, button presses,
// toggles, menus opening and closing, and a soft loop while the model works.
import * as ruido from './vendor/ruido/index.js';

const KEY = 'benchroom.sound2';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
let state = { on: true, volume: 0.5, ...read() };
const save = () => localStorage.setItem(KEY, JSON.stringify(state));
ruido.setEnabled(state.on); ruido.setVolume(state.volume);
const listeners = new Set();
export const onSoundChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export const soundOn = () => state.on;
export const soundVolume = () => state.volume;
export const setSound = on => { state.on = !!on; ruido.setEnabled(state.on); save(); listeners.forEach(fn => fn(state.on)); if (state.on) play('toggle-on', true); };
export const setVolume = v => { state.volume = Math.min(1, Math.max(0, Number(v) || 0)); ruido.setVolume(state.volume); save(); };

// Our cue names -> ruido's eleven cues (and how hard to play them).
const CUE = {
  typing: ['type'], press: ['tap'], select: ['select'], send: ['tap', { emphasis: 'strong' }], 'toggle-on': ['toggle'], 'toggle-off': ['toggle', { pitch: -4 }],
  open: ['open'], close: ['close'], receive: ['notify'], success: ['success'], complete: ['success'], error: ['error'], processing: ['loading'],
};
const last = new Map();
const MIN_GAP = { typing: 45, press: 60 };            // ms between two plays of the same cue
const noop = () => {};

/** Play a cue once. Returns a stop() function (used for loops). `force` plays even when sound is off (the switch itself). */
export function play(name, force = false, loop = false) {
  if (!state.on && !force) return noop;
  const [cue, opts] = CUE[name] || [name];
  const now = performance.now();
  if (!loop && now - (last.get(name) || 0) < (MIN_GAP[name] || 25)) return noop;
  last.set(name, now);
  try {
    if (force && !ruido.isEnabled()) { ruido.setEnabled(true); const h = ruido.play(cue, opts); setTimeout(() => ruido.setEnabled(state.on), 600); return () => h?.stop?.(); }
    const h = loop ? ruido.start(cue, opts) : ruido.play(cue, opts);
    return () => { try { h?.stop?.(); } catch { /* already stopped */ } };
  } catch { return noop; }
}

/** Wire the sounds to the whole app once: clicks, typing, toggles, menus and the model's work. */
export function installSound(host) {
  addEventListener('pointerdown', () => { ruido.unlock?.(); }, { capture: true, once: true });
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
