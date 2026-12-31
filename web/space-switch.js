// The workspace button on Home (user, 2026-12-31): the name of the one you are in, and an arrow to change, add, rename or
// delete. What they are and which files are in them is spaces.js.
import { h, icon, menu, toast } from './ui.js';
import { clip } from './icon-life.js';
import { play } from './sound.js';
import { promptDialog, confirmDialog } from './dialog.js';
import { cleanTitle } from './files.js';
import { spaces, spaceOf, current, setCurrent, FIRST_NAME } from './spaces.js';
import * as drive from './drive.js';
import * as auth from './auth.js';

const SAID = 'benchroom.spaceName'; // so the button is its own width before the files are read
const oops = (what, e) => { if (!(e instanceof auth.AuthError)) toast(`Couldn’t ${what}: ${e.message}`); };

/** files(): every file listed, or null. changed(): draw again. moved(): another workspace. pressed(): the name was pressed. */
export function createSwitcher({ files, changed, moved, pressed }) {
  const label = h('span.home-all-name', localStorage.getItem(SAID) || FIRST_NAME);
  const name = h('button.home-all', { type: 'button', on: { click: pressed } },
    h('span.home-coin', { 'aria-hidden': 'true', html: clip('loading-coin', { size: 21, loop: true }) }), label);
  const more = h('button.home-space-more', { type: 'button', title: 'Change workspace', 'aria-label': 'Change workspace', 'aria-haspopup': 'menu', html: icon('chevron-down', 18), on: { click: () => choose() } });
  const el = h('div.home-space', name, more);

  const list = () => spaces(files() || []);
  const here = () => list().find(s => s.id === current()) || list()[0];
  function paint() {
    if (!files()) return;
    const s = here();
    if (s.id !== current()) setCurrent(s.id); // it was deleted elsewhere
    label.textContent = s.name;
    localStorage.setItem(SAID, s.name);
  }
  function go(id) {
    if (id === current()) return;
    setCurrent(id); play('select'); paint(); moved();
    dispatchEvent(new Event('benchroom-space'));
  }
  async function make() {
    const typed = await promptDialog({ title: 'New workspace', confirm: 'Create' });
    if (!typed) return;
    try {
      const f = await drive.createFile(`${cleanTitle(typed)}.space`, {});
      files().push({ ...f, appProperties: f.appProperties || {} });
      go(f.id);
    } catch (e) { oops('make the workspace', e); }
  }
  async function rename(s) {
    const typed = await promptDialog({ title: 'Rename workspace', value: s.name });
    if (!typed || typed === s.name) return;
    const next = `${cleanTitle(typed)}.space`;
    try {
      if (s.file) s.file.name = (await drive.renameFile(s.file.id, next)).name;
      else {
        // the first one has no file until it is given a name of its own
        const f = await drive.createFile(next, {});
        await drive.setProps(f.id, { main: '1' });
        files().push({ ...f, appProperties: { main: '1' } });
      }
      play('success'); paint(); changed();
    } catch (e) { oops('rename it', e); }
  }
  async function remove(s) {
    const inside = files().filter(f => f.id !== s.id && spaceOf(f, files()) === s.id);
    const first = list()[0].name;
    if (!(await confirmDialog({ title: `Delete the workspace “${s.name}”?`, message: inside.length ? `Its files and folders move to “${first}”. Nothing else is deleted.` : 'It is empty.', confirm: 'Delete', danger: true }))) return;
    try {
      for (const f of inside) { await drive.setProps(f.id, { space: null }); delete f.appProperties.space; }
      await drive.deleteFile(s.id);
      files().splice(files().findIndex(f => f.id === s.id), 1);
      play('delete'); go('');
    } catch (e) { oops('delete the workspace', e); changed(); }
  }
  function choose() {
    if (!files()) return;
    const now = here();
    menu(more, [
      { head: 'Workspaces' },
      ...list().map(s => ({ label: s.id === now.id ? `${s.name}  ✓` : s.name, icon: 'grid', run: () => go(s.id) })),
      { label: 'New workspace', icon: 'plus', run: make },
      { label: 'Rename', icon: 'edit', run: () => rename(now) },
      ...(now.id ? [{ label: 'Delete', icon: 'trash', run: () => remove(now) }] : []),
    ]);
  }
  return { el, paint };
}
