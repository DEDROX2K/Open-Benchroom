// Open Benchroom — canvas client. One topic at the centre; every node can grow any lens.
'use strict';

// The app used to be called Ezuthu: move its saved settings and backups to the new keys, once.
try {
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith('ezuthu.')) continue;
    const nk = 'benchroom.' + k.slice(7);
    if (localStorage.getItem(nk) === null) localStorage.setItem(nk, localStorage.getItem(k));
    localStorage.removeItem(k);
  }
} catch {}

const $ = s => document.querySelector(s);
const stage = $('#stage'), world = $('#world'), nodesEl = $('#nodes'), edgesEl = $('#edges');

const ROOT_W = 460, USER_W = 380, AI_W = 360, CLAMP_H = 380, EST_AI_H = 300;
const ICON = {
  get x() { return icon('trash', 16); },
  get plus() { return icon('circle-plus', 16); },
  get search() { return icon('search', 16); },
  get pen() { return icon('pen', 16); },
};
const PALETTE = ['#8ab8f5', '#fbc36a', '#6fdc6f', '#f98a6a', '#14d4c0', '#f7a8e3', '#f585a8', '#8fd3f7', '#c4b1f7', '#d9c556', '#ff7a2f', '#b4b4b4'];

// Node glyphs: small solid shapes drawn in the chip's text colour.
const SHAPES = {
  square:   '<rect x="2" y="2" width="8" height="8" rx="1.6"/>',
  circle:   '<circle cx="6" cy="6" r="4.2"/>',
  triangle: '<path d="M6 1.6 11 10.2H1z" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/>',
  play:     '<path d="M3 1.8 10.4 6 3 10.2z" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/>',
  diamond:  '<path d="M6 1 11 6 6 11 1 6z"/>',
  star:     '<path d="m6 .9 1.55 3.3 3.6.45-2.65 2.5.68 3.57L6 8.97 2.82 10.72l.68-3.57L.85 4.65l3.6-.45z"/>',
  hexagon:  '<path d="M6 1 10.5 3.5v5L6 11 1.5 8.5v-5z"/>',
  heart:    '<path d="M6 10.6S1.2 7.7 1.2 4.4A2.6 2.6 0 0 1 6 3a2.6 2.6 0 0 1 4.8 1.4c0 3.3-4.8 6.2-4.8 6.2z"/>',
  bolt:     '<path d="M7 .8 2.2 6.8h3.3L4.8 11.2 9.8 5H6.4z"/>',
  spark:    '<path d="M6 .8c.5 2.9 2.3 4.7 5.2 5.2-2.9.5-4.7 2.3-5.2 5.2C5.5 8.3 3.7 6.5.8 6 3.7 5.5 5.5 3.7 6 .8z"/>',
  ring:     '<circle cx="6" cy="6" r="3.6" fill="none" stroke="currentColor" stroke-width="2"/>',
  cross:    '<path d="M4.6 1.2h2.8v3.4h3.4v2.8H7.4v3.4H4.6V7.4H1.2V4.6h3.4z"/>',
};
const SHAPE_NAMES = Object.keys(SHAPES);
const DEFAULT_ICON = { against: 'square', beyond: 'play', ethical: 'circle', dark: 'diamond', business: 'hexagon', soul: 'heart' };
const iconOf = t => (t && SHAPES[t.icon] ? t.icon : (t && DEFAULT_ICON[t.id]) || 'circle');
const glyph = (name, size = 12) => `<svg class="gl" viewBox="0 0 12 12" width="${size}" height="${size}" fill="currentColor" aria-hidden="true">${SHAPES[name] || SHAPES.circle}</svg>`;

