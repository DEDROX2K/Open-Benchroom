// Two small effects for text you read (answers, chat replies, the Home briefing):
//  1. The pointer snaps to characters: an outlined box sits on the letter under it, like a terminal cursor, and jumps
//     from letter to letter instead of floating between them.
//  2. A selection is drawn in the accent colour: a soft fill with a thin outline that follows the shape of the text, with
//     small crop ticks at its two ends. The native highlight is hidden for these texts (see blue.css).
// Selecting text also announces it ("textselect"), so the canvas can offer "Reply to this".
import { h } from './ui.js';

const SEL = '.nb, .cp-body, .brief-text, .dlg-msg';
const hostOf = n => (n?.nodeType === 1 ? n : n?.parentElement)?.closest?.(SEL) || null;
const inField = n => !!(n?.nodeType === 1 ? n : n?.parentElement)?.closest?.('textarea, input, [contenteditable="true"], .editing');
export const selectionEvents = new EventTarget();

export function installTextCursor() {
  const box = h('div.char-cursor'); box.hidden = true; document.body.append(box);
  let raf = 0, last = null;
  const hide = () => { box.hidden = true; };
  const charAt = (x, y) => {
    let node = null, off = 0;
    if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); if (p) { node = p.offsetNode; off = p.offset; } }
    else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); if (r) { node = r.startContainer; off = r.startOffset; } }
    if (!node || node.nodeType !== 3) return null;
    const text = node.nodeValue, r = document.createRange();
    for (const o of [off, off - 1]) { // the letter on either side of the caret: pick the one the pointer is actually over
      if (o < 0 || o >= text.length) continue;
      r.setStart(node, o); r.setEnd(node, o + 1);
      for (const b of r.getClientRects()) if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) return b;
    }
    return null;
  };
  addEventListener('mousemove', e => {
    if (e.buttons) return hide();
    last = e;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const t = last.target;
      if (!hostOf(t) || inField(t)) return hide();
      const b = charAt(last.clientX, last.clientY);
      if (!b || b.width < 1) return hide();
      box.hidden = false;
      box.style.cssText = `left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px`;
    });
  }, { passive: true });
  for (const ev of ['mousedown', 'wheel', 'blur']) addEventListener(ev, hide, { passive: true });
  document.addEventListener('mouseleave', hide);
}

export function installSelectionPaint() {
  const layer = h('div.sel-layer'); document.body.append(layer);
  let looping = false;
  const merge = rects => { // one box per line of text
    const arr = [...rects].filter(r => r.width > 0.5 && r.height > 0.5).sort((a, b) => a.top - b.top || a.left - b.left), out = [];
    for (const r of arr) {
      const l = out[out.length - 1];
      if (l && Math.abs(r.top - l.top) < 4 && Math.abs(r.bottom - l.bottom) < 4) { l.left = Math.min(l.left, r.left); l.right = Math.max(l.right, r.right); }
      else out.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    }
    return out;
  };
  const box = (cls, x, y, w, hgt) => `<i class="${cls}" style="left:${x}px;top:${y}px;width:${w}px;height:${hgt}px"></i>`;
  const current = () => {
    const s = getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return null;
    const range = s.getRangeAt(0), host = hostOf(range.commonAncestorContainer);
    if (!host || inField(range.commonAncestorContainer) || !host.getClientRects().length) return null;
    const lines = merge(range.getClientRects());
    return lines.length ? { range, host, lines, text: s.toString() } : null;
  };
  function paint() {
    const c = current();
    if (!c) { layer.replaceChildren(); looping = false; return; }
    const { lines } = c, out = [];
    lines.forEach((r, i) => {
      const w = r.right - r.left, hgt = r.bottom - r.top, prev = lines[i - 1], next = lines[i + 1];
      out.push(box('sf', r.left, r.top, w, hgt), box('se', r.left, r.top, 1, hgt), box('se', r.right - 1, r.top, 1, hgt));
      // top and bottom edges only where the neighbouring line doesn't already cover them: the outline follows the text's shape
      const edge = (y, other) => {
        if (!other) return [box('se', r.left, y, w, 1)];
        const segs = [];
        if (r.left < other.left) segs.push(box('se', r.left, y, Math.min(other.left, r.right) - r.left, 1));
        if (r.right > other.right) { const x = Math.max(other.right, r.left); segs.push(box('se', x, y, r.right - x, 1)); }
        return segs;
      };
      out.push(...edge(r.top, prev), ...edge(r.bottom - 1, next));
    });
    const a = lines[0], z = lines[lines.length - 1]; // crop ticks outside the first and last corners
    out.push(box('se', a.left - 8, a.top, 8, 1), box('se', a.left, a.top - 8, 1, 8), box('se', z.right, z.bottom - 1, 8, 1), box('se', z.right - 1, z.bottom, 1, 8));
    layer.innerHTML = out.join('');
    if (!looping) { looping = true; requestAnimationFrame(function tick() { if (!looping) return; paint(); if (looping) requestAnimationFrame(tick); }); } // follows the canvas while it is panned or zoomed
  }
  let queued = 0;
  document.addEventListener('selectionchange', () => { if (queued) return; queued = requestAnimationFrame(() => { queued = 0; paint(); if (!current()) selectionEvents.dispatchEvent(new CustomEvent('textdeselect')); }); });
  const announce = () => setTimeout(() => {
    const c = current();
    if (c) selectionEvents.dispatchEvent(new CustomEvent('textselect', { detail: { text: c.text.trim(), rect: c.lines[0], host: c.host } }));
  }, 0);
  addEventListener('pointerup', announce); addEventListener('keyup', e => { if (e.shiftKey || e.key === 'Shift') announce(); });
}
