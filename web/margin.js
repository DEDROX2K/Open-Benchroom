// The model beside the writing. Select words and a small menu offers Question, Explain or Reply; the answer is a note in
// the margin, joined to those words by a thin line. Nothing is sent until you pick one. The page owns the editor, this
// owns the menu and the notes. Notes are saved with the page (see margin-model.js).
import { improveMenu, IMPROVE } from './page-ai.js';
import { h, icon, markdown, toast, autosize } from './ui.js';
import { clip } from './icon-life.js';
import { AiThread } from './aichat.js';
import { play } from './sound.js';
import { diagramSvg } from './diagram.js';
import { pencil, curve, seedOf } from './pencil.js';
import { typer } from './typer.js';
import { buildPrompt, parseReply, flatten, findQuote, quoteOf } from './margin-model.js';

const HIGHLIGHT = 'page-note';
const ACTIONS = [['question', 'Question', 'ask'], ['explain', 'Explain', 'lens'], ['reply', 'Reply', 'reply']];
const NOTE_MAX = 300, NOTE_MIN_ROOM = 220; // below this much room beside the text, a note folds into a dot
// The body of the selection menu, as designed: a rounded box with a small point under it.
const SHAPE = '<svg class="ai-shape" width="150" height="132" viewBox="0 0 150 132" fill="none" aria-hidden="true"><path d="M22.5996 26.5996C22.5996 22.1813 26.1813 18.5996 30.5996 18.5996H119.41C123.828 18.5996 127.41 22.1813 127.41 26.5996L127.41 91.3953C127.41 95.8136 123.829 99.3953 119.41 99.3953H82.0742C79.6811 99.3953 77.5802 100.987 76.933 103.291C76.3857 105.239 73.6243 105.239 73.077 103.291C72.4298 100.987 70.3289 99.3953 67.9358 99.3953H30.5997C26.1814 99.3953 22.5997 95.8136 22.5997 91.3953L22.5996 26.5996Z" fill="#C7C7C7"/></svg>';
const newId = () => Math.random().toString(36).slice(2, 10);

export class Margin {
  /** opts: { host, stage, column, view(), getDoc(), data, onChange(), placeDiagram(img, pos), chatOpen(), inspector, thinking() } */
  constructor(opts) {
    Object.assign(this, opts);
    this.gone = false; this.frame = 0; this.selT = 0; this.down = false; this.openId = null;
    this.temp = new Map(); // notes still being written or answered, by id
    this.els = new Map();
    this.lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.lines.setAttribute('class', 'mg-lines');
    this.menu = h('div.ai-menu', { hidden: true, role: 'menu', 'aria-label': 'Ask the model about the selection' },
      h('div.ai-shape-wrap', { html: SHAPE }),
      h('div.ai-rows', ACTIONS.map(([kind, label, ic]) => h('button', { type: 'button', role: 'menuitem', on: { pointerdown: e => e.preventDefault(), click: () => this.act(kind) } },
        h('span', { html: icon(ic, 14) }), label))));
    // Improve: rewrite the selected words, with the other ways of changing them behind the arrow
    const improve = run => () => { const sel = this.selection(); this.menu.hidden = true; if (sel) run({ from: sel.from, to: sel.to }); };
    const arrow = h('button.ai-more', { type: 'button', title: 'More ways to change it', 'aria-label': 'More ways to change it', 'aria-haspopup': 'menu', html: icon('chevron-down', 14) });
    arrow.addEventListener('click', () => { const sel = this.selection(); if (!sel) return; const range = { from: sel.from, to: sel.to }, box = arrow.getBoundingClientRect(); improveMenu({ getBoundingClientRect: () => box }, task => this.onImprove(task, range)); this.menu.hidden = true; });
    this.menu.append(h('div.ai-improve', { on: { pointerdown: e => e.preventDefault() } },
      h('button', { type: 'button', on: { click: improve(range => this.onImprove(IMPROVE, range)) } }, h('span', { html: icon('sparkles', 14) }), 'Improve'), arrow));
    this.layer = h('div.mg-layer', { 'aria-label': 'Notes from the model' }, this.lines, this.menu);
    this.stage.append(this.layer);
    this.ro = new ResizeObserver(() => this.layout()); this.ro.observe(this.stage); this.ro.observe(this.column);

    this.onDown = e => { if (!this.menu.contains(e.target)) { this.down = true; this.menu.hidden = true; } };
    this.onUp = () => { this.down = false; this.soonMenu(); };
    this.onSel = () => this.soonMenu();
    this.onKey = e => { if (e.key === 'Escape' && !this.menu.hidden) { this.menu.hidden = true; e.stopPropagation(); } };
    document.addEventListener('pointerdown', this.onDown, true);
    document.addEventListener('pointerup', this.onUp, true);
    document.addEventListener('selectionchange', this.onSel);
    addEventListener('keydown', this.onKey, true);
    document.addEventListener('scroll', this.onSel, true);
    this.layout();
  }

