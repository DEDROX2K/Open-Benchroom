// Interface sounds, made live with Web Audio by tonette (MIT; the engine is vendored in web/vendor/tonette, see
// scripts/vendor-tonette.js). No audio files. On by default; the switch is at the bottom of the left panel and in Settings.
// The sounds are the pack's own; the app only sets how loud.
// tonette hears presses on its own (buttons, checkboxes, radios, tabs, menus, dialogs, sliders). What only the code knows,
// like whether a save worked or something was deleted, is played with play().
import * as tonette from './vendor/tonette/index.js';
import { buzz } from './haptics.js';

const KEY = 'benchroom.sound2';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
let state = { on: true, volume: 0.6, ...read() };
const save = () => localStorage.setItem(KEY, JSON.stringify(state));

// The pack's own sounds, used as they are (user, 2026-12-29); only the whole app is turned down.
const LEVEL = 0.5;
const PACK = tonette.sounds;
export const SOUNDS = { ...PACK, done: PACK.complete, pick: PACK.select };

// Arriving somewhere: six quick steps, each a little higher (the one sound of our own, the user's favourite).
const step = (pitch, decay) => ({ ...PACK.expand, pitch, decay, volume: 0.25, cutoff: 1100, attack: 14, click: 0, room: 0 });
const ARRIVAL = [[220, 120, 0], [262, 120, 100], [294, 120, 200], [330, 120, 340], [392, 120, 440], [440, 320, 560]];
let arrived = 0, introduced = false;
const audible = () => state.on && (navigator.userActivation?.hasBeenActive ?? true); // a browser is silent until the first press
export function arrive() {
  tonette.claim(); // instead of the press that led here
  if (!audible() || performance.now() - arrived < 1200) return;
  arrived = performance.now();
  for (const [pitch, decay, at] of ARRIVAL) setTimeout(() => { try { tonette.play(step(pitch, decay)); } catch { /* the browser may refuse audio */ } }, at);
}
/** Home arriving, once a session, at the first time it can be heard. */
export function intro() {
  if (introduced || !audible()) return;
  introduced = true;
  arrive();
}

const apply = () => { tonette.setVolume(state.volume * LEVEL); tonette.setMuted(!state.on); };
apply();
const listeners = new Set();
export const onSoundChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export const soundOn = () => state.on;
export const soundVolume = () => state.volume;
export const setSound = on => { state.on = !!on; apply(); save(); listeners.forEach(fn => fn(state.on)); if (state.on) play('toggle'); };
export const setVolume = v => { state.volume = Math.min(1, Math.max(0, Number(v) || 0)); apply(); save(); };

const last = new Map();
/** Play one moment's sound. It also stands in for the plain tap of the press that led here (one action, one sound). */
export function play(name, options) {
  buzz(name); // felt as well as heard, and still felt with the sound off
  tonette.claim();
  if (!state.on || !SOUNDS[name]) return;
  const now = performance.now();
  if (now - (last.get(name) || 0) < (name === 'type' ? 55 : 40)) return;
  last.set(name, now);
  try { tonette.play(name, options); } catch { /* the browser may refuse audio */ }
}

/** Which sound a message is: the toast is the one place results are told, so it is where they are heard. */
export function cueForToast(text) {
  const t = String(text);
  if (/^(Couldn|The model couldn)|couldn’t be/.test(t)) return 'failure';
  if (/^(Type a|Write something|Select |Give it|Open a |Open the |Start on|There is nothing)/.test(t)) return 'error';
  if (/^(Those words|The text changed|That|The model is still|This chat is still|This page|Notifications are blocked|Copying is blocked)|has no voice|computer has no/.test(t)) return 'warning';
  if (/^Copied/.test(t)) return 'copy';
  if (/^Added to fav/.test(t)) return 'like';
  if (/^Removed from fav/.test(t)) return 'drop';
  if (/^Deleted |(deleted|removed)\.?$/i.test(t)) return 'delete';
  if (/^Added /.test(t)) return 'add';
  if (/^Done:|marked done/.test(t)) return 'complete';
  if (/^(Saved|Backup saved|Imported|Found the app|Converted|Every repeat)|are back\.$/.test(t)) return 'success';
  return 'info';
}

/** Wire the sounds to the whole app once. */
export function installSound(host) {
  tonette.listen({ links: true });
  // Typing keeps its soft key sound, as before.
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!e.target.closest?.('input:not([type=range], [type=checkbox], [type=radio]), textarea, [contenteditable="true"], .ProseMirror')) return;
    if (e.key.length === 1 || e.key === 'Backspace') play('type', { gain: 0.6 });   // Enter's own is in moments.js
  }, true);
  host.on('run.finished', p => play(p?.status === 'error' ? 'failure' : 'receive'));
}
