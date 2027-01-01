// Small shared UI helpers: DOM building, icons, toast, menus, Markdown (no raw HTML), API calls.
import { textTag } from './text-tag.js';
import { play, tune, cueForToast } from './sound.js';
import { ICONS } from './icons.js';
import { HANDS } from './hands.js';

import { relay } from './relay.js';
import { BLEEPS } from './bleeps.js';

export async function api(path, { method = 'GET', body, signal } = {}) {
  const res = await fetch(relay.base && path.startsWith('/api/') ? relay.base + path : path, {
    method, signal, headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) { const e = new Error(data?.error || `${res.status} ${res.statusText}`); e.status = res.status; e.code = data?.code; throw e; }
  return data;
}

// h('div.cls#id', { attrs, on: { click } }, ...children)
export function h(sel, props, ...kids) {
  if (props == null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) { if (props != null) kids.unshift(props); props = {}; }
  const [, tag = 'div', rest = ''] = sel.match(/^([a-z0-9-]*)(.*)$/i);
  const el = document.createElement(tag || 'div');
  for (const part of rest.match(/[.#][^.#]+/g) || []) part[0] === '.' ? el.classList.add(part.slice(1)) : (el.id = part.slice(1));
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v; // only ever trusted, app-made markup (icons)
    else if (k === 'value' || (k in el && typeof v !== 'string')) el[k] = v; // a textarea ignores a value attribute
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}

export const $ = (s, root = document) => root.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- icons: our Pixel Icons pack (web/icons.js, made by scripts/vendor-pixel-icons.js); what moves is in icon-life.js ----------
/** A hand (web/hands.js): drawn on 16 cells, so it is shown at 16, 32 or 48 px. */
export function hand(name, size = 16) {
  size = size <= 24 ? 16 : size <= 40 ? 32 : 48;
  return `<svg class="ic px-hand" data-i="${name}" focusable="false" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 16 16" fill="currentColor" style="overflow:visible"><path d="${HANDS[name] || ''}"/></svg>`;
}
export function icon(name, size = 18) {
  if (HANDS[name]) return hand(name, size);
  const svg = ICONS[name];
  size = size <= 22 ? 14 : size <= 24 ? 21 : size <= 31 ? 28 : 35; // pixel drawings: only multiples of 7 are sharp
  if (!svg) return `<svg width="${size}" height="${size}" aria-hidden="true"></svg>`;
  // swap the size asked for into the file
  return svg.replace(/<svg[^>]*>/, tag => tag.replace(/ (width|height)="[^"]*"/g, '').replace('<svg', `<svg class="ic px${size}" data-i="${name}" width="${size}" height="${size}"`));
}
export const iconBtn = (name, title, onClick, extra = {}) => h('button.icon-btn', { title, 'aria-label': title, html: icon(name), on: { click: onClick }, ...extra });


// ---------- toast ----------
let toastTimer;
export function toast(text, action, cue = cueForToast(text)) {
  play(cue);
  let t = document.getElementById('toast');
  if (!t) { t = h('div#toast', { role: 'status' }); document.body.append(t); }
  const pic = { delete: 'trash', success: 'check', achievement: 'check', error: 'warn', warning: 'warn', undo: 'undo', copy: 'copy' }[cue] || 'sparkles';
  t.replaceChildren(h('span.toast-pic', { html: icon(pic, 14) }), textTag(text)); // floating words: the background wraps them
  if (action) t.append(h('button', { on: { click: () => { t.hidden = true; if (action.label === 'Undo') play('undo'); action.run(); } } }, action.label));
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, action ? 7000 : 3500);
}

// ---------- menus ----------
// A popup leaves the way it came: it can't be touched while it goes, and is removed once gone.
export function vanish(el) {
  if (!el || el.dataset.closing) return;
  el.dataset.closing = '1'; el.inert = true; el.classList.add('closing');
  setTimeout(() => el.remove(), 230);
}
let openMenuEl = null, openAnchor = null, openOff = null;
export function closeMenu() {
  if (openOff) { document.removeEventListener('pointerdown', openOff, true); openOff = null; }
  vanish(openMenuEl); openMenuEl = openAnchor = null;
}
/** Returns the menu, or null when the press was on the button of the open one: that closes it. */
export function menu(anchor, items) {
  const again = !!openMenuEl && openAnchor === anchor;
  closeMenu();
  if (again) { BLEEPS.menuClose(); return null; }
  const m = h('div.menu', { role: 'menu' });
  for (const it of items) {
    if (it === '-') { m.append(h('div.menu-sep')); continue; }
    if (it.head) { m.append(h('div.menu-head', it.head)); continue; }
    m.append(h(`button${it.danger ? '.danger' : ''}`, { role: 'menuitem', disabled: !!it.disabled, html: (it.icon ? icon(it.icon, 16) : '') + `<span>${esc(it.label.replace(/\s+✓$/, ''))}</span>` + (/✓$/.test(it.label) ? icon('check', 14) : ''),
      on: { click: e => { e.stopPropagation(); closeMenu(); it.run?.(); } } }));
  }
  document.body.append(m);
  tune('Rows stepping down');
  const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.x, bottom: anchor.y, top: anchor.y };
  const mw = m.offsetWidth, mh = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - mw - 8, r.left)) + 'px';
  m.style.top = (r.bottom + mh + 8 > innerHeight ? Math.max(8, r.top - mh - 4) : r.bottom + 4) + 'px';
  openMenuEl = m; openAnchor = anchor;
  setTimeout(() => {
    if (openMenuEl !== m) return;
    openOff = e => { const path = e.composedPath(); if (!path.includes(m) && !path.includes(anchor)) { closeMenu(); BLEEPS.menuClose(); } };
    document.addEventListener('pointerdown', openOff, true);
  });
  return m;
}
addEventListener('keydown', e => { if (e.key === 'Escape' && openMenuEl) { closeMenu(); BLEEPS.menuClose(); } });

/**
 * A dropdown in the style of the "More" menu (the browser's own <select> is never used). Behaves like a select:
 * read or set .value, call .setOptions([{ value, label }], value), and onChange(value) fires when the user picks.
 */
export function dropdown({ options = [], value = '', onChange, title = '', placeholder = 'Choose…', className = '' } = {}) {
  let opts = options, val = value;
  const label = h('span.dd-l'), chev = h('span.dd-c', { html: icon('chevron-down', 14) });
  const el = h('button.dd' + className, { type: 'button', title, 'aria-haspopup': 'menu' }, label, chev);
  const paint = () => { const o = opts.find(x => x.value === val); label.textContent = o ? o.label : placeholder; label.classList.toggle('ph', !o); };
  Object.defineProperty(el, 'value', { get: () => val, set: v => { val = v; paint(); } });
  el.setOptions = (next, v) => { opts = next; if (v !== undefined) val = v; paint(); };
  el.addEventListener('click', () => {
    if (!opts.length) return;
    const m = menu(el, opts.map(o => ({ label: o.label + (o.value === val ? '  ✓' : ''), run: () => { val = o.value; paint(); onChange?.(o.value); } })));
    if (m) m.style.minWidth = Math.max(220, el.offsetWidth) + 'px';
  });
  paint();
  return el;
}

// ---------- Markdown (safe: everything is escaped first; no raw HTML ever reaches the page) ----------
function inline(s) {
  return bare(esc(s)
    .replace(/\n/g, '<br>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?=[^*\w]|$)/g, '$1<em>$2</em>')
    .replace(/(^|[^_\w])_([^_\n]+)_(?=[^_\w]|$)/g, '$1<em>$2</em>')
    .replace(/\[\[([^\]]+)\]\]/g, '<u>$1</u>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<u title="$2">$1</u>'));
}
// a mark still waiting for its other half (a reply being written) is not shown as stars and ticks
const bare = html => html.includes('<code>') ? html : html.replace(/\*\*|`/g, '');
// a line that is only the start of something, or a ruled line
const STUB = /^\s*(?:[-*+]|\d+[.)]|#{1,6})\s*$/, RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;

export function markdown(src) {
  const lines = String(src ?? '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const buf = []; i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++; out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`); continue;
    }
    if (!line.trim() || STUB.test(line)) { i++; continue; }
    if (RULE.test(line)) { out.push('<hr>'); i++; continue; }
    const hm = line.match(/^(#{1,6})\s+(.*)$/);
    if (hm) { const n = Math.min(6, hm[1].length + 1); out.push(`<h${n}>${inline(hm[2])}</h${n}>`); i++; continue; }
    if (/^>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote>${markdown(buf.join('\n'))}</blockquote>`); continue;
    }
    if (/^\s*[-*+]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const re = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/;
      const items = [], first = ordered ? parseInt(line.match(/\d+/)[0], 10) : 1;
      // blank lines between items don't end the list (models often write "1. a", blank, "2. b"), so the numbers keep counting
      const nextIsItem = at => { while (at < lines.length && !lines[at].trim()) at++; return at < lines.length && re.test(lines[at]); };
      while (i < lines.length && (re.test(lines[i]) || (!lines[i].trim() && nextIsItem(i)))) {
        if (!lines[i].trim()) { i++; continue; }
        let item = lines[i++].replace(re, '');
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !re.test(lines[i])) item += ' ' + lines[i++].trim();
        if (item.trim()) items.push(`<li>${inline(item)}</li>`);
      }
      out.push(ordered ? `<ol${first !== 1 ? ` start="${first}"` : ''}>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`); continue;
    }
    if (/^\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      const row = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const head = row(line); i += 2;
      const body = [];
      while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) body.push(row(lines[i++]));
      out.push(`<table><thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    const buf = [line]; i++;
    while (i < lines.length && lines[i].trim() && !RULE.test(lines[i]) && !STUB.test(lines[i]) && !/^(#{1,6}\s|>|```|\s*[-*+]\s|\s*\d+[.)]\s|\|)/.test(lines[i])) buf.push(lines[i++]);
    out.push(`<p>${inline(buf.join('\n'))}</p>`); // together, so bold that runs over a line break still closes
  }
  return out.join('');
}

// ---------- time ----------
export function ago(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(s)) return '';
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString();
}
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function autosize(ta, max = 220) { ta.style.height = 'auto'; ta.style.height = Math.min(max, ta.scrollHeight) + 'px'; }

/** Lets you drag the inner edge of a side panel to change its width; the width is remembered under `key`.
 *  edge: which edge of the panel you grab, 'left' for a panel on the right of the screen and 'right' for one on the left. */
export function edgeResize(el, { edge = 'left', key, min = 280, max = 720, onChange } = {}) {
  const GRAB = 8, apply = w => { el.style.width = `min(${Math.round(w)}px, 100%)`; };
  const saved = Number(localStorage.getItem(key)); if (saved) { apply(Math.max(min, Math.min(max, saved))); onChange?.(saved); }
  const near = e => { const r = el.getBoundingClientRect(); return edge === 'left' ? e.clientX - r.left <= GRAB : r.right - e.clientX <= GRAB; };
  el.addEventListener('pointermove', e => { if (!el.classList.contains('is-resizing')) el.style.cursor = near(e) ? 'col-resize' : ''; }, true);
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !near(e)) return;
    e.preventDefault(); e.stopPropagation();
    el.setPointerCapture(e.pointerId); el.classList.add('is-resizing'); let w = el.getBoundingClientRect().width;
    const move = ev => { const r = el.getBoundingClientRect(); w = Math.max(min, Math.min(max, Math.round(edge === 'left' ? r.right - ev.clientX : ev.clientX - r.left))); apply(w); onChange?.(w); };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.classList.remove('is-resizing'); el.style.cursor = ''; localStorage.setItem(key, String(w)); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
  }, true);
}

