// Small personal settings kept in this browser (localStorage): token prices, saved prompts, the memory switch.
// The memory itself is a Drive document ("Memory.md") you edit like any other, so it syncs with your other files.
import * as drive from './drive.js';

const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const set = (k, v) => localStorage.setItem(k, JSON.stringify(v));

// ---------- token cost ----------
/** USD per million tokens, for input and for output. 0 = free (a local model), so only token counts show. */
export const prices = () => ({ in: 0, out: 0, ...get('benchroom.price', {}) });
export const setPrices = p => set('benchroom.price', { in: Math.max(0, Number(p.in) || 0), out: Math.max(0, Number(p.out) || 0) });
/** "1.2k tok · $0.0031" for a reply's usage { prompt, completion }, or '' when nothing is known. */
export function usageText(u) {
  if (!u || (u.prompt == null && u.completion == null)) return '';
  const total = (u.prompt || 0) + (u.completion || 0), p = prices();
  const tok = total >= 1000 ? `${(total / 1000).toFixed(total >= 10000 ? 0 : 1)}k tok` : `${total} tok`;
  const cost = ((u.prompt || 0) * p.in + (u.completion || 0) * p.out) / 1e6;
  return cost > 0 ? `${tok} · $${cost < 0.1 ? cost.toFixed(4) : cost.toFixed(2)}` : tok;
}

// ---------- saved prompts (slash commands) ----------
export const prompts = () => get('benchroom.prompts', []).filter(p => p?.name && p?.text);
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);
export function savePrompt(name, text) {
  const n = slug(name); if (!n || !String(text).trim()) return null;
  set('benchroom.prompts', [...prompts().filter(p => p.name !== n), { name: n, text: String(text).trim() }]);
  return n;
}
export const forgetPrompt = name => set('benchroom.prompts', prompts().filter(p => p.name !== name));

// ---------- memory ----------
export const MEMORY_NAME = 'Memory.md';
export const memoryOn = () => get('benchroom.memory', true);
export const setMemoryOn = v => set('benchroom.memory', !!v);
let cache = { at: 0, text: '' };
export const forgetMemoryCache = () => { cache.at = 0; };
/** The memory file in Drive; with `create`, made (with a short starter) when missing. */
export async function memoryFile(create = false) {
  let f = (await drive.listFiles()).find(x => x.name === MEMORY_NAME);
  if (!f && create) f = await drive.createText(MEMORY_NAME, '# Memory\n\nThings the model should always know about me and how I like answers:\n\n- \n');
  return f || null;
}
/** The memory text to send with a request ('' when off, missing or unreachable). Cached for a minute. */
export async function memoryText() {
  if (!memoryOn()) return '';
  if (Date.now() - cache.at < 60000) return cache.text;
  let text = '';
  try { const f = await memoryFile(); if (f) text = await drive.readText(f.id); } catch { /* send without it */ }
  cache = { at: Date.now(), text };
  return text;
}