// Chip text: a deep or pale tint of the chip colour, whichever reads better on it.
function lum(hex) {
  const v = String(hex || '#b4b4b4').replace('#', '');
  const ch = i => { const c = parseInt(v.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * ch(0) + 0.7152 * ch(2) + 0.0722 * ch(4);
}
const onColor = hex => { const L = lum(hex); return (L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? '#000' : '#fff'; };
const chipVars = color => `--c:${color};--on:${onColor(color)}`;
// A node chip: <span class="chip">◆ NAME</span>. extra = trailing HTML (× button etc.)
const chipHTML = (t, extra = '', cls = '') =>
  `<span class="chip ${cls}" style="${chipVars(t.color)}">${glyph(iconOf(t))}<span class="cn">${esc(t.name)}</span>${extra}</span>`;

let page = null;               // { id, v, title, titleLocked, view, nodes }
let view = { x: 0, y: 0, z: 1 };
let types = [];                 // lens types from the server
const els = new Map();          // node id -> element
const streams = new Map();      // node id -> AbortController
const startedAt = new Map();
let draft = null;               // { parent, quote, x, y, w, el }
let selectedId = null;

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
const byId = id => page && page.nodes.find(n => n.id === id);
const childrenOf = id => page ? page.nodes.filter(n => n.parent === id) : [];
const rootNode = () => page && page.nodes.find(n => !n.parent);
function descendants(id) {
  const out = [];
  const walk = pid => childrenOf(pid).forEach(c => { out.push(c); walk(c.id); });
  walk(id); return out;
}
function pathTo(n) {
  const out = [];
  for (let p = n; p; p = p.parent && byId(p.parent)) out.unshift(p);
  return out;
}
const clipText = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// The lens behind an AI node: the live type if it still exists, else the snapshot saved on the node.
function lensOf(n) {
  if (!n || n.kind !== 'ai') return null;
  const live = n.lens?.id && types.find(t => t.id === n.lens.id);
  return live || n.lens || { name: 'Lens', color: '#a3a3a3', prompt: '' };
}
const lensSnapshot = t => ({ id: t.id || null, name: t.name, color: t.color, prompt: t.prompt, icon: iconOf(t) });

// ---------------------------------------------------------------- error states
// Each failure gets a state that says what happened and offers the fix that actually works.
const ERROR_STATES = {
  server:      { tone: 'bad',   icon: 'circle-x',    title: 'Open Benchroom’s server stopped',     body: 'Nothing can be written or saved until it runs again. This retries by itself once the server is back.', actions: ['copy-start', 'retry'] },
  offline:     { tone: 'bad',   icon: 'cpu',         title: 'Model isn’t running',         body: 'LM Studio isn’t serving a model right now. Start it and this retries by itself.', actions: ['start', 'details'] },
  loading:     { tone: 'warn',  icon: 'cpu',         title: 'Model is still loading',      body: 'LM Studio is loading the model into memory. This retries by itself in a few seconds.', actions: ['retry', 'details'] },
  stalled:     { tone: 'warn',  icon: 'stop',        title: 'No reply for too long',       body: 'The model stopped sending text, usually because it’s busy with other nodes. Retry, or stop a few first.', actions: ['retry'] },
  empty:       { tone: 'warn',  icon: 'lightbulb',   title: 'Came back empty',             body: 'The model finished without writing anything. A retry usually fixes it.', actions: ['retry'] },
  context:     { tone: 'warn',  icon: 'layout-grid', title: 'Too much context',            body: 'This thread is longer than the model can read at once. Retry with only the last couple of steps.', actions: ['retry-short', 'details'] },
  model:       { tone: 'bad',   icon: 'circle-x',    title: 'LM Studio returned an error', body: 'The model couldn’t handle this request.', actions: ['retry', 'details'] },
  interrupted: { tone: 'muted', icon: 'stop',        title: 'Interrupted',                 body: 'Open Benchroom closed while this was being written.', actions: ['retry'] },
  stopped:     { tone: 'muted', icon: 'stop',        title: 'Stopped',                     body: 'You stopped this before it wrote anything.', actions: ['retry'] },
  unknown:     { tone: 'bad',   icon: 'circle-x',    title: 'Something went wrong',        body: '', actions: ['retry', 'details'] },
};
const ERROR_ACTIONS = {
  retry: ['rotate-cw', 'Retry'], 'retry-short': ['rotate-cw', 'Retry with less context'],
  start: ['cpu', 'Start model'], 'copy-start': ['copy', 'Copy start command'],
};
const AUTO_RETRY = new Set(['server', 'offline', 'loading']);
const FIRST_TOKEN_MS = 240000, STALL_MS = 90000;

// Older nodes stored the error as a sentence; newer ones as { code, detail }.
function errOf(n) {
  const e = n.error;
  if (e && typeof e === 'object') return e;
  const s = String(e || '');
  const code = /server/i.test(s) ? 'server' : /stopped/i.test(s) ? 'stopped' : /interrupt/i.test(s) ? 'interrupted'
    : /model isn|not running|offline/i.test(s) ? 'offline' : /returned nothing/i.test(s) ? 'empty' : 'unknown';
  return { code, detail: s };
}
function setError(n, code, detail = '') { n.status = 'error'; n.error = { code, detail: String(detail || '').slice(0, 600) }; }

function errorStateHTML(n) {
  const err = errOf(n), s = ERROR_STATES[err.code] || ERROR_STATES.unknown;
  const body = s.body || err.detail || 'No details were given.';
  let primary = true;
  const acts = s.actions.map(a => {
    if (a === 'details') return err.detail && err.detail !== body ? '<button class="st-link" data-do="details">Details</button>' : '';
    const [ic, label] = ERROR_ACTIONS[a];
    const html = `<button class="st-btn${primary ? ' primary' : ''}" data-do="${a}">${icon(ic, 14)}<span>${label}</span></button>`;
    primary = false; return html;
  }).join('');
  const auto = AUTO_RETRY.has(err.code) ? `<div class="st-auto">${icon('rotate-cw', 12)}Retrying automatically</div>` : '';
  return `<div class="state tone-${s.tone}" role="status">
    <div class="st-head">${icon(s.icon, 16)}<span>${s.title}</span></div>
    <p>${esc(body)}</p>${auto}
    <div class="st-actions">${acts}</div>
    <pre class="st-detail" hidden>${esc(err.detail)}</pre></div>`;
}

function runErrorAction(id, act, btn) {
  const n = byId(id); if (!n) return;
  if (act === 'retry') { n._auto = 0; regenerate(id); }
  else if (act === 'retry-short') { n.shortCtx = true; n._auto = 0; regenerate(id); }
  else if (act === 'start') startModel();
  else if (act === 'copy-start') copyStartCommand();
  else if (act === 'details') {
    const d = btn.closest('.state').querySelector('.st-detail');
    d.hidden = !d.hidden; btn.textContent = d.hidden ? 'Details' : 'Hide details';
    reheat(0.05);
  }
}

// ---------------------------------------------------------------- connection
const conn = { server: true, model: true, launcher: null, unsavedSince: null };
try { conn.launcher = localStorage.getItem('benchroom.launcher'); } catch {}

function retryWhere(codes) {
  if (!page) return;
  for (const n of page.nodes) {
    if (n.kind === 'ai' && n.status === 'error' && codes.includes(errOf(n).code) && !streams.has(n.id)) regenerate(n.id);
  }
}

function copyStartCommand() {
  if (!conn.launcher) return toast('Double-click OpenBenchroom.vbs in the Open Benchroom folder to start it again.');
  const cmd = `wscript "${conn.launcher}" reconnect`;
  navigator.clipboard.writeText(cmd)
    .then(() => toast('Copied. Press Win+R, paste it, then press Enter.'))
    .catch(() => toast(cmd));
}

function renderConnBanner() {
  const b = $('#conn');
  if (conn.server) { b.hidden = true; return; }
  const since = conn.unsavedSince
    ? `Changes since ${new Date(conn.unsavedSince).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} are kept in this window and will save as soon as it’s back.`
    : 'Everything up to now is saved.';
  b.innerHTML = `
    <span class="cb-icon">${icon('circle-x', 18)}</span>
    <div class="cb-text"><b>Open Benchroom’s server stopped</b><span>Nothing can be written or saved until it runs again. ${since}</span></div>
    <button class="cb-btn primary" data-do="copy-start">${icon('copy', 14)}<span>Copy start command</span></button>
    <button class="cb-btn" data-do="recheck"><span>Check again</span></button>`;
  b.hidden = false;
  $('#hint').hidden = true;
}
$('#conn').addEventListener('click', async e => {
  const b = e.target.closest('[data-do]'); if (!b) return;
  if (b.dataset.do === 'copy-start') copyStartCommand();
  else { b.disabled = true; b.querySelector('span').textContent = 'Checking…'; await checkStatus(); if (!conn.server) toast('Still can’t reach the server'); }
});

// ---------------------------------------------------------------- markdown (tiny)
function md(src, streaming = false) {
  src = String(src || '').replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();
  if (streaming) src = src.replace(/(^|\n)\s*([-*•]|\d+[.)])?\s*$/, '');
  const inline = s => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*(?!\s)([^*]+?)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
  const out = []; let list = null, para = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.map(i => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`); list = null; } };
  for (const raw of src.split('\n')) {
    const line = raw.trimEnd();
    let m;
    if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) { flushPara(); if (!list || list.tag !== 'ul') { flushList(); list = { tag: 'ul', items: [] }; } list.items.push(m[1]); }
    else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { flushPara(); if (!list || list.tag !== 'ol') { flushList(); list = { tag: 'ol', items: [] }; } list.items.push(m[1]); }
    else if ((m = line.match(/^#{1,6}\s+(.*)$/))) { flushPara(); flushList(); out.push(`<h4>${inline(m[1])}</h4>`); }
    else if (!line.trim()) { flushPara(); flushList(); }
    else if (list && /^\s{2,}/.test(raw)) { list.items[list.items.length - 1] += ' ' + line.trim(); }
    else { flushList(); para.push(line); }
  }
  flushPara(); flushList();
  return out.join('');
}

// ---------------------------------------------------------------- view
function applyView() {
  world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
  const g = 28 * view.z;
  stage.style.backgroundSize = `${g}px ${g}px`;
  stage.style.backgroundPosition = `${view.x}px ${view.y}px`;
  $('#zoom-level').textContent = Math.round(view.z * 100) + '%';
  hideSelTool();
  const wasGraph = document.body.classList.contains('graph-mode');
  if (wasGraph !== inGraph()) { drawEdges(); if (!inGraph()) graph.hover = null; }
  requestDraw();
  if (page) { page.view = { ...view }; scheduleSave(1500); }
}
const toWorld = (sx, sy) => ({ x: (sx - view.x) / view.z, y: (sy - view.y) / view.z });

function zoomAt(sx, sy, factor) {
  const z = Math.min(2.5, Math.max(0.06, view.z * factor));
  const w = toWorld(sx, sy);
  view.z = z; view.x = sx - w.x * z; view.y = sy - w.y * z;
  applyView();
}

let viewAnim = null;
function animateView(target, ms = 420) {
  cancelAnimationFrame(viewAnim);
  const from = { ...view }, t0 = performance.now();
  const ease = t => 1 - Math.pow(1 - t, 3);
  const step = now => {
    const t = Math.min(1, (now - t0) / ms), k = ease(t);
    view.x = from.x + (target.x - from.x) * k;
    view.y = from.y + (target.y - from.y) * k;
    view.z = from.z + (target.z - from.z) * k;
    applyView();
    if (t < 1) viewAnim = requestAnimationFrame(step);
  };
  viewAnim = requestAnimationFrame(step);
}

function rectOf(n) {
  const el = els.get(n.id);
  const h = el && el.offsetHeight ? el.offsetHeight : (n.kind === 'ai' ? EST_AI_H : 90);
  return { x: n.x - n.w / 2, y: n.y, w: n.w, h };
}
function bounds(rects) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rects) { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
function fitRect(b, { maxZ = 1, minZ = 0.06, pad = 80 } = {}) {
  const top = 64, W = innerWidth, H = innerHeight - top;
  const z = Math.min(maxZ, Math.max(minZ, Math.min((W - pad * 2) / b.w, (H - pad * 2) / b.h)));
  animateView({ z, x: W / 2 - (b.x + b.w / 2) * z, y: top + H / 2 - (b.y + b.h / 2) * z });
}
function fitView() { if (page.nodes.length) fitRect(bounds(page.nodes.map(rectOf))); }

// Bring a world rect into view at a readable zoom (stays in card mode).
function reveal(r, margin = 70) {
  const top = 70;
  const maxZ = Math.min((innerWidth - margin * 2) / r.w, (innerHeight - top - margin) / r.h);
  if (view.z > maxZ + 0.001 || view.z < 0.5) return fitRect(r, { maxZ: Math.min(1, Math.max(view.z, 0.5)), minZ: 0.5, pad: margin });
  const sx0 = r.x * view.z + view.x, sy0 = r.y * view.z + view.y;
  const sx1 = (r.x + r.w) * view.z + view.x, sy1 = (r.y + r.h) * view.z + view.y;
  let dx = 0, dy = 0;
  if (sx0 < margin) dx = margin - sx0; else if (sx1 > innerWidth - margin) dx = innerWidth - margin - sx1;
  if (sy0 < top + 20) dy = top + 20 - sy0; else if (sy1 > innerHeight - margin) dy = Math.max(innerHeight - margin - sy1, top + 20 - sy0);
  if (dx || dy) animateView({ x: view.x + dx, y: view.y + dy, z: view.z });
}
function zoomToNode(n, z = 0.9) {
  const r = rectOf(n);
  animateView({ z, x: innerWidth / 2 - (r.x + r.w / 2) * z, y: Math.max(90, innerHeight / 2 - (r.h * z) / 2) - r.y * z });
  select(n.id);
}

// ---------------------------------------------------------------- rendering
const ACT_ICON = { edit: 'pencil', delete: 'trash', stop: 'stop', copy: 'copy', regen: 'rotate-cw' };
const FOOT_ICON = { reply: 'reply', grow: 'git-branch', retry: 'rotate-cw' };
function buildNodeEl(n) {
  const el = document.createElement('div');
  el.className = `node ${n.kind} appear`;
  if (!n.parent) el.classList.add('root');
  el.dataset.id = n.id;

  const act = document.createElement('div');
  act.className = 'actions';
  const btn = (key, label, fn, cls = '') => {
    const b = document.createElement('button'); b.innerHTML = icon(ACT_ICON[key], 16); b.title = label; b.setAttribute('aria-label', label); b.dataset.act = key; if (cls) b.className = cls;
    b.onclick = e => { e.stopPropagation(); fn(); }; act.appendChild(b); return b;
  };
  const label = document.createElement('div'); label.className = 'label';
  const quote = document.createElement('blockquote'); quote.className = 'quote';
  const foot = document.createElement('div'); foot.className = 'foot';
  const footBtn = (cls, text, fn) => { const b = document.createElement('button'); b.className = `fbtn ${cls}`; b.innerHTML = icon(FOOT_ICON[cls], 16) + `<span>${text}</span>`; b.onclick = e => { e.stopPropagation(); fn(b); }; foot.appendChild(b); return b; };

  if (n.kind === 'user') {
    btn('edit', 'Edit', () => editUserNode(n.id));
    btn('delete', n.parent ? 'Delete' : 'Delete topic', () => deleteNode(n.id), 'danger');
    const t = document.createElement('div'); t.className = 'text';
    footBtn('grow', 'Grow', b => openPicker(b.getBoundingClientRect(), n.id));
    el.append(act, label, quote, t, foot);
  } else {
    btn('stop', 'Stop', () => streams.get(n.id)?.abort());
    btn('copy', 'Copy', () => { navigator.clipboard.writeText(byId(n.id)?.text || ''); toast('Copied'); });
    btn('regen', 'Regenerate', () => regenerate(n.id));
    btn('delete', 'Delete', () => deleteNode(n.id), 'danger');
    const thinking = document.createElement('div'); thinking.className = 'thinking'; thinking.innerHTML = '<span class="orb"></span><span class="t"></span>';
    const body = document.createElement('div'); body.className = 'body';
    body.addEventListener('click', e => {
      const b = e.target.closest('[data-do]'); if (!b) return;
      e.stopPropagation(); runErrorAction(n.id, b.dataset.do, b);
    });
    const more = document.createElement('button'); more.className = 'more';
    more.onclick = e => { e.stopPropagation(); const m = byId(n.id); m.expanded = !m.expanded; renderNode(m); reheat(0.15); scheduleSave(); };
    const det = document.createElement('details'); det.className = 'reasoning';
    det.innerHTML = '<summary>Reasoning</summary><div class="r-text"></div>';
    footBtn('reply', 'Reply', () => openDraft({ parent: n.id }));
    footBtn('grow', 'Grow', b => openPicker(b.getBoundingClientRect(), n.id));
    footBtn('retry', 'Retry', () => regenerate(n.id));
    el.append(act, label, quote, thinking, body, more, det, foot);
  }
  nodesEl.appendChild(el);
  els.set(n.id, el);
  setTimeout(() => el.classList.remove('appear'), 400);
  return el;
}

function renderNode(n) {
  const el = els.get(n.id) || buildNodeEl(n);
  el.style.left = (n.x - n.w / 2) + 'px'; el.style.top = n.y + 'px'; el.style.width = n.w + 'px';
  el.classList.toggle('selected', n.id === selectedId);
  el.classList.toggle('pinned', !!n.pinned && !!n.parent);

  const quote = el.querySelector('.quote');
  quote.hidden = !n.quote;
  if (n.quote) quote.textContent = n.quote;

  if (n.kind === 'user') {
    el.querySelector('.label').textContent = !n.parent ? 'Topic' : (byId(n.parent)?.kind === 'ai' ? `You → ${lensOf(byId(n.parent)).name}` : 'You');
    if (!el.classList.contains('editing')) el.querySelector('.text').textContent = n.text;
    return el;
  }

  const lens = lensOf(n);
  el.style.setProperty('--c', lens.color);
  el.querySelector('.label').innerHTML =
    `${chipHTML(lens, '', 'sm')}${n.mode === 'reply' ? '<span class="tag">reply</span>' : ''}${n.think ? '<span class="tag" title="Made with Deep think">deep</span>' : ''}`;

  const streaming = n.status === 'streaming', error = n.status === 'error';
  el.classList.toggle('streaming', streaming && !!n.text);
  el.classList.toggle('stopped', n.status === 'stopped');
  const act = el.querySelector('.actions');
  act.querySelector('[data-act="stop"]').hidden = !streaming;
  act.querySelector('[data-act="copy"]').hidden = streaming || error || !n.text;

  const thinking = el.querySelector('.thinking');
  const showThinking = streaming && !n.text;
  thinking.hidden = !showThinking;
  if (showThinking) {
    const words = n.reasoning ? n.reasoning.trim().split(/\s+/).length : 0;
    const secs = startedAt.has(n.id) ? Math.round((Date.now() - startedAt.get(n.id)) / 1000) : 0;
    const t = secs >= 3 ? ` · ${secs}s` : '';
    thinking.querySelector('.t').textContent = n._waiting && !words ? `Waiting for the model to load…${t}`
      : n.think ? (words ? `Thinking · ${words} words${t}` : `Thinking…${t}`) : `Writing…${t}`;
  }
  const body = el.querySelector('.body');
  body.hidden = showThinking;
  // An error keeps whatever text arrived before it, with the error state underneath.
  body.innerHTML = error ? (n.text ? md(n.text) : '') + errorStateHTML(n) : md(n.text, streaming);
  el.classList.toggle('errored', error);

  const more = el.querySelector('.more');
  body.classList.remove('clamped');
  const long = !streaming && !error && body.scrollHeight > CLAMP_H + 60;
  if (long && !n.expanded) body.classList.add('clamped');
  more.hidden = !long;
  more.textContent = n.expanded ? 'Show less' : 'Show more';

  const det = el.querySelector('details.reasoning');
  det.hidden = !(n.reasoning && n.text);
  if (!det.hidden) det.querySelector('.r-text').textContent = n.reasoning;
  el.querySelector('.fbtn.reply').hidden = streaming || error;
  el.querySelector('.fbtn.grow').hidden = streaming || error;
  el.querySelector('.fbtn.retry').hidden = n.status !== 'stopped';
  return el;
}

// Cheap per-frame update while the layout moves things.
function layoutChanged() {
  for (const n of page.nodes) {
    const el = els.get(n.id); if (!el) continue;
    el.style.left = (n.x - n.w / 2) + 'px'; el.style.top = n.y + 'px';
  }
  drawEdges(); requestDraw();
}

const pending = new Set();
let rafQueued = false;
function queueRender(n) {
  pending.add(n.id);
  if (rafQueued) return;
  rafQueued = true;
  requestAnimationFrame(() => {
    rafQueued = false;
    let grew = false;
    for (const id of pending) {
      const node = byId(id); if (!node) continue;
      renderNode(node);
      const h = els.get(id)?.offsetHeight || 0;
      if (Math.abs(h - (node._h || 0)) > 4) { node._h = h; grew = true; }
    }
    pending.clear();
    if (grew) reheat(0.08);
    drawEdges(); requestDraw();
  });
}
setInterval(() => { for (const id of streams.keys()) { const n = byId(id); if (n && !n.text) queueRender(n); } }, 1000);

function renderAll() {
  nodesEl.querySelectorAll('.node:not(.draft)').forEach(e => e.remove());
  els.clear();
  for (const n of page.nodes) renderNode(n);
  drawEdges(); requestDraw(); updateChrome();
}

function drawEdges() {
  if (!page) return;
  if (inGraph()) { edgesEl.innerHTML = ''; return; }
  const out = [];
  const line = (a, b, cls, color) => {
    const ca = centerOf(a), cb = centerOf(b);
    out.push(`<line class="${cls}" x1="${ca.x}" y1="${ca.y}" x2="${cb.x}" y2="${cb.y}"${color ? ` stroke="${color}"` : ''}/>`);
  };
  for (const n of page.nodes) {
    const p = n.parent && byId(n.parent); if (!p) continue;
    if (n.kind === 'ai') line(rectOf(p), rectOf(n), 'e-lens');
    else line(rectOf(p), rectOf(n), 'e-user');
  }
  if (draft && draft.parent) { const p = byId(draft.parent); if (p) line(rectOf(p), { x: draft.x - draft.w / 2, y: draft.y, w: draft.w, h: draft.el.offsetHeight }, 'e-user'); }
  edgesEl.innerHTML = out.join('');
}

function updateChrome() {
  const empty = !page.nodes.length;
  document.body.classList.toggle('home', empty);
  $('#home').hidden = !empty;
  $('#hint').hidden = empty || !conn.server;
  if (!empty) stopVoice();
  renderSheets();
}

function select(id) {
  const prev = selectedId; selectedId = id;
  for (const i of [prev, id]) { const n = i && byId(i); if (n) renderNode(n); }
}

// ---------------------------------------------------------------- growing
const autoTypes = () => types.filter(t => t.auto);
// The nodes this file grows around every new thought. Shared by all pages of the file.
function activeTypes() {
  if (!page || !Array.isArray(page.active)) return autoTypes();
  return page.active.map(id => types.find(t => t.id === id)).filter(Boolean);
}
function setActive(ids) { page.active = [...new Set(ids)]; renderHomeChips(); scheduleSave(); }

function spawnLenses(parent, defs, opts = {}) {
  if (!defs.length) return [];
  const think = $('#think-toggle').checked;
  const angles = slotAngles(parent, defs.length);
  const made = defs.map((def, i) => {
    const pos = placeAt(parent, angles[i], AI_W, EST_AI_H);
    const n = {
      id: uid(), kind: 'ai', parent: parent.id, x: pos.x, y: pos.y, w: AI_W,
      lens: lensSnapshot(def), mode: opts.mode || 'lens', quote: opts.quote || null,
      text: '', status: 'streaming', think,
    };
    page.nodes.push(n); renderNode(n);
    return n;
  });
  made.forEach(n => generate(n.id));
  reheat(0.6);
  updateChrome();
  reveal(bounds([rectOf(parent), ...made.map(rectOf)]));
  scheduleSave();
  return made;
}

// ---------------------------------------------------------------- composer
// A root thought is written in the home composer; replies and child thoughts get an in-canvas draft.
function openDraft({ parent = null, quote = null } = {}) {
  const p = parent && byId(parent);
  if (!p) { closeDraft(); return showHome(); }
  closeDraft();
  closePicker();
  const w = USER_W;
  const pos = placeAt(p, slotAngles(p, 1)[0], w, 130), x = pos.x, y = pos.y;
  const el = document.createElement('div');
  el.className = 'node user draft appear';
  el.style.left = (x - w / 2) + 'px'; el.style.top = y + 'px'; el.style.width = w + 'px';
  const ctx = p.kind === 'ai'
    ? `<div class="ctx">Replying to ${chipHTML(lensOf(p), '', 'sm')}</div>`
    : `<div class="ctx">New thought under “${esc(clipText(p.text, 40))}”, grows this file’s nodes</div>`;
  el.innerHTML = `
    ${ctx}
    ${quote ? `<blockquote class="quote">${esc(quote)}</blockquote>` : ''}
    <textarea rows="1" placeholder="${p.kind === 'ai' ? 'Push back, agree, ask why…' : 'Write a thought…'}"></textarea>
    <div class="draft-foot"><span><kbd>Enter</kbd> ${p.kind === 'ai' ? 'to reply' : 'to grow'} · <kbd>Shift</kbd>+<kbd>Enter</kbd> new line · <kbd>Esc</kbd></span><button class="send" disabled>${p.kind === 'ai' ? 'Reply' : 'Grow'}</button></div>`;
  nodesEl.appendChild(el);
  draft = { parent, quote, x, y, w, el };
  const ta = el.querySelector('textarea'), send = el.querySelector('.send');
  const grow = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; send.disabled = !ta.value.trim(); drawEdges(); };
  ta.addEventListener('input', grow);
  ta.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submitDraft(); }
    else if (e.key === 'Escape') { e.preventDefault(); closeDraft(); }
  });
  send.onclick = e => { e.stopPropagation(); submitDraft(); };
  el.addEventListener('pointerdown', e => e.stopPropagation());
  el.addEventListener('dblclick', e => e.stopPropagation());
  drawEdges();
  reveal({ x: x - w / 2, y, w, h: 180 });
  setTimeout(() => ta.focus({ preventScroll: true }), 30);
}

function closeDraft() {
  if (!draft) return;
  draft.el.remove(); draft = null; drawEdges();
}

function submitDraft() {
  if (!draft) return;
  const text = draft.el.querySelector('textarea').value.trim();
  if (!text) return;
  const { parent, quote, x, y, w } = draft;
  closeDraft();
  addThought({ parent, quote, x, y, w, text });
}

function addThought({ parent = null, quote = null, x = 0, y = -40, w = ROOT_W, text }) {
  const n = { id: uid(), kind: 'user', parent, x, y, w, text, quote };
  page.nodes.push(n);
  renderNode(n);
  updateChrome();
  select(n.id);
  const p = parent && byId(parent);
  if (!p && !page.titleLocked && (page.cur === 0 || page.title === 'Untitled')) setTitle(text.slice(0, 60), false);
  if (p && p.kind === 'ai') spawnLenses(n, [lensOf(p)], { mode: 'reply' });
  else if (activeTypes().length) spawnLenses(n, activeTypes());
  else { toast('No nodes are set to grow. Pick some under Nodes, or use Grow'); reheat(0.3); }
  scheduleSave();
}

// ---------------------------------------------------------------- home
const homeInput = $('#home-input'), homeOk = $('#home-ok');
const X_SVG = '<svg viewBox="0 0 12 12" width="9" height="9" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
function showHome() {
  updateChrome();
  renderHomeChips();
  homeInput.placeholder = page && page.cur > 0 ? 'What’s next on your mind?' : 'What’s on your mind?';
  sizeHomeInput();
  setTimeout(() => homeInput.focus({ preventScroll: true }), 30);
}
function sizeHomeInput() {
  homeInput.style.height = 'auto';
  homeInput.style.height = Math.min(240, Math.max(48, homeInput.scrollHeight)) + 'px';
  homeOk.disabled = !homeInput.value.trim();
}
function renderHomeChips() {
  const box = $('#home-chips'); if (!box || !page) return;
  box.innerHTML = activeTypes().map(t => chipHTML(t,
    `<button class="cx" data-off="${t.id}" title="Don’t grow ${esc(t.name)}" aria-label="Remove ${esc(t.name)}">${X_SVG}</button>`)).join('') +
    `<button class="chip-add" id="home-add" title="Choose nodes" aria-label="Choose nodes"><svg viewBox="0 0 16 16" width="12" height="12"><path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>`;
}
$('#home-chips').addEventListener('click', e => {
  const off = e.target.closest('[data-off]');
  if (off) { setActive(activeTypes().map(t => t.id).filter(id => id !== off.dataset.off)); return; }
  if (e.target.closest('#home-add')) openNodesDialog();
});
function submitHome() {
  const text = homeInput.value.trim();
  if (!text) return;
  homeInput.value = ''; sizeHomeInput(); stopVoice();
  view = { x: innerWidth / 2, y: innerHeight / 2 - 20, z: 1 }; applyView();
  addThought({ text });
}
homeInput.addEventListener('input', sizeHomeInput);
homeInput.addEventListener('keydown', e => {
  e.stopPropagation();
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submitHome(); }
});
homeOk.onclick = submitHome;
$('#home').addEventListener('pointerdown', e => { if (!e.target.closest('.composer')) setTimeout(() => homeInput.focus(), 0); });
$('#home-model').onclick = () => {
  if (!conn.server) return copyStartCommand();
  if (conn.model) return toast(pill.title);
  startModel();
};

// Voice: dictation into the composer, where the browser offers speech recognition.
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
const voiceBox = $('#voice-switch input');
let recog = null;
if (!Speech) { voiceBox.disabled = true; $('#voice-switch').title = 'Voice input isn’t available in this browser'; }
function stopVoice() { if (recog) { const r = recog; recog = null; try { r.stop(); } catch {} } voiceBox.checked = false; }
voiceBox.onchange = () => {
  if (!voiceBox.checked) return stopVoice();
  const r = recog = new Speech();
  r.continuous = true; r.interimResults = true; r.lang = navigator.language || 'en-US';
  const base = homeInput.value ? homeInput.value.replace(/\s*$/, ' ') : '';
  let finalText = '';
  r.onresult = e => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const s = e.results[i][0].transcript;
      if (e.results[i].isFinal) finalText += s; else interim += s;
    }
    homeInput.value = base + finalText + interim; sizeHomeInput();
  };
  r.onerror = ev => { if (recog === r) { stopVoice(); toast(ev.error === 'not-allowed' ? 'Microphone access was blocked' : 'Voice input stopped'); } };
  r.onend = () => { if (recog === r) { recog = null; voiceBox.checked = false; } };
  try { r.start(); homeInput.focus(); } catch { stopVoice(); }
};

function editUserNode(id) {
  const n = byId(id); const el = els.get(id);
  if (!n || !el || el.classList.contains('editing')) return;
  el.classList.add('editing');
  const txt = el.querySelector('.text');
  const ta = document.createElement('textarea');
  ta.className = 'edit'; ta.value = n.text; ta.rows = 1;
  txt.after(ta);
  const grow = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  const finish = commit => {
    if (!el.classList.contains('editing')) return;
    el.classList.remove('editing');
    const v = ta.value.trim();
    ta.remove();
    if (commit && v && v !== n.text) {
      checkpoint();
      n.text = v; renderNode(n);
      if (!n.parent && !page.titleLocked) setTitle(v.slice(0, 60), false);
      childrenOf(id).filter(c => c.kind === 'ai').forEach(c => regenerate(c.id));
      toast('Updated, its nodes are growing again');
    } else renderNode(n);
    reheat(0.1);
  };
  ta.addEventListener('input', grow);
  ta.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  ta.addEventListener('blur', () => finish(false));
  ta.addEventListener('pointerdown', e => e.stopPropagation());
  grow(); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
}

// ---------------------------------------------------------------- generation
const pathFor = n => pathTo(n).map(p => ({ who: p.kind === 'user' ? 'user' : lensOf(p).name, text: p.text, quote: p.quote || null }));

const codedError = (code, detail) => Object.assign(new Error(detail), { code });

async function generate(id) {
  const n = byId(id); if (!n) return;
  const parent = byId(n.parent); if (!parent) return;
  streams.get(id)?.abort();
  Object.assign(n, { text: '', reasoning: '', status: 'streaming', error: '', expanded: false, _waiting: false, _stalled: false });

  // No point calling a server we already know is down: park it, it retries on reconnect.
  if (!conn.server) { setError(n, 'server', 'The server was offline when this started.'); queueRender(n); return; }

  const ctrl = new AbortController(); streams.set(id, ctrl); startedAt.set(id, Date.now());
  queueRender(n);
  const lens = lensOf(n);
  let lastEvent = Date.now();
  // Watchdog: a reply that goes silent is aborted and shown as stalled, instead of spinning forever.
  const watchdog = setInterval(() => {
    const limit = n.text || n.reasoning ? STALL_MS : FIRST_TOKEN_MS;
    if (Date.now() - lastEvent > limit) { n._stalled = true; ctrl.abort(); }
  }, 5000);
  const network = e => (e.name === 'AbortError' ? e : codedError('server', e.message));
  try {
    const path = pathFor(parent);
    const res = await fetch('/api/generate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
      body: JSON.stringify({ lens: { name: lens.name, prompt: lens.prompt }, mode: n.mode, quote: n.quote, think: !!n.think, path: n.shortCtx ? path.slice(-2) : path, context: n.shortCtx ? [] : sheetContext() }),
    }).catch(e => { throw network(e); });
    if (!res.ok || !res.body) throw codedError('server', `Open Benchroom’s server answered ${res.status}.`);
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read().catch(e => { throw network(e); });
      if (done) break;
      lastEvent = Date.now();
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        if (!chunk.startsWith('data:')) continue;
        const ev = JSON.parse(chunk.slice(5));
        if (ev.t === 'c') n.text += ev.d;
        else if (ev.t === 'r') n.reasoning += ev.d;
        else if (ev.t === 'wait') n._waiting = true;
        else if (ev.t === 'error') throw codedError(ev.code || 'model', ev.d);
        queueRender(n);
      }
    }
    n.text = n.text.trim();
    if (n.text) { n.status = 'done'; n.error = ''; n._auto = 0; }
    else setError(n, 'empty');
  } catch (e) {
    if (e.name === 'AbortError') {
      if (n._stalled) setError(n, 'stalled', `No new text for ${Math.round((n.text ? STALL_MS : FIRST_TOKEN_MS) / 1000)} seconds.`);
      else if (n.text) { n.status = 'stopped'; n.error = ''; }
      else setError(n, 'stopped');
    } else {
      setError(n, e.code || 'unknown', e.message);
      if (e.code === 'server' || e.code === 'offline') checkStatus();
      // A model that's mid-load usually answers within seconds: retry a few times by itself.
      if (e.code === 'loading' && (n._auto = (n._auto || 0) + 1) <= 3) {
        setTimeout(() => { const m = byId(id); if (m && m.status === 'error' && errOf(m).code === 'loading') regenerate(id); }, 6000 * n._auto);
      }
    }
  } finally {
    clearInterval(watchdog);
    if (streams.get(id) === ctrl) { streams.delete(id); startedAt.delete(id); }
    queueRender(n);
    scheduleSave();
  }
}

function regenerate(id) {
  const n = byId(id); if (!n || n.kind !== 'ai') return;
  const live = n.lens?.id && types.find(t => t.id === n.lens.id);
  if (live) n.lens = lensSnapshot(live);
  n.think = $('#think-toggle').checked;
  generate(id);
}

function stopAll() {
  if (!streams.size) return false;
  for (const c of streams.values()) c.abort();
  return true;
}

// ---------------------------------------------------------------- undo
const undoStack = [];
const stripTransient = (k, v) => (k.startsWith('_') ? undefined : v);
function checkpoint() {
  undoStack.push(JSON.stringify(page.nodes, stripTransient));
  if (undoStack.length > 60) undoStack.shift();
}
function undo() {
  if (!undoStack.length) return toast('Nothing to undo');
  const prev = JSON.parse(undoStack.pop());
  for (const id of streams.keys()) {
    const i = prev.findIndex(p => p.id === id), live = byId(id);
    if (i >= 0 && live) prev[i] = live;
  }
  for (const [id, c] of streams) if (!prev.some(p => p.id === id)) c.abort();
  page.nodes = prev;
  if (draft) closeDraft();
  renderAll(); reheat(0.2); scheduleSave();
  toast('Undone');
}

function deleteNode(id) {
  const n = byId(id); if (!n) return;
  checkpoint();
  const gone = [n, ...descendants(id)];
  const ids = new Set(gone.map(g => g.id));
  for (const g of gone) { streams.get(g.id)?.abort(); els.get(g.id)?.remove(); els.delete(g.id); }
  page.nodes = page.nodes.filter(x => !ids.has(x.id));
  if (ids.has(selectedId)) selectedId = null;
  drawEdges(); requestDraw(); updateChrome(); scheduleSave(); reheat(0.2);
  toast(gone.length > 1 ? `Deleted ${gone.length} nodes` : 'Deleted', { label: 'Undo', fn: undo });
  if (!page.nodes.length) openDraft();
}

// ---------------------------------------------------------------- node picker (Grow)
const picker = $('#picker');
let pickerCtx = null;

function openPicker(anchor, parentId, quote = null) {
  const p = byId(parentId); if (!p) return;
  hideSelTool();
  pickerCtx = { parentId, quote, suggestions: null, loading: false };
  renderPicker();
  picker.hidden = false;
  const pw = picker.offsetWidth, ph = picker.offsetHeight;
  let left = anchor.left, top = anchor.bottom + 8;
  if (left + pw > innerWidth - 12) left = innerWidth - pw - 12;
  if (top + ph > innerHeight - 12) top = Math.max(12, anchor.top - ph - 8);
  picker.style.left = Math.max(12, left) + 'px'; picker.style.top = top + 'px';
}
function closePicker() { picker.hidden = true; pickerCtx = null; }

function renderPicker() {
  const { parentId, quote, suggestions, loading, error } = pickerCtx;
  const p = byId(parentId);
  const have = new Set(childrenOf(parentId).filter(c => c.kind === 'ai' && !c.quote).map(c => c.lens?.id).filter(Boolean));
  picker.innerHTML = `
    <div class="pk-head">${quote ? `Apply a node to <q>${esc(clipText(quote, 60))}</q>` : `Grow <q>${esc(clipText(p.text || lensOf(p)?.name, 40))}</q>`}</div>
    <div class="pk-list">${types.map(t => `
      <button class="pk-row" data-type="${t.id}">${chipHTML(t, '', 'sm')}<span></span>${!quote && have.has(t.id) ? '<em>grown</em>' : ''}</button>`).join('')}
    </div>
    <div class="pk-sep"></div>
    <button class="pk-row pk-suggest" ${loading ? 'disabled' : ''}>${ICON.search}<span>${loading ? 'Thinking of nodes… (can take a minute)' : suggestions ? 'Suggest different nodes' : 'Suggest nodes for this'}</span></button>
    ${error ? `<div class="pk-err">${esc(error)}</div>` : ''}
    ${suggestions ? `<div class="pk-list">${suggestions.map((s, i) => `
      <div class="pk-sugg"><button class="pk-row" data-sugg="${i}" title="${esc(s.prompt)}">${chipHTML(s, '', 'sm')}<span></span></button>
      <button class="pk-save" data-save="${i}" title="Save to my nodes">Save</button></div>`).join('')}</div>` : ''}
    <div class="pk-sep"></div>
    <button class="pk-row pk-write">${ICON.pen}<span>${p.kind === 'ai' ? 'Reply in my own words' : 'Write my own thought here'}</span></button>
    <button class="pk-row pk-new">${ICON.plus}<span>New node type…</span></button>`;
}

picker.addEventListener('pointerdown', e => e.stopPropagation());
picker.addEventListener('click', async e => {
  const ctx = pickerCtx; if (!ctx) return;
  const p = byId(ctx.parentId); if (!p) return closePicker();
  const row = e.target.closest('button'); if (!row) return;
  if (row.dataset.type) {
    const t = types.find(x => x.id === row.dataset.type);
    closePicker(); spawnLenses(p, [t], { quote: ctx.quote });
  } else if (row.dataset.sugg) {
    const s = ctx.suggestions[+row.dataset.sugg];
    closePicker(); spawnLenses(p, [{ ...s, id: null }], { quote: ctx.quote });
  } else if (row.dataset.save) {
    const s = ctx.suggestions[+row.dataset.save];
    types.push({ id: slugId(s.name), name: s.name, color: s.color, icon: s.icon, prompt: s.prompt, auto: false });
    await saveTypes();
    row.textContent = 'Saved'; row.disabled = true;
    ctx.suggestions.splice(+row.dataset.save, 1); renderPicker();
    toast(`“${s.name}” saved to your nodes`);
  } else if (row.classList.contains('pk-suggest')) {
    ctx.loading = true; ctx.error = null; renderPicker();
    const existing = [...types.map(t => t.name), ...childrenOf(p.id).filter(c => c.kind === 'ai').map(c => lensOf(c).name)];
    try {
      const r = await (await fetch('/api/suggest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: pathFor(p), existing }) })).json();
      if (pickerCtx !== ctx) return;
      if (r.ok) ctx.suggestions = r.lenses.map((l, i) => ({ ...l, color: PALETTE[(6 + i * 2) % PALETTE.length], icon: SHAPE_NAMES[(5 + i) % SHAPE_NAMES.length] }));
      else ctx.error = ({
        offline: 'The model isn’t running. Start it from the status pill at the top, then try again.',
        loading: 'The model is still loading. Try again in a few seconds.',
        garbled: 'The suggestions came back in a format Open Benchroom couldn’t read. Try again.',
        empty: 'The model didn’t suggest anything usable. Try again.',
      })[r.code] || `Couldn’t get suggestions: ${r.error}`;
    } catch { ctx.error = 'Open Benchroom’s server isn’t reachable, so suggestions can’t load.'; checkStatus(); }
    ctx.loading = false; if (pickerCtx === ctx) renderPicker();
  } else if (row.classList.contains('pk-write')) {
    closePicker(); openDraft({ parent: p.id, quote: ctx.quote });
  } else if (row.classList.contains('pk-new')) {
    const after = { spawnOn: p.id, quote: ctx.quote };
    closePicker(); openLensEditor(null, after);
  }
});

// ---------------------------------------------------------------- selection → respond
const selTool = $('#seltool');
let selCtx = null;
function hideSelTool() { if (!selTool.hidden) selTool.hidden = true; selCtx = null; }
function checkSelection() {
  const sel = getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return hideSelTool();
  const text = sel.toString().replace(/\s+/g, ' ').trim();
  if (text.length < 2) return hideSelTool();
  const elOf = nd => (nd && (nd.nodeType === 1 ? nd : nd.parentElement))?.closest('.node');
  const a = elOf(sel.anchorNode), b = elOf(sel.focusNode);
  if (!a || a !== b || a.classList.contains('draft')) return hideSelTool();
  const n = byId(a.dataset.id); if (!n) return hideSelTool();
  const r = sel.getRangeAt(0).getBoundingClientRect();
  selCtx = { id: n.id, quote: clipText(text, 800) };
  selTool.hidden = false;
  const left = Math.min(innerWidth - selTool.offsetWidth / 2 - 8, Math.max(selTool.offsetWidth / 2 + 8, r.left + r.width / 2));
  selTool.style.left = left + 'px';
  selTool.style.top = Math.max(60, r.top - 10) + 'px';
}
document.addEventListener('pointerup', () => setTimeout(checkSelection, 0));
document.addEventListener('keyup', e => { if (e.shiftKey) checkSelection(); });
document.addEventListener('selectionchange', () => { const s = getSelection(); if (!s || s.isCollapsed) hideSelTool(); });
selTool.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); });
selTool.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !selCtx) return;
  const { id, quote } = selCtx; const n = byId(id); if (!n) return;
  const rect = b.getBoundingClientRect();
  getSelection().removeAllRanges(); hideSelTool();
  const act = b.dataset.sel;
  if (act === 'reply') openDraft({ parent: id, quote });
  else if (act === 'lens') openPicker(rect, id, quote);
  else {
    const t = types.find(x => x.id === act);
    if (t) spawnLenses(n, [t], { quote });
  }
});

// ---------------------------------------------------------------- nodes dialog + editor
const slugId = name => (name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'node') + '-' + Math.random().toString(36).slice(2, 6);

async function loadTypes() {
  try { const r = await fetch('/api/types'); if (r.ok) types = await r.json(); } catch { /* keep the nodes we already have */ }
  typesChanged();
}
async function saveTypes() {
  const body = types.map(({ builtin, default: _d, ...t }) => t);
  try { types = await (await fetch('/api/types', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json(); }
  catch { toast('Couldn’t save nodes'); }
  typesChanged();
  if (page) renderAll();
}
function typesChanged() {
  renderHomeChips();
  if (nodesWork) renderNodesDialog();
}

// Nodes: the chips on top grow around every new thought in this file; the rest are a click away.
const nodesBack = $('#nodes-back'), nodesEach = $('#nodes-each');
let nodesWork = null;   // working copy of the active ids while the dialog is open
const EDIT_SVG = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M7.6 2.2l2.2 2.2-5.6 5.6H2V7.8z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';

function openNodesDialog() {
  closePicker();
  nodesWork = activeTypes().map(t => t.id);
  try { nodesEach.checked = localStorage.getItem('benchroom.each') !== '0'; } catch { nodesEach.checked = true; }
  renderNodesDialog();
  nodesBack.hidden = false;
  setTimeout(() => $('#nodes-done').focus(), 30);
}
function closeNodesDialog() { nodesBack.hidden = true; nodesWork = null; }

function renderNodesDialog() {
  const on = nodesWork.map(id => types.find(t => t.id === id)).filter(Boolean);
  $('#nodes-active').innerHTML = on.length
    ? on.map(t => `<span class="chip-wrap" data-id="${t.id}">${chipHTML(t,
        `<button type="button" class="cx" data-off="${t.id}" aria-label="Remove ${esc(t.name)}" title="Remove">${X_SVG}</button>`, 'lg on')}</span>`).join('')
    : '<p class="empty-note">No nodes yet. Pick some below, they’ll grow around every new thought.</p>';
  const off = types.filter(t => !nodesWork.includes(t.id));
  $('#nodes-all').innerHTML =
    `<button type="button" class="chip-create" id="nodes-create"><span class="pl">+</span>Create</button>` +
    off.map(t => `<span class="chip-out" data-on="${t.id}" role="button" tabindex="0" title="Add ${esc(t.name)}">
        <span class="cn">${esc(t.name)}</span>
        <button type="button" class="ce" data-edit="${t.id}" aria-label="Edit ${esc(t.name)}" title="Edit">${EDIT_SVG}</button></span>`).join('');
}

$('#nodes-dialog').addEventListener('click', e => {
  const t = e.target;
  const offB = t.closest('[data-off]'), editB = t.closest('[data-edit]'), onB = t.closest('[data-on]');
  if (offB) { nodesWork = nodesWork.filter(id => id !== offB.dataset.off); renderNodesDialog(); }
  else if (editB) openLensEditor(types.find(x => x.id === editB.dataset.edit));
  else if (onB) { nodesWork.push(onB.dataset.on); renderNodesDialog(); }
  else if (t.closest('#nodes-create')) openLensEditor(null, { toWork: true });
  else if (t.closest('.chip-wrap')) openLensEditor(types.find(x => x.id === t.closest('.chip-wrap').dataset.id));
});
$('#nodes-dialog').addEventListener('keydown', e => {
  e.stopPropagation();
  if (e.key === 'Escape') closeNodesDialog();
  else if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-on]')) { e.preventDefault(); e.target.click(); }
});
nodesBack.addEventListener('pointerdown', e => { if (e.target === nodesBack) closeNodesDialog(); });
$('#nodes-close').onclick = closeNodesDialog;
$('#nodes-done').onclick = async () => {
  const ids = [...nodesWork], each = nodesEach.checked;
  try { localStorage.setItem('benchroom.each', each ? '1' : '0'); } catch {}
  closeNodesDialog();
  if (page) setActive(ids);
  if (each) {
    let changed = false;
    for (const t of types) { const a = ids.includes(t.id); if (!!t.auto !== a) { t.auto = a; changed = true; } }
    if (changed) await saveTypes();
  }
};

// Create / edit one node
const modalBack = $('#modal-back'), lensForm = $('#lens-form');
const iconPop = $('#icon-pop');
let editing = null;
function openLensEditor(type, after = null) {
  editing = { type, after, color: type ? type.color : PALETTE[types.length % PALETTE.length], icon: type ? iconOf(type) : SHAPE_NAMES[types.length % SHAPE_NAMES.length] };
  $('#lens-form-title .t').textContent = type ? 'Edit Node' : 'Create Nodes';
  lensForm.name.value = type ? type.name : '';
  lensForm.prompt.value = type ? type.prompt : '';
  $('#lens-reset').hidden = !(type && type.builtin);
  $('#lens-delete').hidden = !(type && !type.builtin);
  $('#lens-delete').textContent = 'Delete node';
  iconPop.hidden = true;
  renderSwatches();
  modalBack.hidden = false;
  setTimeout(() => (type ? lensForm.prompt : lensForm.name).focus(), 30);
}
function paintEditor() {
  const vars = chipVars(editing.color);
  $('#name-chip').setAttribute('style', vars);
  $('#name-chip .glyph').innerHTML = glyph(editing.icon, 13);
  const tile = $('#icon-tile');
  tile.setAttribute('style', vars);
  tile.innerHTML = glyph(editing.icon, 18);
}
function renderSwatches() {
  const row = $('#swatch-row');
  const list = PALETTE.slice(0, 8);
  const custom = !list.includes(editing.color);
  row.innerHTML = list.map(c => `<button type="button" class="sw${c === editing.color ? ' on' : ''}" style="--c:${c}" data-c="${c}" aria-label="Colour ${c}"></button>`).join('') +
    `<label class="sw custom${custom ? ' on' : ''}" title="Pick any colour"${custom ? ` style="--c:${editing.color}"` : ''}><input type="color" value="${editing.color}"></label>`;
  row.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { editing.color = b.dataset.c; renderSwatches(); });
  row.querySelector('input').oninput = e => {
    editing.color = e.target.value;
    row.querySelectorAll('.sw').forEach(s => s.classList.remove('on'));
    const lab = row.querySelector('.custom'); lab.classList.add('on'); lab.style.setProperty('--c', editing.color);
    paintEditor();
  };
  paintEditor();
}
$('#icon-tile').onclick = e => {
  e.stopPropagation();
  if (!iconPop.hidden) { iconPop.hidden = true; return; }
  iconPop.innerHTML = SHAPE_NAMES.map(s => `<button type="button" data-ic="${s}" class="${s === editing.icon ? 'on' : ''}" aria-label="${s}" title="${s}">${glyph(s, 14)}</button>`).join('');
  iconPop.hidden = false;
};
iconPop.addEventListener('click', e => {
  const b = e.target.closest('[data-ic]'); if (!b) return;
  editing.icon = b.dataset.ic; iconPop.hidden = true; paintEditor();
});
lensForm.addEventListener('pointerdown', e => { if (!e.target.closest('#icon-pop, #icon-tile')) iconPop.hidden = true; });
function closeLensEditor() { modalBack.hidden = true; editing = null; iconPop.hidden = true; }
$('#lens-cancel').onclick = closeLensEditor;
modalBack.addEventListener('pointerdown', e => { if (e.target === modalBack) closeLensEditor(); });
$('#lens-reset').onclick = () => {
  const d = editing?.type?.default; if (!d) return;
  lensForm.name.value = d.name; lensForm.prompt.value = d.prompt; editing.color = d.color; editing.icon = iconOf(d); renderSwatches();
};
$('#lens-delete').onclick = async e => {
  const b = e.currentTarget, t = editing?.type; if (!t) return;
  if (b.textContent !== 'Delete? Click again') { b.textContent = 'Delete? Click again'; return; }
  closeLensEditor();
  types = types.filter(x => x.id !== t.id);
  if (nodesWork) nodesWork = nodesWork.filter(id => id !== t.id);
  if (page && Array.isArray(page.active)) setActive(page.active.filter(id => id !== t.id));
  await saveTypes();
  toast(`“${t.name}” deleted`);
};
lensForm.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { if (!iconPop.hidden) iconPop.hidden = true; else closeLensEditor(); } });
lensForm.addEventListener('submit', async e => {
  e.preventDefault();
  const name = lensForm.name.value.trim(), prompt = lensForm.prompt.value.trim();
  if (!name || !prompt) return;
  const { type, after, color, icon } = editing;
  let saved;
  if (type) { Object.assign(type, { name, prompt, color, icon }); saved = type; }
  else { saved = { id: slugId(name), name, prompt, color, icon, auto: false }; types.push(saved); }
  closeLensEditor();
  if (after?.toWork && nodesWork) nodesWork.push(saved.id);
  await saveTypes();
  toast(type ? `“${name}” updated` : `“${name}” added to your nodes`);
  if (after?.spawnOn && byId(after.spawnOn)) spawnLenses(byId(after.spawnOn), [types.find(t => t.id === saved.id) || saved], { quote: after.quote });
});

function toggleFiles(force) {
  const p = $('#files');
  p.hidden = force === undefined ? !p.hidden : !force;
  if (!p.hidden) refreshPageList();
}
$('#btn-files').onclick = () => toggleFiles();
$('#btn-nodes').onclick = openNodesDialog;

// ---------------------------------------------------------------- input: pan, zoom, drag
let gesture = null;
const interactive = el => el.closest('button, textarea, details, summary, .r-text, a, input, label, [contenteditable="true"]');
const selectableText = el => el.closest('.node .body, .node .text, .node .quote');

stage.addEventListener('pointerdown', e => {
  if (e.button !== 0 && e.button !== 1) return;
  closePicker();
  if (e.button === 0) toggleFiles(false);

  // Graph view: grab a dot, or pan.
  if (inGraph()) {
    const hit = e.button === 0 && hitTest(e.clientX, e.clientY);
    if (hit) {
      const r = rectOf(hit);
      gesture = { kind: 'gdrag', node: hit, sx: e.clientX, sy: e.clientY, ox: hit.x, oy: hit.y, moved: false, wasPinned: !!hit.pinned, h: r.h };
    } else gesture = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false };
    stage.setPointerCapture(e.pointerId); e.preventDefault();
    if (gesture.kind === 'pan') stage.classList.add('panning');
    return;
  }

  const nodeEl = e.target.closest('.node');
  if (nodeEl && !nodeEl.classList.contains('draft') && e.button === 0) {
    if (interactive(e.target) || selectableText(e.target) || nodeEl.classList.contains('editing')) return;
    const n = byId(nodeEl.dataset.id); if (!n) return;
    gesture = { kind: 'drag', node: n, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y, moved: false, el: nodeEl };
  } else if (!nodeEl || e.button === 1) {
    gesture = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false };
    stage.classList.add('panning');
  } else return;
  e.preventDefault();
  getSelection()?.removeAllRanges();
  stage.setPointerCapture(e.pointerId);
});

stage.addEventListener('pointermove', e => {
  if (!gesture) {
    if (inGraph()) {
      const hit = hitTest(e.clientX, e.clientY);
      const id = hit ? hit.id : null;
      if (id !== graph.hover) { graph.hover = id; stage.style.cursor = id ? 'pointer' : ''; requestDraw(); }
    }
    return;
  }
  const dx = e.clientX - gesture.sx, dy = e.clientY - gesture.sy;
  if (!gesture.moved && Math.hypot(dx, dy) < 4) return;
  if (gesture.kind === 'pan') { gesture.moved = true; view.x = gesture.vx + dx; view.y = gesture.vy + dy; applyView(); return; }
  const n = gesture.node;
  if (!gesture.moved) {
    checkpoint(); gesture.moved = true;
    n._held = true;
    if (gesture.el) gesture.el.classList.add('dragging');
  }
  n.x = gesture.ox + dx / view.z; n.y = gesture.oy + dy / view.z;
  if (gesture.kind === 'gdrag') graph.hover = n.id;
  renderNode(n); reheat(0.3); drawEdges(); requestDraw();
});

const endGesture = () => {
  if (!gesture) return;
  const g = gesture; gesture = null;
  stage.classList.remove('panning');
  if (g.kind === 'pan') {
    if (!g.moved) {
      select(null);
      if (draft && page.nodes.length && !draft.el.querySelector('textarea').value.trim()) closeDraft();
    }
    return;
  }
  const n = g.node; n._held = false;
  if (g.kind === 'drag') {
    if (g.moved) { g.el.classList.remove('dragging'); if (n.parent) n.pinned = true; renderNode(n); scheduleSave(); }
    else select(n.id);
  } else if (g.kind === 'gdrag') {
    if (g.moved) { n.pinned = g.wasPinned; reheat(0.3); scheduleSave(); }
    else zoomToNode(n);
  }
};
stage.addEventListener('pointerup', endGesture);
stage.addEventListener('pointercancel', endGesture);
stage.addEventListener('pointerleave', () => { if (graph.hover && !gesture) { graph.hover = null; requestDraw(); } });

stage.addEventListener('dblclick', e => {
  if (inGraph()) return;
  const nodeEl = e.target.closest('.node');
  if (!nodeEl) return;
  if (interactive(e.target) || selectableText(e.target)) return;
  const n = byId(nodeEl.dataset.id); if (!n) return;
  if (n.kind === 'user') editUserNode(n.id);
  else if (n.status !== 'streaming' && n.status !== 'error') openDraft({ parent: n.id });
});

stage.addEventListener('wheel', e => {
  if (e.target.closest('.r-text')) return;
  e.preventDefault();
  if (e.ctrlKey || e.metaKey || inGraph()) zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0022)));
  else {
    const k = e.deltaMode ? 30 : 1;
    view.x -= (e.shiftKey ? e.deltaY : e.deltaX) * k;
    view.y -= (e.shiftKey ? 0 : e.deltaY) * k;
    applyView();
  }
}, { passive: false });

function toggleGraph() {
  if (!page.nodes.length) return;
  if (inGraph()) {
    const n = (selectedId && byId(selectedId)) || (graph.hover && byId(graph.hover)) || rootNode();
    zoomToNode(n, 0.85);
  } else {
    const b = bounds(page.nodes.map(rectOf));
    fitRect(b, { maxZ: Math.min(0.3, GRAPH_Z - 0.04), minZ: 0.04 });
  }
}

function relayout() {
  for (const n of page.nodes) if (n.parent) n.pinned = false;
  renderAll(); reheat(1);
  toast('Unpinned everything, letting it settle');
}

const typing = () => document.activeElement && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName) || document.activeElement?.isContentEditable;
window.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey;
  if (!modalBack.hidden || !nodesBack.hidden) return;
  if (mod && (e.key === '=' || e.key === '+')) { e.preventDefault(); zoomAt(innerWidth / 2, innerHeight / 2, 1.2); }
  else if (mod && e.key === '-') { e.preventDefault(); zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.2); }
  else if (mod && e.key === '0') { e.preventDefault(); resetZoom(); }
  else if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); toggleFiles(); }
  else if (mod && e.key.toLowerCase() === 'z' && !typing()) { e.preventDefault(); undo(); }
  else if (e.key === 'Escape') {
    if (!picker.hidden) closePicker();
    else if (draft) closeDraft();
    else if (stopAll()) toast('Stopped');
    else { toggleFiles(false); select(null); }
  }
  else if (typing() || mod || e.altKey) return;
  else if (e.key === 'g' || e.key === 'G') toggleGraph();
  else if (e.key === 'f' || e.key === 'F') fitView();
  else if (e.key === 'l' || e.key === 'L') openNodesDialog();
  else if (e.key === 'PageDown' && page) { e.preventDefault(); switchSheet(page.cur + 1); }
  else if (e.key === 'PageUp' && page) { e.preventDefault(); switchSheet(page.cur - 1); }
  else if (e.key === 'n' || e.key === 'N' || e.key === 'Enter') {
    e.preventDefault();
    if (!page.nodes.length) return openDraft();
    const n = (selectedId && byId(selectedId)) || rootNode();
    if (n && n.status !== 'streaming') openDraft({ parent: n.id });
  }
  else if (e.key === '+' || e.key === '=') {
    const n = (selectedId && byId(selectedId)) || rootNode(); if (!n) return;
    const el = els.get(n.id)?.querySelector('.fbtn.grow');
    openPicker(el ? el.getBoundingClientRect() : { left: innerWidth / 2 - 140, top: innerHeight / 2, bottom: innerHeight / 2 }, n.id);
  }
});

function resetZoom() { const c = toWorld(innerWidth / 2, innerHeight / 2); animateView({ z: 1, x: innerWidth / 2 - c.x, y: innerHeight / 2 - c.y }); }
$('#btn-zoom-in').onclick = () => zoomAt(innerWidth / 2, innerHeight / 2, 1.2);
$('#btn-zoom-out').onclick = () => zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.2);
$('#zoom-level').onclick = resetZoom;
$('#btn-fit').onclick = fitView;
$('#btn-graph').onclick = toggleGraph;
$('#btn-relayout').onclick = relayout;

// ---------------------------------------------------------------- persistence, files & pages
// A file holds one or more pages ("sheets"). The open sheet's nodes live in page.nodes while it's
// shown; every sheet of a file shares its nodes selection and its context.
let saveTimer = null;
function scheduleSave(ms = 600) { clearTimeout(saveTimer); saveTimer = setTimeout(savePage, ms); }
function syncSheet() {
  if (!page || !page.sheets) return;
  const s = page.sheets[page.cur];
  if (s) { s.nodes = page.nodes; s.view = { ...view }; }
}
function serializePage() {
  syncSheet();
  const { nodes, view: _v, ...rest } = page;
  return JSON.stringify(rest, stripTransient);
}
// If a save fails (server down), the file is kept in this window's storage and saved once it's back.
const backupKey = id => `benchroom.backup.${id}`;
async function savePage() {
  if (!page) return;
  clearTimeout(saveTimer);
  const id = page.id, body = serializePage();
  try {
    const r = await fetch(`/api/pages/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    try { localStorage.removeItem(backupKey(id)); } catch {}
    if (conn.unsavedSince) { conn.unsavedSince = null; renderConnBanner(); }
  } catch {
    try { localStorage.setItem(backupKey(id), JSON.stringify({ savedAt: Date.now(), page: JSON.parse(body) })); } catch {}
    if (!conn.unsavedSince) conn.unsavedSince = Date.now();
    if (conn.server) checkStatus(); else renderConnBanner();
  }
  renderSheets();
}
window.addEventListener('beforeunload', () => {
  if (page) fetch(`/api/pages/${page.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: serializePage(), keepalive: true });
});
// Tell the server the window is going away (it waits a little in case this is just a reload).
window.addEventListener('pagehide', () => { try { navigator.sendBeacon('/api/bye'); } catch {} });

// Files from the first version (thought / against / beyond, top-left positions) → lens nodes.
function migrate(p) {
  if (p.v < 2 || !p.v) {
    for (const n of p.nodes || []) {
      n.x = (n.x || 0) + (n.w || 0) / 2;
      if (n.kind === 'thought') n.kind = 'user';
      else if (n.kind === 'against' || n.kind === 'beyond') {
        const t = types.find(x => x.id === n.kind) || { id: n.kind, name: n.kind === 'against' ? 'Against' : 'Beyond', color: n.kind === 'against' ? '#8fa8c8' : '#e2b26b', prompt: '' };
        n.lens = lensSnapshot(t); n.kind = 'ai'; n.mode = 'lens';
      }
    }
    p.v = 2;
  }
  // v3: pages inside a file
  if (!Array.isArray(p.sheets) || !p.sheets.length) p.sheets = [{ id: uid(), nodes: p.nodes || [], view: p.view || null }];
  for (const s of p.sheets) { s.id = s.id || uid(); s.nodes = Array.isArray(s.nodes) ? s.nodes : []; }
  p.cur = Math.min(Math.max(0, p.cur | 0), p.sheets.length - 1);
  delete p.nodes; delete p.view;
  p.v = 3;
  return p;
}

const fixInterrupted = nodes => {
  for (const n of nodes) {
    if (n.status !== 'streaming') continue;
    if (n.text) { n.status = 'stopped'; n.error = ''; } else setError(n, 'interrupted');
  }
};

async function openPage(id) {
  let p;
  try {
    const r = await fetch(`/api/pages/${id}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    p = await r.json();
  } catch {
    toast('Couldn’t open that file: Open Benchroom’s server isn’t reachable.');
    checkStatus();
    return;
  }
  // Changes that never reached the server (it was down) win if they're newer.
  let restored = false;
  try {
    const bk = JSON.parse(localStorage.getItem(backupKey(id)) || 'null');
    if (bk?.page && bk.savedAt > (p.updated || 0)) { p = bk.page; restored = true; }
  } catch {}
  p = migrate(p);
  if (page) { stopAll(); await savePage(); }
  if (draft) { draft.el.remove(); draft = null; }
  closePicker(); hideSelTool();
  p.sheets.forEach(s => fixInterrupted(s.nodes));
  if (!Array.isArray(p.active)) p.active = autoTypes().map(t => t.id);
  page = p;
  if (restored) { toast('Restored changes that hadn’t been saved yet'); scheduleSave(200); }
  try { localStorage.setItem('benchroom.lastPage', id); } catch {}
  setTitle(p.title || 'Untitled', !!p.titleLocked, false);
  refreshPageList();
  showSheet(p.cur);
}

// Show one sheet of the open file.
function showSheet(i) {
  if (draft) { draft.el.remove(); draft = null; }
  closePicker(); hideSelTool();
  undoStack.length = 0; selectedId = null; graph.hover = null;
  page.cur = i;
  const s = page.sheets[i];
  page.nodes = s.nodes;
  view = s.nodes.length && s.view ? { ...s.view } : { x: innerWidth / 2, y: innerHeight / 2 - 20, z: 1 };
  applyView();
  renderAll();
  if (!page.nodes.length) showHome();
  else reheat(0.15);
}

function switchSheet(i) {
  if (!page || i < 0 || i >= page.sheets.length || i === page.cur) return;
  syncSheet();
  showSheet(i);
  scheduleSave(300);
}

function addSheet() {
  if (!page) return;
  syncSheet();
  page.sheets.push({ id: uid(), nodes: [], view: null });
  showSheet(page.sheets.length - 1);
  scheduleSave(200);
}

function deleteSheet(i) {
  if (!page || page.sheets.length < 2) return;
  syncSheet();
  const gone = page.sheets[i];
  for (const n of gone.nodes) streams.get(n.id)?.abort();
  page.sheets.splice(i, 1);
  const next = Math.min(i <= page.cur ? Math.max(0, page.cur - (i < page.cur ? 1 : 0)) : page.cur, page.sheets.length - 1);
  page.cur = -1;
  showSheet(next);
  scheduleSave(200);
  toast('Page deleted');
}

// What the other pages of this file are about: sent along so every page shares the file's context.
function sheetContext() {
  if (!page || !page.sheets || page.sheets.length < 2) return [];
  const out = [];
  page.sheets.forEach((s, i) => {
    if (i === page.cur || !s.nodes.length) return;
    const root = s.nodes.find(n => !n.parent);
    const items = [];
    if (root) items.push({ who: 'user', text: clipText(root.text, 400) });
    for (const n of s.nodes) {
      if (n === root || !n.text || items.length >= 7) continue;
      items.push({ who: n.kind === 'user' ? 'user' : lensOf(n).name, text: clipText(n.text, 260) });
    }
    if (items.length) out.push({ page: i + 1, items });
  });
  return out;
}

// The page strip: thumbnails, "Page 2/3", and + for a new page.
function sheetThumb(s, i) {
  const nodes = s.nodes || [];
  let inner = '';
  if (nodes.length) {
    const rs = nodes.map(n => ({ x: n.x - n.w / 2, y: n.y, w: n.w, h: n.kind === 'ai' ? 220 : 80, root: !n.parent, c: n.kind === 'ai' ? lensOf(n).color : null }));
    const b = bounds(rs), W = 96, H = 128, pad = 10;
    const k = Math.min((W - pad * 2) / b.w, (H - pad * 2) / b.h);
    const ox = (W - b.w * k) / 2 - b.x * k, oy = (H - b.h * k) / 2 - b.y * k;
    const byIdS = new Map(nodes.map(n => [n.id, n]));
    const lines = nodes.filter(n => n.parent && byIdS.get(n.parent)).map(n => {
      const p = byIdS.get(n.parent);
      return `<line x1="${(p.x * k + ox).toFixed(1)}" y1="${((p.y + 40) * k + oy).toFixed(1)}" x2="${(n.x * k + ox).toFixed(1)}" y2="${((n.y + 40) * k + oy).toFixed(1)}"/>`;
    }).join('');
    const boxes = rs.map(r => `<rect x="${(r.x * k + ox).toFixed(1)}" y="${(r.y * k + oy).toFixed(1)}" width="${Math.max(2, r.w * k).toFixed(1)}" height="${Math.max(2, r.h * k).toFixed(1)}" rx="1.5" class="${r.root ? 'root' : ''}"${r.c ? ` style="--c:${r.c}"` : ''}/>`).join('');
    inner = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${lines}${boxes}</svg>`;
  }
  const root = nodes.find(n => !n.parent);
  const label = root ? clipText(root.text, 60) : 'Empty page';
  return `<div class="thumb${i === page.cur ? ' on' : ''}" data-sheet="${i}" role="button" tabindex="0" title="Page ${i + 1}: ${esc(label)}">${inner}
    ${page.sheets.length > 1 ? `<button class="thumb-x" data-del="${i}" aria-label="Delete page ${i + 1}" title="Delete page">${X_SVG}</button>` : ''}</div>`;
}
function renderSheets() {
  if (!page || !page.sheets) return;
  syncSheet();
  const n = page.sheets.length;
  $('#sheet-thumbs').innerHTML = page.sheets.map(sheetThumb).join('');
  $('#sheet-count').textContent = `${page.cur + 1}/${n}`;
  $('#sheets').classList.toggle('lonely', n === 1 && !page.nodes.length);
  $('#sheet-prev').disabled = page.cur === 0;
  $('#sheet-next').disabled = page.cur >= n - 1;
}
$('#sheet-thumbs').addEventListener('click', e => {
  const del = e.target.closest('[data-del]');
  if (del) {
    e.stopPropagation();
    if (!del.classList.contains('arming')) {
      del.classList.add('arming'); del.title = 'Click again to delete this page';
      setTimeout(() => { del.classList.remove('arming'); del.title = 'Delete page'; }, 2500);
      return;
    }
    return deleteSheet(+del.dataset.del);
  }
  const t = e.target.closest('[data-sheet]');
  if (t) switchSheet(+t.dataset.sheet);
});
$('#sheet-thumbs').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.sheet) switchSheet(+e.target.dataset.sheet); });
$('#sheet-prev').onclick = () => switchSheet(page.cur - 1);
$('#sheet-next').onclick = () => switchSheet(page.cur + 1);
$('#sheet-add').onclick = addSheet;
$('#sheets').addEventListener('pointerdown', e => e.stopPropagation());

async function newPage() {
  try {
    const r = await fetch('/api/pages', { method: 'POST' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    await openPage((await r.json()).id);
  } catch {
    toast('Can’t make a new file while Open Benchroom’s server is offline.');
    checkStatus();
  }
}

function setTitle(title, locked = page.titleLocked, save = true) {
  page.title = title || 'Untitled';
  page.titleLocked = !!locked;
  $('#page-title').textContent = page.title;
  document.title = page.title === 'Untitled' ? 'Open Benchroom' : `${page.title} — Open Benchroom`;
  if (save) { scheduleSave(200); setTimeout(refreshPageList, 400); }
}

const pageTitleEl = $('#page-title');
pageTitleEl.addEventListener('click', () => {
  if (pageTitleEl.contentEditable === 'true') return;
  pageTitleEl.contentEditable = 'true'; pageTitleEl.focus();
  getSelection().selectAllChildren(pageTitleEl);
});
pageTitleEl.addEventListener('keydown', e => {
  e.stopPropagation();
  if (e.key === 'Enter') { e.preventDefault(); pageTitleEl.blur(); }
  if (e.key === 'Escape') { pageTitleEl.textContent = page.title; pageTitleEl.blur(); }
});
pageTitleEl.addEventListener('blur', () => {
  if (pageTitleEl.contentEditable !== 'true') return;
  pageTitleEl.contentEditable = 'false';
  const t = pageTitleEl.textContent.trim();
  if (t && t !== page.title) setTitle(t, true); else pageTitleEl.textContent = page.title;
});
$('#btn-new-file').onclick = () => { newPage(); toggleFiles(false); };

const fmtDate = ts => {
  const d = new Date(ts), now = new Date();
  return d.toDateString() === now.toDateString()
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
};

async function refreshPageList() {
  let list;
  try { const r = await fetch('/api/pages'); if (!r.ok) throw 0; list = await r.json(); }
  catch { return []; }
  const ul = $('#file-list'); ul.innerHTML = '';
  for (const p of list) {
    const li = document.createElement('li');
    if (page && p.id === page.id) li.className = 'active';
    const open = document.createElement('button'); open.className = 'p-open';
    const pagesNote = p.sheets > 1 ? ` · ${p.sheets} pages` : '';
    open.innerHTML = `<span class="p-title"></span><span class="p-date">${fmtDate(p.updated)}${pagesNote}</span>`;
    open.querySelector('.p-title').textContent = p.title;
    open.onclick = () => { openPage(p.id); toggleFiles(false); };
    const del = document.createElement('button'); del.className = 'p-del'; del.title = 'Delete file'; del.setAttribute('aria-label', 'Delete file'); del.innerHTML = ICON.x;
    let armed = null;
    del.onclick = async () => {
      if (!armed) {
        del.textContent = 'Delete?'; li.classList.add('arming');
        armed = setTimeout(() => { armed = null; del.innerHTML = ICON.x; li.classList.remove('arming'); }, 3000);
        return;
      }
      clearTimeout(armed);
      await fetch(`/api/pages/${p.id}`, { method: 'DELETE' });
      if (page && p.id === page.id) { page = null; const rest = list.filter(x => x.id !== p.id); rest.length ? openPage(rest[0].id) : newPage(); }
      else refreshPageList();
    };
    li.append(open, del); ul.appendChild(li);
  }
  return list;
}

// ---------------------------------------------------------------- model status
const pill = $('#model-pill');
let statusTimer = null, statusBusy = null, starting = false;

// Polls quickly while something is down, slowly while all is well, and recovers on its own.
function checkStatus() {
  if (statusBusy) return statusBusy;
  statusBusy = (async () => {
    let s = null;
    try { const r = await fetch('/api/status', { cache: 'no-store' }); if (r.ok) s = await r.json(); } catch {}
    const wasServer = conn.server, wasModel = conn.model;
    conn.server = !!s; conn.model = !!s?.ok;
    if (s?.launcher) { conn.launcher = s.launcher; try { localStorage.setItem('benchroom.launcher', s.launcher); } catch {} }

    if (!starting) {
      pill.classList.toggle('ok', conn.model); pill.classList.toggle('bad', !conn.model);
      $('#model-name').textContent = !conn.server ? 'Server offline' : conn.model ? prettyModel(s.name || s.model) : 'Model offline · Start';
      pill.title = !conn.server ? 'Open Benchroom’s server isn’t running'
        : conn.model ? `${s.model} · running locally in LM Studio` : `Click to start LM Studio and load the model. (${s.error || 'not reachable'})`;
    }
    paintHomeModel(s);
    renderConnBanner();

    if (!wasServer && conn.server) {
      toast('Reconnected to Open Benchroom’s server');
      savePage(); loadTypes(); refreshPageList();
      retryWhere(conn.model ? ['server', 'offline', 'loading'] : ['server']);
    } else if (conn.server && conn.model && !wasModel) {
      retryWhere(['offline', 'loading']);
    }
    clearTimeout(statusTimer);
    statusTimer = setTimeout(checkStatus, conn.server && conn.model ? 15000 : 3000);
    return conn.model;
  })().finally(() => { statusBusy = null; });
  return statusBusy;
}
function paintHomeModel(s) {
  const b = $('#home-model'); if (!b) return;
  b.classList.toggle('ok', conn.model); b.classList.toggle('bad', !conn.model);
  b.querySelector('.mname').textContent = !conn.server ? 'Server offline' : conn.model ? shortModel(s.name || s.model) : 'Model offline · Start';
  b.title = pill.title;
}
// "qwen3.5-9b-uncensored-…" → "Qwen 9B"
function shortModel(name) {
  const words = prettyModel(name).split(' ').filter(Boolean);
  if (!words.length) return 'Model';
  const fam = words[0].split('/').pop().replace(/[\d.]+$/, '') || words[0];
  const size = words.find(w => /^\d+(\.\d+)?b$/i.test(w));
  return fam[0].toUpperCase() + fam.slice(1) + (size ? ' ' + size.toUpperCase() : '');
}
const prettyModel = name => String(name).replace(/[-_]/g, ' ').replace(/\b(gguf|q\d_k_m|uncensored|hauhaucs|aggressive)\b/gi, '').replace(/\s+/g, ' ').trim();

async function startModel() {
  if (starting) return;
  if (!conn.server) return copyStartCommand();
  starting = true;
  pill.classList.remove('ok', 'bad'); pill.classList.add('busy');
  $('#model-name').textContent = 'Starting the model…';
  toast('Starting LM Studio and loading the model. This can take a minute.');
  try {
    const r = await (await fetch('/api/lm/start', { method: 'POST' })).json();
    toast(r.ok ? 'Model ready' : `Couldn’t start the model: ${r.error || 'unknown error'}`);
  } catch { toast('Couldn’t reach Open Benchroom’s server to start the model.'); }
  finally { starting = false; pill.classList.remove('busy'); checkStatus(); }
}
pill.onclick = () => {
  if (!conn.server) return copyStartCommand();
  if (conn.model) return toast(pill.title);
  startModel();
};

let toastTimer;
function toast(msg, action) {
  const t = $('#toast');
  t.innerHTML = '';
  const span = document.createElement('span'); span.textContent = msg; t.appendChild(span);
  if (action) {
    const b = document.createElement('button'); b.textContent = action.label;
    b.onclick = () => { t.hidden = true; action.fn(); };
    t.appendChild(b);
  }
  t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, action ? 6000 : 2600);
}

// ---------------------------------------------------------------- boot
try { $('#think-toggle').checked = localStorage.getItem('benchroom.think') === '1'; } catch {}
$('#think-toggle').onchange = e => { try { localStorage.setItem('benchroom.think', e.target.checked ? '1' : '0'); } catch {} };

(async function boot() {
  sizeGraph();
  checkStatus();
  setInterval(() => fetch('/api/heartbeat').catch(() => {}), 10000);
  fetch('/api/heartbeat').catch(() => {});
  await loadTypes();
  const list = await refreshPageList();
  let last = null; try { last = localStorage.getItem('benchroom.lastPage'); } catch {}
  if (last && list.some(p => p.id === last)) await openPage(last);
  else if (list.length) await openPage(list[0].id);
  else await newPage();
})();

window.addEventListener('resize', () => { drawEdges(); requestDraw(); });