  // ---------- the selection menu ----------
  visible() { return !this.gone && this.stage.getClientRects().length > 0; }
  soonMenu() { clearTimeout(this.selT); this.selT = setTimeout(() => this.placeMenu(), 120); }
  /** The selected words in the editor, or null. */
  selection() {
    try {
      const v = this.view(), { from, to } = v.state.selection;
      if (from === to) return null;
      const quote = quoteOf(flatten(v.state.doc), from, to).trim();
      return quote ? { from, to, quote } : null;
    } catch { return null; }
  }
  placeMenu() {
    if (!this.visible() || this.down) return;
    if (document.querySelector('.menu:not([data-closing])')) { this.menu.hidden = true; return; } // its dropdown is open
    const sel = this.selection();
    let v; try { v = this.view(); } catch { return; }
    const s = sel && document.getSelection();
    if (!sel || !s?.anchorNode || !v.dom.contains(s.anchorNode)) { this.menu.hidden = true; return; }
    const a = v.coordsAtPos(sel.from), b = v.coordsAtPos(sel.to, -1), base = this.stage.getBoundingClientRect();
    const sameLine = Math.abs(a.top - b.top) < 4;
    const x = (sameLine ? (a.left + b.right) / 2 : a.left + 40) - base.left;
    // Keep the menu on screen: above the words, else below them, else (they fill the screen) just under the header.
    const screen = this.stage.closest('.screen'), view = screen.getBoundingClientRect();
    const roof = screen.querySelector('.pg-top')?.getBoundingClientRect().bottom ?? view.top;
    if (b.bottom < roof || a.top > view.bottom) { this.menu.hidden = true; return; } // the selection is scrolled away
    const above = a.top - 105 >= roof, below = !above && b.bottom + 105 <= view.bottom;
    this.menu.hidden = false;
    this.menu.classList.toggle('below', below);
    this.menu.style.left = `${Math.max(-18, Math.min(base.width - 132, x - 75))}px`;
    this.menu.style.top = `${(above ? a.top - 105 : below ? b.bottom - 27 : roof + 8) - base.top}px`;
  }
  act(kind) {
    const sel = this.selection();
    this.menu.hidden = true;
    if (!sel) return;
    const right = [...this.data.notes, ...this.temp.values()].filter(n => n.side === 'right').length;
    const left = this.data.notes.length + this.temp.size - right;
    const note = { id: newId(), kind, side: right <= left ? 'right' : 'left', quote: sel.quote.slice(0, 1500), at: { i: sel.from }, text: '', diagram: false, replies: [] };
    try { const v = this.view(); v.dispatch(v.state.tr.setSelection(v.state.selection.constructor.create(v.state.doc, sel.to))); } catch { /* keep the selection */ }
    this.temp.set(note.id, note); this.openId = note.id;
    if (kind === 'reply') { note.compose = true; this.render(); this.els.get(note.id)?.querySelector('textarea')?.focus({ preventScroll: true }); }
    else this.ask(note);
  }

