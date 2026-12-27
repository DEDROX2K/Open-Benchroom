// The listening page: every moment in the app and what it plays now (a dash: nothing). Silent ones try bleeps.js.
// Each has a number, so it can be talked about, and an On/Off so it can be left out. Nothing in the app uses this yet.
import { BLEEPS, LOOPS } from './bleeps.js';
import { play, soundVolume } from './sound.js';
import * as tonette from './vendor/tonette/index.js';

// [words, trial sound, what the app plays today or null]
const GROUPS = {
  'Pointer and presses': [['Pointer arrives', 'hover', null], ['Button', 'press', 'tap'], ['Big button', 'pressBig', 'tap'], ['Greyed out button', 'disabled', null], ['Switch on', 'toggleOn', 'toggle'], ['Switch off', 'toggleOff', 'toggle'], ['Tick a box', 'check', 'check'], ['Untick', 'uncheck', 'check'], ['Radio', 'radio', 'check'], ['Tab', 'tab', 'select'], ['View button', 'segment', 'select'], ['Slider', 'slider', 'tick'], ['Number up or down', 'stepper', null], ['Open a list', 'dropdown', 'open'], ['Pick from a list', 'pickOption', 'select']],
  'Windows and panels': [['Menu opens', 'menuOpen', 'expand'], ['Menu shuts', 'menuClose', null], ['Dialog opens', 'dialogOpen', 'dialog'], ['Dialog shuts', 'dialogClose', null], ['Panel comes out', 'panelOut', 'expand'], ['Panel folds away', 'panelIn', 'toggle'], ['Boot Sequence opening', 'boot', 'expand'], ['A choice is born', 'born', null], ['Hint bubble', 'tooltip', null], ['Change screen', 'nav', 'tap'], ['Side bar', 'sidebar', 'tap'], ['End of a scroll', 'scrollEnd', null]],
  Typing: [['A key', 'key', 'type'], ['Delete a letter', 'backspace', 'type'], ['Enter', 'enter', null], ['Into a text box', 'focus', null], ['A word is written for you', 'word', null]],
  'Doing things': [['Add', 'add', 'add'], ['Delete', 'remove', 'delete'], ['Undo', 'undo', 'undo'], ['Redo', 'redo', null], ['Copy', 'copy', 'copy'], ['Paste', 'paste', null], ['Save', 'save', 'success'], ['Pick something up', 'lift', 'lift'], ['Over a new place', 'slot', null], ['Put it down', 'drop', 'drop'], ['It flies back', 'flyHome', null], ['Stretch a block', 'resize', null], ['Star', 'star', 'like'], ['Unstar', 'unstar', 'drop'], ['Pin', 'pin', null], ['Pick a date', 'pickDate', 'select'], ['Pick a colour', 'pickColour', 'select'], ['Set priority', 'priority', 'select'], ['Import a file', 'upload', 'success'], ['Download', 'download', null]],
  'Being told': [['A message', 'info', 'info'], ['It worked', 'success', 'success'], ['Careful', 'warning', 'warning'], ['It failed', 'failure', 'failure'], ['Notification', 'notify', 'notify'], ['Task done', 'complete', 'complete'], ['All done for today', 'achievement', 'achievement']],
  'Model and AI': [['Send a question', 'send', 'send'], ['Thinking', 'thinking', null], ['Reply finished', 'replyDone', 'receive'], ['Model starts loading', 'loadStart', null], ['Loading gets stuck', 'stuck', null], ['Model ready', 'ready', 'success'], ['Unload', 'unload', null], ['Switch model', 'switch', null], ['LM Studio goes away', 'offline', null], ['It comes back', 'online', null]],
  'Pieces and Compass': [['Corner rectangles blip', 'blips', null], ['Pieces let loose', 'pieces', 'expand'], ['The eye opens', 'eye', null], ['A line grows to a card', 'line', null], ['Sign in', 'signIn', null], ['Quotes door', 'quote', null], ['Sound turned on', 'soundOn', 'toggle']],
};
const LOOPING = [['While a model loads', 'loading'], ['While the AI writes', 'writing'], ['While waiting', 'waiting']];

const OFF = 'benchroom.bench.off';
const off = new Set(JSON.parse(localStorage.getItem(OFF) || '[]'));
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (label, run, cls) => { const b = el('button', cls, label); b.type = 'button'; if (run) b.addEventListener('click', run); else b.disabled = true; return b; };
const slider = (value, moved) => { const r = el('input'); r.type = 'range'; r.min = 0; r.max = 20; r.value = value; r.addEventListener('input', () => moved(Number(r.value) / 20)); return r; };
const board = document.getElementById('board'), picks = document.getElementById('picks');
const names = new Map();

// one volume for both columns; it is only for this page
const level = v => tonette.setVolume(v);
const volume = slider(Math.round(soundVolume() * 20), level);
volume.setAttribute('aria-label', 'Volume');
document.getElementById('volume').append(volume);
level(soundVolume());

const tell = () => {
  localStorage.setItem(OFF, JSON.stringify([...off]));
  const list = [...off].sort((a, b) => a - b);
  picks.textContent = list.length ? 'Off: ' + list.join(', ') : 'All on';
};
document.getElementById('copy').addEventListener('click', () => {
  navigator.clipboard.writeText([...off].sort((a, b) => a - b).map(n => n + ' ' + names.get(n)).join('\n') || 'All on');
});

let n = 0;
const section = title => { const s = el('section'); s.append(el('h2', '', title)); board.append(s); return s; };
/** A numbered row with its On/Off at the end. Returns the row. */
function line(into, words, ...parts) {
  const id = ++n, row = el('div', 'row');
  names.set(id, words);
  const sw = button('', () => { off.has(id) ? off.delete(id) : off.add(id); paint(); tell(); }, 'sw');
  const paint = () => { const is = off.has(id); row.classList.toggle('off', is); sw.textContent = is ? 'Off' : 'On'; sw.setAttribute('aria-pressed', String(!is)); };
  row.append(el('b', '', String(id)), el('span', '', words), ...parts, sw);
  into.append(row); paint();
  return row;
}

for (const [title, rows] of Object.entries(GROUPS)) {
  const s = section(title);
  for (const [words, mine, today] of rows) {
    const sound = today ? () => play(today) : () => BLEEPS[mine]();
    // the slider is tried as a slider
    if (mine === 'slider') { const lane = el('label', 'lane', 'Drag'); lane.append(slider(8, sound)); line(s, words, el('span'), el('span')).append(lane); continue; }
    // a moment the app already sounds keeps that sound; only silent ones get a new one
    line(s, words, button(today ? 'Now' : '–', today ? sound : null), button(today ? 'Same' : 'New', sound, today ? '' : 'new'));
  }
}
const s = section('While something runs');
for (const [words, id] of LOOPING) {
  let stop = null;
  const b = button('Start', () => { if (stop) { stop(); stop = null; } else stop = LOOPS[id](); b.textContent = stop ? 'Stop' : 'Start'; }, 'new');
  line(s, words, el('span'), b);
}
tell();