// Text that is cut off with "…" slides along when you rest the pointer on it, then slides back (tabs, Home file names, the page title).
const SLIDE_SEL = '.chrome .tab .tt, .home-page .tk-text, .bar-title';
if (typeof document !== 'undefined') {
  const run = (el, to) => {
    cancelAnimationFrame(el._slide);
    const t0 = performance.now(), from = el.scrollLeft, dur = Math.max(350, Math.min(4200, Math.abs(to - from) * 16));
    const step = now => { const k = Math.min(1, (now - t0) / dur), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; el.scrollLeft = from + (to - from) * e; if (k < 1) el._slide = requestAnimationFrame(step); else if (to === 0) el.classList.remove('is-sliding'); };
    el._slide = requestAnimationFrame(step);
  };
  document.addEventListener('mouseover', e => {
    const el = e.target.closest?.(SLIDE_SEL); if (!el || el.contains(e.relatedTarget) || document.activeElement === el) return;
    clearTimeout(el._wait);
    el._wait = setTimeout(() => { const over = Math.ceil(el.scrollWidth - el.clientWidth); if (over > 2) { el.classList.add('is-sliding'); run(el, over); } }, 220);
  });
  document.addEventListener('mouseout', e => {
    const el = e.target.closest?.(SLIDE_SEL); if (!el || el.contains(e.relatedTarget)) return;
    clearTimeout(el._wait); if (el.scrollLeft) run(el, 0); else el.classList.remove('is-sliding');
  });
}

/** A file's screen says its name: the window title only while that file is the one asked for, its tab always. */
export function screenTitle(k, id, name) {
  const at = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  if (at[0] === k && at[1] === id) document.title = `${name} — Benchroom`;
  dispatchEvent(new CustomEvent('benchroom-tab-title', { detail: { k, id, t: name } }));
}