  // ---------- asking ----------
  async ask(note, question = '') {
    if (this.gone) return;
    const followUp = !!note.text;
    const ctl = new AbortController();
    note.busy = ctl; note.compose = false;
    if (question) note.replies.push({ who: 'me', text: question });
    this.render();
    try {
      const earlier = note.replies.slice(0, -1), opener = note.kind === 'reply' && earlier[0]?.who === 'me' ? 1 : 0;
      const thread = followUp ? [...earlier.slice(0, opener), { who: 'ai', text: note.text }, ...earlier.slice(opener)] : [];
      const prompt = buildPrompt({ kind: followUp ? 'reply' : note.kind, doc: this.getDoc(), focus: note.quote, question, thread });
      const asked = question || ACTIONS.find(a => a[0] === note.kind)?.[1] || 'Asked';
      const reply = await new AiThread(this.host, 'Margin').ask(prompt, { signal: ctl.signal, inspect: !!this.inspector?.on(), thinking: this.thinking?.(),
        onRun: id => { note.runId = id; this.inspector?.follow(id, asked); } });
      if (this.gone) return;
      const r = parseReply(reply);
      const img = r.diagram ? diagramSvg(r.diagram) : null;
      const text = r.note || (img ? 'Only a drawing came back, no words.' : '');
      if (!text) throw new Error('The model sent back nothing.');
      this.fresh = text;
      if (followUp) note.replies.push({ who: 'ai', text });
      else { note.text = text; this.temp.delete(note.id); this.data.notes.push(note); }
      if (img) {
        note.diagram = true;
        try {
          const v = this.view(), at = findQuote(flatten(v.state.doc), note.quote, note.at.i);
          await this.placeDiagram(img, at ? v.state.doc.resolve(at.to).after(1) : undefined);
        } catch (e) { note.diagram = false; toast(`Couldn’t put the diagram in the page: ${e.message}`); }
      }
      this.onChange(); play('receive');
    } catch (e) {
      if (this.gone) return;
      if (e.message !== 'Stopped.') toast(`The model couldn’t answer: ${e.message}`);
      if (followUp) { if (question) note.replies.pop(); }
      else if (question) { note.replies.pop(); note.compose = true; note.draft = question; } // keep what was typed
      else this.temp.delete(note.id);
    } finally {
      delete note.busy; this.render();
    }
  }

  dismiss(note) {
    note.busy?.abort();
    if (this.temp.delete(note.id)) return this.render();
    const i = this.data.notes.indexOf(note);
    if (i < 0) return;
    this.data.notes.splice(i, 1); this.onChange(); this.render();
    toast('Note removed', { label: 'Undo', run: () => { if (this.gone) return; this.data.notes.splice(i, 0, note); this.onChange(); this.render(); } });
  }

