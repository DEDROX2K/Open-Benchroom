// The model beside the writing. Replies appear as notes in the right margin, next to the paragraph they are about (which
// gets a hand-drawn underline), and can draw a small diagram straight into the page. Two modes: "Thinks with you" (it
// reads each paragraph when you pause and speaks only if something doesn't add up) and "Waits until you ask".
// The page owns the editor; this owns the notes. Notes are saved with the page (see margin-model.js).
import { h, icon, markdown, toast, autosize, dropdown } from './ui.js';
import { AiThread } from './aichat.js';
import { play } from './sound.js';
import { diagramSvg } from './diagram.js';
import { buildPrompt, parseReply, worthAsking } from './margin-model.js';

const MODE_KEY = 'benchroom.margin.mode';
const MODES = [{ value: 'think', label: 'Thinks with you' }, { value: 'ask', label: 'Waits until you ask' }];
const DOT = '<svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true"><path d="M7.2 1.2c2.6-.3 5.4 1.6 5.6 4.5.3 3-1.7 6.1-4.8 6.6-3 .5-6-1.4-6.3-4.3C1.3 4.9 3.9 1.5 7.2 1.2z" fill="currentColor"/></svg>';

export class Margin {
  /** opts: { host, sheet, view(), getDoc(), data, onChange(), placeDiagram(result, pos) } */
  constructor(opts) {
    Object.assign(this, opts);
    this.mode = MODES.some(m => m.value === localStorage.getItem(MODE_KEY)) ? localStorage.getItem(MODE_KEY) : 'think';
    this.busy = 0; this.tickT = 0; this.layT = 0; this.lastAuto = 0; this.gone = false; this.pending = new Map();
    this.done = new Set(this.data.notes.map(n => n.at.t.slice(0, 60)));
    this.col = h('div.mg-col', { 'aria-label': 'Notes from the model' });
    this.modeDd = dropdown({ options: MODES, value: this.mode, title: 'When the model speaks up', className: '.mg-dd', onChange: v => { this.mode = v; localStorage.setItem(MODE_KEY, v); if (v === 'think') this.docChanged(); } });
    this.tell = h('input.mg-tell', { type: 'text', value: this.data.intent || '', placeholder: 'What are you working on?  (Enter sends)', 'aria-label': 'Tell Riddled', maxlength: 300, spellcheck: true });
    this.tell.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const v = this.tell.value.trim();
      this.data.intent = v; this.onChange();
      if (v) this.ask({ kind: 'ask', question: v, at: this.cursorBlock() });
    });
    this.strip = h('div.mg-strip', h('span.mg-name', { html: DOT }, h('b', 'Riddled')), this.modeDd,
      h('label.mg-tellrow', h('span.mg-tl', { html: icon('edit', 14) }, h('span', 'Tell Riddled')), this.tell));
    this.sheet.prepend(this.strip); this.sheet.append(this.col);
    this.ro = new ResizeObserver(() => this.layout()); this.ro.observe(this.sheet);
    this.render();
  }

  // ---------- finding things in the page ----------
  blocks() {
    const out = [];
    try { this.view().state.doc.forEach((node, pos, i) => out.push({ node, pos, i, text: node.textContent.trim() })); } catch { /* editor not ready */ }
    return out;
  }
  /** The top-level block the cursor is in, as an anchor ({ i, t }), or the last block. */
  cursorBlock() {
    const bs = this.blocks(); if (!bs.length) return { i: 0, t: '' };
    let i = bs.length - 1;
    try { i = Math.min(bs.length - 1, this.view().state.selection.$from.index(0)); } catch { /* keep last */ }
    return { i, t: bs[i].text.slice(0, 60) };
  }
  resolve(at) {
    const bs = this.blocks(); if (!bs.length) return null;
    const hit = at.t ? bs.filter(b => b.text.startsWith(at.t.slice(0, 40))).sort((a, b) => Math.abs(a.i - at.i) - Math.abs(b.i - at.i))[0] : null;
    return hit || bs[Math.min(at.i, bs.length - 1)];
  }

  // ---------- drawing the notes ----------
  render() {
    if (this.gone) return;
    this.col.replaceChildren(...this.data.notes.map(n => this.noteEl(n)), ...[...this.pending.values()].map(p => p.el));
    this.layout();
  }
  noteEl(n) {
    const reply = h('textarea.mg-reply', { rows: 1, hidden: true, placeholder: 'Reply…', 'aria-label': 'Reply to the note' });
    reply.addEventListener('input', () => autosize(reply, 120));
    reply.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { reply.hidden = true; return; }
      if (e.key === 'Enter' && !e.shiftKey && reply.value.trim()) { e.preventDefault(); const q = reply.value.trim(); reply.value = ''; reply.hidden = true; this.ask({ kind: 'reply', question: q, at: n.at, note: n }); }
    });
    return h('div.mg-note', { 'data-id': n.id },
      h('span.mg-dot', { html: DOT }),
      h('div.mg-body', h('div.mg-text', { html: markdown(n.text) }),
        ...n.replies.map(r => h('div.mg-r.' + r.who, { html: r.who === 'ai' ? markdown(r.text) : '' }, r.who === 'me' ? r.text : null)),
        n.diagram ? h('div.mg-meta', 'Drew a diagram below.') : null, reply,
        h('div.mg-acts', h('button', { type: 'button', on: { click: () => { reply.hidden = !reply.hidden; if (!reply.hidden) reply.focus(); this.layout(); } } }, 'Reply'),
          h('button', { type: 'button', on: { click: () => { this.data.notes = this.data.notes.filter(x => x !== n); this.onChange(); this.render(); this.underline(); } } }, 'Dismiss'))));
  }
  layout() {
    cancelAnimationFrame(this.layT);
    this.layT = requestAnimationFrame(() => {
      if (this.gone) return;
      const top0 = this.sheet.getBoundingClientRect().top, view = (() => { try { return this.view(); } catch { return null; } })();
      if (!view) return;
      const items = [];
      for (const el of this.col.children) {
        const n = this.data.notes.find(x => x.id === el.dataset.id), at = n ? n.at : this.pending.get(el.dataset.pid)?.at;
        const b = at && this.resolve(at), dom = b && view.nodeDOM(b.pos);
        if (!(dom instanceof Element)) { el.hidden = true; continue; }
        el.hidden = false; items.push({ el, y: dom.getBoundingClientRect().top - top0 - 2 });
      }
      let floor = 0;
      for (const it of items.sort((a, b) => a.y - b.y)) { const y = Math.max(it.y, floor); it.el.style.top = y + 'px'; floor = y + it.el.offsetHeight + 14; }
      this.underline();
    });
  }
  /** A hand-drawn wavy underline under every paragraph that has a note (the CSS Highlight API: no change to the editor). */
  underline() {
    if (!globalThis.CSS?.highlights || typeof Highlight === 'undefined') return;
    try {
      const view = this.view(), ranges = [];
      for (const n of this.data.notes) {
        const b = this.resolve(n.at), dom = b && view.nodeDOM(b.pos);
        if (dom instanceof Element && dom.matches('p, li, blockquote, h1, h2, h3, h4')) { const r = document.createRange(); r.selectNodeContents(dom); ranges.push(r); }
      }
      if (ranges.length) CSS.highlights.set('benchmate', new Highlight(...ranges)); else CSS.highlights.delete('benchmate');
    } catch { /* the editor is gone */ }
  }

  // ---------- asking ----------
  ready() { return this.host.state.serverless ? !!this.host.state.relay : this.host.state.status?.model?.state === 'loaded'; }

  /** Called whenever the text changes: in "Thinks with you" mode, look at the paragraph being written once you pause. */
  docChanged() {
    this.layout();
    clearTimeout(this.tickT);
    if (this.mode !== 'think') return;
    this.tickT = setTimeout(() => this.auto(), 5000);
  }
  auto() {
    if (this.gone || this.mode !== 'think' || this.busy || !this.ready() || Date.now() - this.lastAuto < 20000) return;
    let at, text;
    try {
      const { $from } = this.view().state.selection;
      if ($from.depth !== 1 || $from.parent.type.name !== 'paragraph') return;
      text = $from.parent.textContent.trim(); at = this.cursorBlock();
    } catch { return; }
    if (!worthAsking(text, this.done)) return;
    this.done.add(text.slice(0, 60)); this.lastAuto = Date.now();
    this.ask({ kind: 'auto', focus: text, at });
  }

  async ask({ kind, question = '', focus, at, note }) {
    if (this.gone) return;
    const block = this.resolve(at) || this.blocks().slice(-1)[0];
    if (!block) return toast('Write something first.');
    at = { i: block.i, t: block.text.slice(0, 60) };
    focus = focus ?? (this.selection() || block.text);
    const pid = Math.random().toString(36).slice(2, 8), ctl = new AbortController();
    const el = h('div.mg-note.busy', { 'data-pid': pid }, h('span.mg-dot', { html: DOT }),
      h('div.mg-body', h('div.mg-text', h('span.mg-wait', '…')), h('div.mg-acts', h('button', { type: 'button', on: { click: () => ctl.abort() } }, 'Stop'))));
    this.pending.set(pid, { el, at }); this.busy++;
    if (note) { el.classList.add('reply'); note.replies.push({ who: 'me', text: question }); this.onChange(); this.render(); }
    else this.render();
    try {
      const prompt = buildPrompt({ kind, doc: this.getDoc(), focus, question, intent: this.data.intent, earlier: this.data.notes.map(n => n.text), thread: note ? [{ who: 'ai', text: note.text }, ...note.replies.slice(0, -1)] : [] });
      const reply = await new AiThread(this.host, 'Margin').ask(prompt, { signal: ctl.signal });
      const r = parseReply(reply);
      if (this.gone) return;
      if (r.pass) { if (kind !== 'auto') toast('Nothing to add to that.'); return; }
      const img = r.diagram ? diagramSvg(r.diagram) : null;
      const text = r.note || (img ? 'Here is how I see it.' : '');
      if (!text) return;
      const target = note || { id: Math.random().toString(36).slice(2, 10), at, text, diagram: false, replies: [] };
      if (note) note.replies.push({ who: 'ai', text }); else this.data.notes.push(target);
      if (img) {
        target.diagram = true;
        const b = this.resolve(target.at);
        try { await this.placeDiagram(img, b ? b.pos + b.node.nodeSize : undefined); } catch (e) { target.diagram = false; toast(`Couldn’t put the diagram in the page: ${e.message}`); }
      }
      this.onChange(); play('receive');
    } catch (e) {
      if (!this.gone && e.message !== 'Stopped.') toast(`The model couldn’t answer: ${e.message}`);
      if (note) { note.replies.pop(); this.onChange(); }
    } finally {
      this.pending.delete(pid); this.busy--; this.render();
    }
  }
  selection() { try { const v = this.view(), { from, to } = v.state.selection; return from === to ? '' : v.state.doc.textBetween(from, to, '\n'); } catch { return ''; } }

  destroy() {
    this.gone = true; clearTimeout(this.tickT); cancelAnimationFrame(this.layT); this.ro.disconnect();
    try { CSS.highlights?.delete('benchmate'); } catch { /* old engine */ }
    this.strip.remove(); this.col.remove();
  }
}
