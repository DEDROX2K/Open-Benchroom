// How the app looks, beyond the default Blue Screen: accent colour presets and a hidden paper-white theme.
// Stored in localStorage and applied as attributes on <html>, which blue.css reads.
const KEY = 'benchroom.look';
export const ACCENTS = [
  { id: 'blue', name: 'Blue', color: '#000DC0' },
  { id: 'orange', name: 'Orange', color: '#FF5A1F' },
  { id: 'pink', name: 'Pink', color: '#FF3EA5' },
  { id: 'yellow', name: 'Yellow', color: '#FFD60A' },
  { id: 'cyan', name: 'Cyan', color: '#00D5E0' },
  { id: 'violet', name: 'Violet', color: '#B58CFF' },
];
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const look = () => ({ accent: 'blue', paper: false, boot: true, tabMax: 240, nameMax: 460, ...read() });
const legacy = id => (id === 'green' ? 'blue' : id);
export function setLook(patch) { localStorage.setItem(KEY, JSON.stringify({ ...look(), ...patch })); applyLook(); }
export function applyLook() {
  const l = look(), root = document.documentElement;
  root.dataset.accent = ACCENTS.some(a => a.id === legacy(l.accent)) ? legacy(l.accent) : 'blue';
  if (l.paper) root.dataset.look = 'paper'; else delete root.dataset.look;
  root.style.setProperty('--tab-max', Math.max(120, Math.min(480, Number(l.tabMax) || 240)) + 'px');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = l.paper ? '#F4F3EE' : '#EDEDEF';
}
