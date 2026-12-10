// Small shared UI helpers: DOM building, icons, toast, menus, Markdown (no raw HTML), API calls.

export async function api(path, { method = 'GET', body, signal } = {}) {
  const res = await fetch(path, {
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
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}

export const $ = (s, root = document) => root.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- icons (24×24 strokes) ----------
const P = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  graph: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="8" r="2.5"/><circle cx="9" cy="18" r="2.5"/><path d="M8 7.5l7.6 0.9M7 8.3l1.5 7.3M16.6 10l-5.8 6.3"/>',
  inspector: '<rect x="3.5" y="4" width="17" height="16" rx="1"/><path d="M14 4v16M6.5 8h4.5M6.5 11.5h4.5M6.5 15h3"/>',
  sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11"/>',
  frame: '<rect x="3.5" y="5.5" width="17" height="14" rx="1"/><path d="M3.5 9.5h17"/>',
  fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  reply: '<path d="M10 7L5 12l5 5"/><path d="M5 12h9a5 5 0 015 5v1"/>',
  lens: '<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/>',
  ask: '<path d="M5 6.5h14v9.5H11l-4 3.5v-3.5H5z"/>',
  pin: '<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>',
  star: '<path d="M12 4l2.4 5 5.4.6-4 3.8 1.1 5.4L12 16.2 7.1 18.8l1.1-5.4-4-3.8 5.4-.6z"/>',
  more: '<circle cx="6" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18" cy="12" r="1.3" fill="currentColor"/>',
  send: '<path d="M5 12l14-7-5 14-2.5-5.5z"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="1"/>',
  retry: '<path d="M19 12a7 7 0 11-2-4.9"/><path d="M19 4.5V8h-3.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
  journal: '<rect x="5" y="3.5" width="14" height="17" rx="1"/><path d="M9 8h6M9 11.5h6M9 15h4"/>',
  chat: '<path d="M4.5 5.5h15v10h-9l-4 3.5v-3.5h-2z"/>',
  folder: '<path d="M3.5 6.5h6l2 2h9v10h-17z"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9" rx="1"/><path d="M8.5 10.5V8a3.5 3.5 0 017 0v2.5"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="1"/><path d="M15.5 8.5v-3h-10v10h3"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>',
  edit: '<path d="M5 19l1-4L16 5l3 3L9 18z"/>',
  collapse: '<path d="M7 14l5-5 5 5"/>',
  expand: '<path d="M7 10l5 5 5-5"/>',
  step: '<path d="M7 5v14M11 5l8 7-8 7z"/>',
  dry: '<path d="M12 4c3 4 5 6.5 5 9.5a5 5 0 01-10 0C7 10.5 9 8 12 4z"/><path d="M5 19L19 5"/>',
};
export const icon = (name, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
export const iconBtn = (name, title, onClick, extra = {}) => h('button.icon-btn', { title, 'aria-label': title, html: icon(name), on: { click: onClick }, ...extra });

// The bench: five figures at a table (the brand mark).
export const MARK_SVG = `<svg class="mark" viewBox="20 60 362 120" aria-hidden="true"><g fill="#d9d9d9" stroke="#0b14c4" stroke-width="4" stroke-linejoin="round" paint-order="stroke"><circle cx="92" cy="84" r="16"/><path d="M70 104l40-4 10 42-12 14H62l6-28z"/><circle cx="133" cy="88" r="17"/><path d="M114 108l36-4 15 34-14 18h-34z"/><circle cx="252" cy="92" r="16"/><path d="M237 110l31-4 17 22-3 28h-38z"/><circle cx="310" cy="90" r="17"/><path d="M294 108l38-4 8 16-10 38h-42l-6-28z"/><circle cx="197" cy="100" r="17"/><path d="M170 123l58-3 22 30-15 12h-75l-20-7z"/><path d="M28 172h347l-20-12H48z"/></g><g fill="none" stroke="#0b14c4" stroke-width="4" stroke-linejoin="round"><path d="M80 138l15 8 17-14"/><path d="M133 160l30-10 10-22"/><path d="M226 156l20-6 16 8"/><path d="M270 140l22-12 14 18 30 2"/></g></svg>`;

// ---------- toast ----------
let toastTimer;
export function toast(text, action) {
  let t = document.getElementById('toast');
  if (!t) { t = h('div#toast', { role: 'status' }); document.body.append(t); }
  t.replaceChildren(h('span', text));
  if (action) t.append(h('button', { on: { click: () => { t.hidden = true; action.run(); } } }, action.label));
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, action ? 7000 : 3500);
}

// ---------- menus ----------
let openMenuEl = null;
export function closeMenu() { openMenuEl?.remove(); openMenuEl = null; }
export function menu(anchor, items) {
  closeMenu();
  const m = h('div.menu', { role: 'menu' });
  for (const it of items) {
    if (it === '-') { m.append(h('div.menu-sep')); continue; }
    if (it.head) { m.append(h('div.menu-head', it.head)); continue; }
    m.append(h(`button${it.danger ? '.danger' : ''}`, { role: 'menuitem', disabled: !!it.disabled, html: (it.icon ? icon(it.icon, 16) : '') + `<span>${esc(it.label)}</span>`,
      on: { click: e => { e.stopPropagation(); closeMenu(); it.run?.(); } } }));
  }
  document.body.append(m);
  const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.x, bottom: anchor.y, top: anchor.y };
  const mw = m.offsetWidth, mh = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - mw - 8, r.left)) + 'px';
  m.style.top = (r.bottom + mh + 8 > innerHeight ? Math.max(8, r.top - mh - 4) : r.bottom + 4) + 'px';
  openMenuEl = m;
  setTimeout(() => document.addEventListener('pointerdown', function off(e) { if (!m.contains(e.target)) { closeMenu(); document.removeEventListener('pointerdown', off, true); } }, true));
  return m;
}
addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });

// ---------- Markdown (safe: everything is escaped first; no raw HTML ever reaches the page) ----------
function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?=[^*\w]|$)/g, '$1<em>$2</em>')
    .replace(/(^|[^_\w])_([^_\n]+)_(?=[^_\w]|$)/g, '$1<em>$2</em>')
    .replace(/\[\[([^\]]+)\]\]/g, '<u>$1</u>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<u title="$2">$1</u>');
}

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
    if (!line.trim()) { i++; continue; }
    const hm = line.match(/^(#{1,4})\s+(.*)$/);
    if (hm) { out.push(`<h${hm[1].length + 1}>${inline(hm[2])}</h${hm[1].length + 1}>`); i++; continue; }
    if (/^>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote>${markdown(buf.join('\n'))}</blockquote>`); continue;
    }
    if (/^\s*[-*+]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const re = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/;
      const items = [];
      while (i < lines.length && re.test(lines[i])) {
        let item = lines[i++].replace(re, '');
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !re.test(lines[i])) item += ' ' + lines[i++].trim();
        items.push(`<li>${inline(item)}</li>`);
      }
      out.push(ordered ? `<ol>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`); continue;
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
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|>|```|\s*[-*+]\s|\s*\d+[.)]\s|\|)/.test(lines[i])) buf.push(lines[i++]);
    out.push(`<p>${buf.map(inline).join('<br>')}</p>`);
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
