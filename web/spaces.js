// Workspaces (user, 2026-12-31): a level above folders. One is a small ".space" file on Drive carrying its name; a file or
// folder is in it when its appProperties say so. What says nothing, or names one that has gone, is in the first one, whose
// name (once it is changed) is kept by a ".space" file marked `main`.
export const KEY = 'benchroom.space';
export const FIRST_NAME = 'Workspace';
export const isSpace = f => /\.space$/.test(f?.name || '');
const nameOf = f => f.name.replace(/\.space$/, '');
const isMain = f => f.appProperties?.main === '1';

export const current = () => globalThis.localStorage?.getItem(KEY) || '';
export const setCurrent = id => { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY); };

/** Every workspace, the first one first: [{ id, name, file }]. The first one's id is ''. */
export function spaces(files = []) {
  const all = files.filter(isSpace), main = all.find(isMain);
  return [{ id: '', name: main ? nameOf(main) : FIRST_NAME, file: main || null },
    ...all.filter(f => !isMain(f)).map(f => ({ id: f.id, name: nameOf(f), file: f })).sort((a, b) => a.name.localeCompare(b.name))];
}
/** The workspace a file or folder is in. */
export function spaceOf(f, files = []) {
  const id = f.appProperties?.space;
  return id && files.some(x => x.id === id && isSpace(x) && !isMain(x)) ? id : '';
}
/** The files and folders of one workspace (the one you are in). */
export function inSpace(files = [], id = current()) {
  const here = spaces(files).some(s => s.id === id) ? id : '';
  return files.filter(f => !isSpace(f) && spaceOf(f, files) === here);
}
