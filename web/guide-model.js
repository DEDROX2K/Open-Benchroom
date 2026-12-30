// What the guide says, and when it may speak. Parked (2026-12-30): nothing shows it until its dialogue is chosen
// from the motion bench. No page needed, so it can be tested.
// A step or tip points at `at` (a selector; several may be listed) with one of the focus marks.

/** Said once, the first time a screen is seen. */
export const INTROS = {
  home: [
    { text: 'This is Home. Everything you make is kept here.', at: '.home-files', mark: 'zoom' },
    { text: 'Make a plan, a task list, a page or a board from here.', at: '.hm-glyph', mark: 'brackets' },
    { text: 'And this is Compass, the other side: the part about you.', at: '.cm-toggle', mark: 'arrow' },
  ],
  compass: [
    { text: 'This is Compass. Each card round the figure is a way in.', at: '.cmb-card', mark: 'zoom' },
    { text: 'Throughline joins what happened, what it cost and what comes next.', at: '.cmh-map', mark: 'brackets' },
  ],
  workbench: [
    { text: 'A task list. Write here and press Enter.', at: '.row--add, .add-group', mark: 'zoom' },
  ],
  page: [
    { text: 'A page. Give it a name up here.', at: '.doc-title', mark: 'brackets' },
    { text: 'Then write. Type / for headings, lists and pictures.', at: '.doc-editor', mark: 'ants' },
  ],
  canvas: [
    { text: 'A board. Double-click any empty spot to put a note down.', at: '.cv-stage', mark: 'ants' },
  ],
  calendar: [
    { text: 'Your days. Look at one, a week or a month from here.', at: '.kal-tabs', mark: 'brackets' },
  ],
  notes: [
    { text: 'Quick notes. Push the wall to move round them.', at: '.nt-wall', mark: 'ants' },
  ],
  settings: [
    { text: 'Settings. If I talk too much, you can turn the guide off under Look and sound.', at: '.set-tabs', mark: 'arrow' },
  ],
};

/**
 * The secrets. `on`: the screens it can be told on ('*' anywhere). `keys`: needs a keyboard. `did`: how we know you have
 * found it yourself, so it is never told to someone who already does it.
 */
const ctrl = (key, shift = false) => e => (e.ctrlKey || e.metaKey) && !e.altKey && e.shiftKey === shift && e.key.toLowerCase() === key;
export const TIPS = [
  { id: 'tab-numbers', on: ['*'], keys: true, text: 'Ctrl and a number jumps straight to that open file.', at: '[aria-label="Open files"]', mark: 'brackets', did: e => (e.ctrlKey || e.metaKey) && /^[1-9]$/.test(e.key) },
  { id: 'reopen', on: ['*'], keys: true, text: 'Closed a file too soon? Ctrl + Shift + T brings it back.', at: '[aria-label="Open files"]', mark: 'arrow', did: ctrl('t', true) },
  { id: 'panel', on: ['*'], keys: true, text: 'Ctrl + [ opens and closes the left panel.', at: '.nav-toggle', mark: 'zoom', did: e => (e.ctrlKey || e.metaKey) && e.key === '[' },
  { id: 'split', on: ['workbench', 'page', 'canvas'], keys: true, text: 'Ctrl + \\ puts two files side by side.', at: '[aria-label="Open files"]', mark: 'brackets', did: e => (e.ctrlKey || e.metaKey) && e.code === 'Backslash' },
  { id: 'home-type', on: ['home'], keys: true, text: 'No need to click the search box. Just start typing a name.', at: '.home-search', mark: 'zoom' },
  { id: 'subtask', on: ['workbench'], keys: true, text: 'While naming a task, Tab tucks it under the one above. Shift + Tab takes it out.', at: '.row--item', mark: 'arrow', did: e => e.key === 'Tab' && !!e.composedPath()[0]?.matches?.('input.name') },
  { id: 'carry', on: ['workbench'], text: 'Hold a task and drag it. It lifts, and the others make room.', at: '.row--item', mark: 'ants' },
  { id: 'find-tasks', on: ['workbench', 'page'], keys: true, text: 'Ctrl + F finds words inside this file.', at: '.wb-head, .doc-title', mark: 'brackets', did: ctrl('f') },
  { id: 'slash', on: ['page'], keys: true, text: 'Type / on an empty line. Everything you can add is in there.', at: '.doc-editor', mark: 'zoom', did: e => e.key === '/' && !!e.composedPath()[0]?.closest?.('.doc-editor') },
  { id: 'wheel', on: ['canvas'], keys: true, text: 'The wheel zooms this board. Hold Shift to move sideways.', at: '.cv-zoom', mark: 'arrow' },
  { id: 'hours', on: ['calendar'], text: 'In Day or Week, pinch or Ctrl + wheel makes the hours taller.', at: '.kal', mark: 'ants' },
  { id: 'face', on: ['compass'], text: 'On Compass home, the house button up here opens Settings.', at: '.bar-mark', mark: 'zoom' },
  { id: 'ask', on: ['*'], keys: true, text: 'Press ? whenever you like, and I will tell you about the screen you are on.', at: '.bar-mark', mark: 'brackets', did: e => e.key === '?' },
];

export const REST = 20 * 3600e3; // between tips of its own accord: most of a day

export const fresh = () => ({ off: false, seen: {}, known: {}, last: 0 });
export const introFor = (state, screen) => (!state.off && !state.seen[screen] && INTROS[screen]) || null;
const fits = (tip, screen, keys) => (tip.on.includes(screen) || tip.on.includes('*')) && (keys || !tip.keys);
/** The next secret not yet told or found: this screen's own before the ones for anywhere. */
export function nextTip(state, screen, { keys = true } = {}) {
  const open = TIPS.filter(t => !state.known[t.id] && fits(t, screen, keys));
  return open.find(t => t.on.includes(screen)) || open[0] || null;
}
/** May it speak without being asked? One tip a sitting, and not again for most of a day. */
export const mayTip = (state, now, spoken) => !state.off && !spoken && now - state.last >= REST;
export const found = state => TIPS.filter(t => state.known[t.id]).length;
