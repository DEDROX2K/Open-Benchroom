// Plain text written straight on the canvas, like Figma's text tool (ported from AirPaste's TextBoxTile).
//   - no card: just the words; a blue outline on hover, selection and typing
//   - the box grows with what you type (auto width); the side handles fix a width, the corner handles scale the text
//   - click selects, clicking again (or double-click, Enter, or just typing a letter) edits; Esc leaves; empty text goes away
//   - a dark floating toolbar above the selected text: colour, size, alignment, bold, italic
//   - new text starts with the style you used last
// The text is plain (no Markdown). A node of type 'text' keeps { text, style, autoWidth, w } on the canvas.
import { h, icon } from '../ui.js';

export const TEXT_COLORS = [
  { id: '#1E1E1E', name: 'Black' }, { id: '#8A8A8A', name: 'Gray' }, { id: '#F24822', name: 'Red' }, { id: '#FFA629', name: 'Orange' },
  { id: '#14AE5C', name: 'Green' }, { id: '#1E6FFF', name: 'Blue' }, { id: '#9747FF', name: 'Violet' }, { id: '#FF4D94', name: 'Pink' },
];
export const TEXT_SIZES = [{ id: 16, label: 'Small' }, { id: 24, label: 'Medium' }, { id: 40, label: 'Large' }, { id: 64, label: 'Huge' }];
const DEFAULT = { size: 24, weight: 400, italic: false, align: 'left', color: '#1E1E1E' };
const MIN_SIZE = 8, MAX_SIZE = 600, MIN_W = 24, KEY = 'benchroom.text.lastStyle';
const ALIGNS = ['left', 'center', 'right'];
const HANDLES = [['nw', -1, -1], ['ne', 1, -1], ['sw', -1, 1], ['se', 1, 1], ['w', -1, 0], ['e', 1, 0]];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function normStyle(s) {
  s = s && typeof s === 'object' ? s : {};
  return {
    size: Math.round(clamp(Number(s.size) || DEFAULT.size, MIN_SIZE, MAX_SIZE) * 100) / 100,
    weight: Math.round(clamp(Number(s.weight) || DEFAULT.weight, 100, 900) / 100) * 100,
    italic: s.italic === true,
    align: ALIGNS.includes(s.align) ? s.align : DEFAULT.align,
    color: typeof s.color === 'string' && /^#[0-9a-f]{3,6}$/i.test(s.color.trim()) ? s.color.trim() : DEFAULT.color,
  };
}
export const textStyle = n => normStyle(n.style);
export function lastStyle() { try { return normStyle(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { return normStyle(null); } }
function remember(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* not remembered */ } }

function paint(textEl, el, n) {
  const s = textStyle(n), ink = s.color === DEFAULT.color ? '' : s.color; // black is the page's ink, so it turns with dark mode
  el.style.setProperty('--qt-size', s.size + 'px');
  Object.assign(textEl.style, { fontWeight: s.weight, fontStyle: s.italic ? 'italic' : 'normal', textAlign: s.align, color: ink, caretColor: ink });
  el.classList.toggle('fixed', n.autoWidth === false);
}

/** Draw a text node (not while it is being typed in: see refresh). */
export function renderText(cv, n, el) {
  const text = h('div.qt-text', { role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Text', spellcheck: 'false' });
  text.textContent = n.text || '';
  paint(text, el, n);
  const kids = [text];
  if (cv.sel === n.id && !cv.readOnly) {
    kids.push(...HANDLES.map(([k, dx, dy]) => {
      const hd = h(`span.qt-h.qt-h-${k}`, { 'aria-hidden': 'true' });
      hd.addEventListener('pointerdown', e => startResize(cv, n, el, [dx, dy], e));
      if (!dy) hd.addEventListener('dblclick', e => { e.stopPropagation(); n.autoWidth = true; cv.place(el, n); cv.renderNode(n); cv.measureSoon(); cv.ops([{ op: 'patchNode', id: n.id, patch: { autoWidth: true }, noHistory: true }]); });
      return hd;
    }), toolbar(cv, n));
  }
  el.replaceChildren(...kids);
}

/** A style change while the text is being typed in: repaint without rebuilding (the caret stays). */
export function refresh(cv, n, el) { const t = el.querySelector('.qt-text'); if (t) paint(t, el, n); }

function setStyle(cv, n, patch) {
  const s = normStyle({ ...textStyle(n), ...patch });
  n.style = s; remember(s);
  cv.renderNode(n); cv.measureSoon();
  cv.ops([{ op: 'patchNode', id: n.id, patch: { style: s }, noHistory: true }]);
}

// ---------- the floating toolbar ----------
function toolbar(cv, n) {
  const s = textStyle(n);
  let open = null, pop = null;
  const bar = h('div.qt-bar', { role: 'toolbar', 'aria-label': 'Text options' });
  const close = () => { open = null; pop?.remove(); pop = null; bar.querySelectorAll('[aria-expanded]').forEach(b => b.setAttribute('aria-expanded', 'false')); };
  const btn = (cls, label, content, onClick, extra = {}) => h(`button.qt-b${cls}`, { type: 'button', 'aria-label': label, title: label, on: { click: onClick }, ...extra }, content);
  const toggle = (name, build) => e => {
    e.stopPropagation();
    if (open === name) { close(); return; }
    close(); open = name; pop = build(); bar.append(pop);
    e.currentTarget.setAttribute('aria-expanded', 'true');
  };
  const cur = TEXT_COLORS.find(c => c.id.toLowerCase() === s.color.toLowerCase()) || TEXT_COLORS[0];
  const alignGlyph = { left: '<path d="M3 3h16M3 9h10M3 15h13"/>', center: '<path d="M3 3h16M6 9h10M4.5 15h13"/>', right: '<path d="M3 3h16M9 9h10M6 15h13"/>' }[s.align];
  const colors = () => h('div.qt-pop.qt-colors', { role: 'radiogroup', 'aria-label': 'Colour' }, TEXT_COLORS.map(c =>
    h('button.qt-sw', { type: 'button', role: 'radio', 'aria-checked': String(c.id === cur.id), 'aria-label': c.name, title: c.name, on: { click: () => setStyle(cv, n, { color: c.id }) } }, h('i', { style: { background: c.id } }))));
  const sizes = () => h('div.qt-pop.qt-sizes', { role: 'menu', 'aria-label': 'Text size' }, TEXT_SIZES.map(z =>
    h('button.qt-mi', { type: 'button', role: 'menuitemradio', 'aria-checked': String(z.id === s.size), on: { click: () => setStyle(cv, n, { size: z.id }) } }, h('span.qt-ck', { html: icon('check', 12) }), z.label, h('em', String(z.id)))));
  // Three round groups, as designed: the colour, then size and alignment, then bold and italic.
  bar.append(
    btn('.qt-color', `Colour: ${cur.name}`, h('i', { style: { background: cur.id } }), toggle('color', colors), { 'aria-haspopup': 'true', 'aria-expanded': 'false' }),
    h('div.qt-grp',
      btn('.qt-aa', 'Text size', 'Aa', toggle('size', sizes), { 'aria-haspopup': 'true', 'aria-expanded': 'false' }),
      btn('.qt-al', `Alignment: ${s.align}`, h('span', { html: icon(`align-${s.align}`, 20) }), () => setStyle(cv, n, { align: ALIGNS[(ALIGNS.indexOf(s.align) + 1) % 3] }))),
    h('div.qt-grp',
      btn('.qt-bold', 'Bold (Ctrl+B)', 'B', () => setStyle(cv, n, { weight: s.weight >= 600 ? 400 : 700 }), { 'aria-pressed': String(s.weight >= 600) }),
      btn('.qt-italic', 'Italic (Ctrl+I)', 'I', () => setStyle(cv, n, { italic: !s.italic }), { 'aria-pressed': String(s.italic) })));
  // presses on the toolbar never take focus from the text and never start a drag
  const wrap = h('div.qt-barwrap', bar);
  wrap.addEventListener('mousedown', e => e.preventDefault());
  wrap.addEventListener('pointerdown', e => e.stopPropagation());
  wrap.addEventListener('dblclick', e => e.stopPropagation());
  requestAnimationFrame(() => { // above the text unless that would leave the canvas
    const st = cv.stage.getBoundingClientRect();
    if (wrap.isConnected && wrap.getBoundingClientRect().top < st.top + 8) wrap.classList.add('below');
  });
  return wrap;
}

// ---------- resize: sides fix a width, corners scale the text ----------
function startResize(cv, n, el, [dirX, dirY], ev) {
  if (ev.button !== 0) return;
  ev.preventDefault(); ev.stopPropagation();
  const z = Math.max(0.05, cv.view.z), W = Math.max(1, el.offsetWidth), H = Math.max(1, el.offsetHeight);
  const s0 = textStyle(n), start = { cx: ev.clientX, cy: ev.clientY, x: n.x, y: n.y, size: s0.size, fixed: n.autoWidth === false ? n.w : null };
  el.classList.add('resizing');
  ev.target.setPointerCapture?.(ev.pointerId);
  let moved = false;
  const move = m => {
    if (m.pointerId !== ev.pointerId) return;
    const dx = (m.clientX - start.cx) / z, dy = (m.clientY - start.cy) / z;
    if (!moved && !dx && !dy) return;
    moved = true;
    if (!dirY) {
      const w = Math.round(Math.max(MIN_W, W + dirX * dx));
      n.autoWidth = false; n.w = w; n.x = dirX < 0 ? Math.round(start.x + (W - w)) : start.x;
    } else {
      const f = clamp(1 + (dirX * dx * W + dirY * dy * H) / (W * W + H * H), MIN_SIZE / start.size, MAX_SIZE / start.size);
      n.style = normStyle({ ...s0, size: start.size * f });
      if (start.fixed) n.w = Math.round(start.fixed * f);
      n.x = dirX < 0 ? Math.round(start.x + W * (1 - f)) : start.x;
      n.y = dirY < 0 ? Math.round(start.y + H * (1 - f)) : start.y;
    }
    cv.place(el, n); refresh(cv, n, el);
  };
  const up = u => {
    if (u.pointerId !== ev.pointerId) return;
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
    el.classList.remove('resizing');
    if (moved) {
      remember(textStyle(n));
      cv.ops([{ op: 'patchNode', id: n.id, patch: { x: n.x, y: n.y, w: n.w, autoWidth: n.autoWidth, style: n.style }, noHistory: true }]);
    }
    cv.renderNode(n); cv.measureSoon();
  };
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
}

// ---------- typing ----------
function placeCaret(t, selectAll) {
  const r = document.createRange(); r.selectNodeContents(t);
  if (!selectAll) r.collapse(false);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
}

/** Start typing in a text node. { replace: 'x' } starts with that text (type-to-edit); { selectAll } selects what is there. */
export function editText(cv, n, { replace = null, selectAll = false } = {}) {
  const el = cv.els.get(n.id);
  if (!el || el.classList.contains('editing') || cv.readOnly) return;
  const t = el.querySelector('.qt-text'); if (!t) return;
  el.classList.add('editing');
  t.contentEditable = 'plaintext-only';
  if (t.contentEditable !== 'plaintext-only') t.contentEditable = 'true'; // browsers without plaintext-only
  if (replace != null) t.textContent = replace;
  requestAnimationFrame(() => { t.focus({ preventScroll: true }); placeCaret(t, selectAll && replace == null); });
  let closed = false;
  const finish = () => {
    if (closed) return; closed = true;
    const text = (t.innerText || '').replace(/\r\n/g, '\n').replace(/\n$/, '');
    t.contentEditable = 'false'; getSelection()?.removeAllRanges();
    el.classList.remove('editing');
    cv.lastEditEnd = Date.now();
    if (!text.trim()) { cv.remove([n.id], true); return; } // nothing is ever left behind
    if (text !== n.text) cv.patch(n, { text }); else { cv.renderNode(n); cv.measureSoon(); }
  };
  t.addEventListener('keydown', e => {
    e.stopPropagation();
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (e.key === 'Escape') { e.preventDefault(); t.blur(); }
    else if (mod && k === 'b') { e.preventDefault(); setStyle(cv, n, { weight: textStyle(n).weight >= 600 ? 400 : 700 }); }
    else if (mod && k === 'i') { e.preventDefault(); setStyle(cv, n, { italic: !textStyle(n).italic }); }
  });
  t.addEventListener('input', () => cv.measureSoon());
  t.addEventListener('blur', finish);
}
