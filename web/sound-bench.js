// The listening page (/sound-bench.html): every sound in the pack as the app plays it, each with a number to talk about,
// and where the app uses it. Nothing in the app links here.
import { play, arrive, soundVolume, setVolume, SOUNDS } from './sound.js';
import * as tonette from './vendor/tonette/index.js';

const USED = {
  tap: 'a button or link; closing a menu or dialog', toggle: 'a switch', check: 'a checkbox', select: 'a radio, tab or option',
  open: 'a menu opens; the quotes card', expand: 'something unfolds; a folder closes', dialog: 'a dialog; how strong a fear is', tick: 'a slider; a number up or down',
  type: 'typing', add: 'something is made', delete: 'deleted', undo: 'undo and redo', complete: 'a task done; a fear saved; calibration finished', achievement: 'a fear resolved',
  success: 'saved, imported, downloaded; signed in', failure: 'it failed; a model will not load', error: 'something is missing', warning: 'careful',
  info: 'a message', copy: 'copied', like: 'favourited', send: 'sent to the AI', receive: 'the AI answers', notify: 'a reminder',
  lift: 'picked up', drop: 'put down; pasted; pinned', progress: 'a loading step; an answer in Blindspot', refresh: 'a folder opens; switching models', swipe: 'a file into a folder; the pages spread out', shutter: 'turning or adding a page',
  connect: 'the AI server is back', disconnect: 'the AI server is lost; a model unloaded',
};

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const board = document.getElementById('board');
const volume = el('input'); volume.type = 'range'; volume.min = 0; volume.max = 20; volume.value = Math.round(soundVolume() * 20);
volume.setAttribute('aria-label', 'Volume');
volume.addEventListener('input', () => setVolume(volume.value / 20));
document.getElementById('volume').append(volume);

let n = 0;
function section(title, rows) {
  const s = el('section'); s.append(el('h2', '', title)); board.append(s);
  for (const [name, where, run] of rows) {
    const words = el('span', '', name); words.append(el('small', '', where));
    const b = el('button', '', 'Play'); b.type = 'button'; b.dataset.sound = 'none';
    b.addEventListener('click', run);
    const row = el('div', 'row'); row.append(el('b', '', String(++n)), words, b); s.append(row);
  }
}
const pack = Object.keys(tonette.sounds);
const one = name => [name, USED[name] || 'not used yet', () => play(name)];
section('Ours', [['arrival', 'Home once a session, Blindspot, notifications, quotes, a new quote', arrive]]);
section('Used by the app', pack.filter(k => USED[k] && SOUNDS[k]).map(one));
section('In the pack, not used', pack.filter(k => !USED[k]).map(one));

import { TUNES } from './tunes.js';
const tune = notes => () => {
  tonette.claim();
  for (const [name, at, up = 0] of notes) setTimeout(() => tonette.play(name, { transpose: up }), at);
};
for (const [title, list] of Object.entries(TUNES)) section(title, list.map(([name, about, notes]) => [name, about, tune(notes)]));
