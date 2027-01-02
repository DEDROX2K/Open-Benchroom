// What a long press on the app's icon offers (manifest.webmanifest, android/res/xml/shortcuts.xml): New task, New note
// and Search. A new note is the notes' own address (#/notes/new); the other two are sent on from here.
import * as drive from './drive.js';
import * as space from './spaces.js';
import { createNew } from './files.js';

let wanted = null; // 'task' | 'search', until the screen it is for has arrived

/** For #/new/task and #/search: the address to go to instead. Anything else: null. */
export async function shortcut(parts) {
  if (parts[0] === 'search') { wanted = 'search'; return '#/'; }
  if (parts[0] !== 'new' || parts[1] !== 'task') return null;
  // the task list you touched last, in the workspace you are in; none yet: one is made
  const here = space.current() || '';
  const list = (await drive.listFiles()).find(f => drive.kindOf(f.name) === 'workbench' && (f.appProperties?.space || '') === here)
    || await createNew('workbench', 'Tasks');
  wanted = 'task';
  return `#/workbench/${encodeURIComponent(list.id)}`;
}

/** The screen is here (or shown again): do what was asked for. */
export function arrivedFor(view, parts) {
  if (wanted === 'task' && parts[0] === 'workbench') { wanted = null; view.cleanup?.addTask?.(); }
  else if (wanted === 'search' && !parts.length) { wanted = null; view.box.querySelector('.home-find')?.focus(); }
}
