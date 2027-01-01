// A new person's first task list: what to do in the app, as tasks to tick off. Made once, when there is nothing in
// Drive yet; the marker beside it means deleting the list doesn't bring it back.
import * as drive from './drive.js';
import { fileName } from './files.js';
import { defaultLabels, newGroup, newItem } from './workbench-model.js';

const MARKER = 'started.json';
export const STARTER_TITLE = 'Start here';

// short enough to be read whole in the name column
const PARTS = [
  ['First steps', [
    'Tick me off',
    'Click a name to edit it',
    'Press Enter for a new task',
    'Drag a task to move it',
    'Drag down the ticks',
    'Ctrl+Z brings it back',
  ]],
  ['Make your own', [
    'Create a new file on Home',
    'Write a page, try /',
    'Give a task a date',
    'Star a file to keep it',
    'Try dark mode',
  ]],
  ['Look inward', [
    'Open Blindspot, top bar',
    'Do the Calibration',
    'Keep a line in Quotes',
  ]],
];

export function starterTasks() {
  const list = { kind: 'airpaste-workbench', version: 1, title: STARTER_TITLE, labels: defaultLabels(), groups: [] };
  list.groups = PARTS.map(([name, lines], n) => ({ ...newGroup(n), name, items: lines.map(newItem) }));
  return list;
}

let making = null;
/** `files` as Drive lists them. True when the list was made just now. */
export function seedStarter(files) {
  if (making || files.some(f => f.name === MARKER || drive.kindOf(f.name))) return making || Promise.resolve(false);
  making = (async () => {
    await drive.createFile(fileName(STARTER_TITLE, 'workbench'), starterTasks());
    await drive.createFile(MARKER, { version: 1 });
    return true;
  })().finally(() => { making = null; });
  return making;
}