  // ---------- drawing the notes ----------
  noteEl(n) {
    // a reply that has just come is written out; one read before is simply there
    const said = (node, text) => { if (this.fresh !== text) node.innerHTML = markdown(text); else { this.fresh = null; typer(node, markdown, () => this.layout()).finish(text); } return node; };
    const turn = r => (r.who === 'ai' ? said(h('div.mg-r.mg-ai'), r.text) : h('div.mg-r.mg-me', r.text));
    // a "Reply" note starts with what you wrote; the model's answer comes under it
    const opener = n.kind === 'reply' && n.replies[0]?.who === 'me' ? 1 : 0;
    const writing = !!n.compose;
    const box = h('textarea.mg-reply', { rows: 1, hidden: !writing, placeholder: writing ? 'Write your reply, then press Enter' : 'Reply…', 'aria-label': 'Reply', value: n.draft || '' });
    box.addEventListener('input', () => { n.draft = box.value; autosize(box, 120); this.layout(); });
    box.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { if (writing) this.dismiss(n); else { box.hidden = true; this.layout(); } return; }
      if (e.key !== 'Enter' || e.shiftKey) return;
      e.preventDefault();
      const q = box.value.trim();
      if (q && !n.busy) { n.draft = ''; this.ask(n, q); }
    });
    const reply = () => { box.hidden = !box.hidden; if (!box.hidden) box.focus(); this.layout(); };
    // with the Inspector open, clicking a note shows how it was made
    return h('div.mg-note', { 'data-id': n.id, on: { click: e => { if (n.runId && !e.target.closest('button, textarea, a')) this.inspector?.show(n.runId, n.replies.findLast(r => r.who === 'me')?.text || ACTIONS.find(a => a[0] === n.kind)?.[1]); } } },
      h('button.mg-x', { type: 'button', title: 'Remove this note', 'aria-label': 'Remove this note', html: icon('trash', 12), on: { click: () => this.dismiss(n) } }),
      h('div.mg-body',
        h('div.mg-head', { title: 'Drag to move', on: { pointerdown: e => this.drag(e, n) } }, ACTIONS.find(a => a[0] === n.kind)?.[1] || 'Note'),
        n.replies.slice(0, opener).map(turn),
        n.text ? said(h('div.mg-text'), n.text) : null,
        n.replies.slice(opener).map(turn),
        n.busy ? h('div.mg-wait', { html: `${clip('ai-replying', { size: 14, loop: true })} Thinking…` }) : null,
        n.diagram ? h('div.mg-meta', 'Drew a diagram below.') : null,
        h('div.mg-meta.mg-lost', { hidden: true }, 'The words this was about have changed.'),
        box,
        h('div.mg-acts', n.busy ? h('button', { type: 'button', on: { click: () => n.busy?.abort() } }, 'Stop')
          : n.text ? h('button', { type: 'button', on: { click: reply } }, 'Reply') : null)));
  }
  /** Pick a note up by its heading and put it anywhere over the page; it stays that far from its words. */
  drag(e, n) {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation();
    const head = e.currentTarget, x0 = e.clientX - (n.dx || 0), y0 = e.clientY - (n.dy || 0);
    head.setPointerCapture(e.pointerId); head.classList.add('held');
    const move = m => { n.dx = Math.round(m.clientX - x0); n.dy = Math.round(m.clientY - y0); this.layout(); };
    const up = () => { head.classList.remove('held'); head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); head.removeEventListener('pointercancel', up); if (this.data.notes.includes(n)) this.onChange(); };
    head.addEventListener('pointermove', move); head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up);
  }
  render() {
    if (this.gone) return;
    const typing = document.activeElement?.closest?.('.mg-note')?.dataset.id;
    const all = [...this.data.notes, ...this.temp.values()];
    for (const el of this.els.values()) el.remove();
    this.layer.querySelectorAll('.mg-dot').forEach(d => d.remove());
    this.els = new Map(all.map(n => [n.id, this.noteEl(n)]));
    this.layer.append(...this.els.values());
    if (typing) this.els.get(typing)?.querySelector('textarea:not([hidden])')?.focus({ preventScroll: true });
    this.layout();
  }

  /** Call whenever the text, the window or the panels change. */
  layout() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.draw());
  }
  draw() {
    if (!this.visible()) return;
    if (!this.els.size && (this.data.notes.length || this.temp.size)) return this.render();
    let v, flat; try { v = this.view(); flat = flatten(v.state.doc); } catch { return; }
    const base = this.stage.getBoundingClientRect(), col = this.column.getBoundingClientRect();
    const chat = !!this.chatOpen?.(), colL = col.left - base.left, colR = col.right - base.left;
    const room = { left: colL, right: chat ? 0 : base.right - col.right };
    this.layer.querySelectorAll('.mg-dot').forEach(d => d.remove());
    const paths = [], ranges = [], items = [];
    for (const n of [...this.data.notes, ...this.temp.values()]) {
      const el = this.els.get(n.id);
      if (!el) continue;
      let side = chat ? 'left' : n.side;
      if (room[side] < NOTE_MIN_ROOM) side = room.right >= room.left ? 'right' : 'left';
      const at = findQuote(flat, n.quote, n.at.i);
      el.querySelector('.mg-lost').hidden = !!at;
      let a = null, b = null;
      if (at) {
        n.at.i = at.from;
        a = v.coordsAtPos(at.from); b = v.coordsAtPos(at.to, -1);
        try { const r = document.createRange(), s = v.domAtPos(at.from, 1), e = v.domAtPos(at.to, -1); r.setStart(s.node, s.offset); r.setEnd(e.node, e.offset); ranges.push(r); } catch { /* not on screen */ }
      }
      // words that were rewritten: the note stays about where they were
      let near = a;
      if (!near) try { near = v.coordsAtPos(Math.max(1, Math.min(n.at.i, v.state.doc.content.size - 1))); } catch { /* no place to go by */ }
      items.push({ n, el, side, a, b, y: near ? near.top - base.top - 2 : 80 });
    }
    const floor = { left: 0, right: 0, fold: 0 };
    for (const it of items.sort((p, q) => p.y - q.y)) {
      const { n, el, side, a, b } = it, space = room[side];
      const folded = space < NOTE_MIN_ROOM;
      el.classList.toggle('folded', folded);
      el.hidden = false;
      if (folded) { // a dot beside the paragraph; the note opens over the page
        const y = Math.max(it.y, floor.fold); floor.fold = y + 24;
        this.layer.append(h('button.mg-dot', { type: 'button', title: 'Show the note', 'aria-label': 'Show the note', style: { left: `${colR - 20}px`, top: `${y}px` },
          on: { click: () => { this.openId = this.openId === n.id ? null : n.id; this.layout(); } } }));
        el.hidden = this.openId !== n.id;
        const w = Math.min(320, base.width - 16);
        el.style.width = `${w}px`; el.style.left = `${Math.max(8, Math.min(base.width - w - 8, Math.max(8, colR - w) + (n.dx || 0)))}px`;
        el.style.top = `${Math.max(0, (b ? b.bottom - base.top : it.y) + 8 + (n.dy || 0))}px`;
        continue;
      }
      const w = Math.min(NOTE_MAX, space - 80), gap = Math.max(48, Math.min(150, space - w - 32)); // leaves room for the x outside the note
      const home = side === 'right' ? colR + gap : colL - gap - w, rest = Math.max(it.y, floor[side]);
      const left = Math.max(8, Math.min(base.width - w - 8, home + (n.dx || 0))), y = Math.max(0, rest + (n.dy || 0));
      el.style.width = `${w}px`; el.style.left = `${left}px`; el.style.top = `${y}px`;
      floor[side] = rest + el.offsetHeight + 24; // a moved note leaves its place to nobody else
      paths.push(pencil([[left + 1, y - 8], [left + 1, y + el.offsetHeight + 8]], seedOf(n.id) + 5)); // the rule beside it
      if (!a) continue;
      const dotX = side === 'right' ? left - 28 : left + w + 16, dotY = y + Math.min(40, el.offsetHeight / 2);
      const from = side === 'right' ? { x: b.right - base.left, y: b.bottom - base.top + 1 } : { x: a.left - base.left, y: a.bottom - base.top + 1 };
      const edge = side === 'right' ? Math.max(from.x, colR) : Math.min(from.x, colL), mid = (edge + dotX) / 2;
      paths.push(pencil([[from.x, from.y], ...curve([edge, from.y], [mid, from.y], [mid, dotY], [dotX, dotY])], seedOf(n.id)), `<circle cx="${dotX}" cy="${dotY}" r="3.5"/>`);
    }
    this.lines.innerHTML = paths.join('');
    if (globalThis.CSS?.highlights && typeof Highlight !== 'undefined') {
      if (ranges.length) CSS.highlights.set(HIGHLIGHT, new Highlight(...ranges)); else CSS.highlights.delete(HIGHLIGHT);
    }
  }

  /** The tab went to the background: the highlight is shared by the whole window, so hand it back. */
  pause() { this.menu.hidden = true; globalThis.CSS?.highlights?.delete(HIGHLIGHT); }

  destroy() {
    this.pause();
    this.gone = true; clearTimeout(this.selT); cancelAnimationFrame(this.frame); this.ro.disconnect();
    for (const n of this.temp.values()) n.busy?.abort();
    document.removeEventListener('pointerdown', this.onDown, true);
    document.removeEventListener('pointerup', this.onUp, true);
    document.removeEventListener('selectionchange', this.onSel);
    removeEventListener('keydown', this.onKey, true);
    document.removeEventListener('scroll', this.onSel, true);
    this.layer.remove();
  }
}
