// How the app looks, beyond the default: a hidden paper-white theme, the startup screen and tab width.
// Stored in localStorage and applied as attributes on <html>, which blue.css reads.
const KEY = 'benchroom.look';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const look = () => ({ paper: false, boot: true, tabMax: 240, nameMax: 460, ...read() });
export function setLook(patch) { localStorage.setItem(KEY, JSON.stringify({ ...look(), ...patch })); applyLook(); }
export function applyLook() {
  const l = look(), root = document.documentElement;
  if (l.paper) root.dataset.look = 'paper'; else delete root.dataset.look;
  root.style.setProperty('--tab-max', Math.max(120, Math.min(480, Number(l.tabMax) || 240)) + 'px');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = l.paper ? '#F4F3EE' : '#EDEDEF';
}
