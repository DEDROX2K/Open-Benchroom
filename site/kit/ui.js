// The two helpers the game kit needs from the app's web/ui.js (the app's one also talks to its server, which a website must not).
import { ICONS } from './icons.js';

// h('div.cls#id', { attrs, on: { click } }, ...children)
export function h(sel, props, ...kids) {
  if (props == null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) { if (props != null) kids.unshift(props); props = {}; }
  const [, tag = 'div', rest = ''] = sel.match(/^([a-z0-9-]*)(.*)$/i);
  const el = document.createElement(tag || 'div');
  for (const part of rest.match(/[.#][^.#]+/g) || []) part[0] === '.' ? el.classList.add(part.slice(1)) : (el.id = part.slice(1));
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === 'html') el.innerHTML = v; // only ever trusted, site-made markup
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}

export function icon(name, size = 18) {
  const svg = ICONS[name];
  size = size <= 22 ? 14 : size <= 24 ? 21 : size <= 31 ? 28 : 35; // pixel drawings: only multiples of 7 are sharp
  if (!svg) return `<svg width="${size}" height="${size}" aria-hidden="true"></svg>`;
  return svg.replace(/<svg[^>]*>/, tag => tag.replace(/ (width|height)="[^"]*"/g, '').replace('<svg', `<svg class="ic px${size}" data-i="${name}" width="${size}" height="${size}"`));
}
