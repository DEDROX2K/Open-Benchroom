// The daily note: a document named for today's date (2026-12-13), made on first use and opened by itself the first
// time you open the app each day (turn that off in Settings). Ctrl+K has "Today's note" any time.
import * as drive from './drive.js';
import { localDay } from './due.js';

const ON = 'benchroom.daily', OPENED = 'benchroom.dailyOpened';
export const dailyOn = () => localStorage.getItem(ON) !== 'off';
export const setDaily = on => localStorage.setItem(ON, on ? 'on' : 'off');

/** Today's note file { id, name }, created from a small template if it doesn't exist yet. */
export async function todaysNote() {
  const name = `${localDay()}.md`;
  let f = (await drive.listFiles()).find(x => x.name === name);
  if (!f) {
    const heading = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    f = await drive.createText(name, `# ${heading}\n\n## Today\n\n- \n\n## Notes\n\n`);
  }
  return f;
}

/** On the first visit of the day, land in today's note (only when the app opens on Home). */
export async function maybeOpenDaily(host) {
  if (!dailyOn() || (location.hash && location.hash !== '#/')) return;
  const day = localDay();
  if (localStorage.getItem(OPENED) === day) return;
  localStorage.setItem(OPENED, day);
  try { const f = await todaysNote(); host.navigate(`#/page/${encodeURIComponent(f.id)}`); } catch { /* try again tomorrow */ }
}
