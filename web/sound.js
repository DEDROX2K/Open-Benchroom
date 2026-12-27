// Interface sounds, made live with Web Audio by tonette (MIT; the engine is vendored in web/vendor/tonette, see
// scripts/vendor-tonette.js). No audio files. On by default; the switch is at the bottom of the left panel and in Settings.
// Every sound is kept subtle: tuned down, the top cut off, and quiet (soften below).
// tonette hears presses on its own (buttons, checkboxes, radios, tabs, menus, dialogs, sliders). What only the code knows,
// like whether a save worked or something was deleted, is played with play().
import * as tonette from './vendor/tonette/index.js';
import { buzz } from './haptics.js';

const KEY = 'benchroom.sound2';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
let state = { on: true, volume: 0.5, ...read() };
const save = () => localStorage.setItem(KEY, JSON.stringify(state));

const PITCH = 0.6;    // about nine semitones down
const FLOOR = 220;    // Hz: lower than this is lost on small speakers
const CUT = 1600;     // Hz: nothing above this is let through
const soften = s => ({
  ...s,
  volume: Math.min(1, (s.volume ?? 0.6) * 1.7),
  pitch: Math.max(Math.round((s.pitch ?? 440) * PITCH), Math.min(s.pitch ?? 440, FLOOR)),
  clickTone: Math.min((s.clickTone ?? 3000) * 0.5, 1200),
  click: (s.click ?? 0) * 0.6,
  material: ['glass', 'metal', 'steel'].includes(s.material) ? 'wood' : s.material,   // no bright ringing
  metal: (s.metal ?? 0) * 0.4,
  drive: 0, echo: 0, room: Math.min(s.room ?? 0, 0.08),
  attack: Math.max(s.attack ?? 1, 3),
  filter: 'lowpass', cutoff: s.filter === 'lowpass' ? Math.min(s.cutoff ?? CUT, CUT) : CUT, resonance: 0, sweep: 0,
  real: 'none',
});
export const SOUNDS = Object.fromEntries(Object.entries(tonette.sounds).map(([name, s]) => [name, soften(s)]));
tonette.setSounds(SOUNDS);

const apply = () => { tonette.setVolume(state.volume); tonette.setMuted(!state.on); };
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
