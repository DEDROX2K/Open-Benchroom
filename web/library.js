// The user's files, shared by Home, the sidebar and search: one cached list from Drive, plus pins (kept in this browser).
import * as drive from './drive.js';

let files = null, loading = null, at = 0;
const subs = new Set();
const PIN_KEY = 'benchroom.pins';
const notify = () => { for (const f of [...subs]) { try { f(files); } catch (e) { console.error(e); } } };

export const all = () => files;
export const onChange = fn => { subs.add(fn); return () => subs.delete(fn); };

/** Fetch the list (at most every few seconds unless forced). Rejects like drive.listFiles. */
export function refresh(force = false) {
  if (loading) return loading;
  if (!force && files && Date.now() - at < 5000) return Promise.resolve(files);
  loading = drive.listFiles().then(list => { files = list.filter(f => drive.kindOf(f.name)); at = Date.now(); notify(); return files; }).finally(() => { loading = null; });
  return loading;
}
/** Change the cached list in place (after a create, rename or delete) so every view updates at once. */
export function update(fn) { files = fn(files || []); at = Date.now(); notify(); }
export const add = f => update(list => [f, ...list.filter(x => x.id !== f.id)]);
export const remove = id => { update(list => list.filter(x => x.id !== id)); unpin(id); };

const readPins = () => { try { const p = JSON.parse(localStorage.getItem(PIN_KEY)); return Array.isArray(p) ? p : []; } catch { return []; } };
export const pins = () => readPins();
export const isPinned = id => readPins().includes(id);
function unpin(id) { const p = readPins().filter(x => x !== id); localStorage.setItem(PIN_KEY, JSON.stringify(p)); }
export function togglePin(id) {
  const p = readPins();
  localStorage.setItem(PIN_KEY, JSON.stringify(p.includes(id) ? p.filter(x => x !== id) : [id, ...p]));
  notify();
}
