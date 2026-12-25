// The model's notes on a phone, to read only: phones can't reach the model. Noted words are underlined; a tap on them
// opens the note in a sheet at the bottom, and a swipe or the arrows walk through the rest. Same notes as margin.js
// draws on a computer, and the same calls (layout, pause, destroy) so the page treats them alike.
import { play } from './sound.js';
import { h, icon, markdown, toast } from './ui.js';
import { flatten, findQuote } from './margin-model.js';

const MARK = 'phone-note', ON = 'phone-note-on';
const LABEL = { question: 'Question', explain: 'Explanation', reply: 'Reply' };

export class PhoneNotes {
  constructor({ stage, view, data }) {
    Object.assign(this, { stage, view, data });
    this.screen = stage.closest('.screen'); this.open = null; this.frame = 0; this.gone = false; this.places = [];
    this.pill = h('button.pn-pill', { type: 'button', hidden: true, on: { click: () => this.show(0) } });
    this.sheet = h('section.pn-sheet', { hidden: true, 'aria-label': 'Note from the model' });
    stage.append(this.pill, this.sheet);

    // a tap on noted words opens the note instead of the keyboard; while already typing, taps move the cursor as usual
    let start = null;
    this.onStart = e => { const t = e.touches[0]; start = { x: t.clientX, y: t.clientY, at: Date.now() }; };
    this.onEnd = e => {
      const t = e.changedTouches[0];
      if (!start || Math.hypot(t.clientX - start.x, t.clientY - start.y) > 10 || Date.now() - start.at > 500) return; // a scroll or a long press
      if (this.tap(t.clientX, t.clientY, e.target)) e.preventDefault();
    };
    this.onClick = e => { if (this.tap(e.clientX, e.clientY, e.target)) e.preventDefault(); };
    this.onFocus = () => this.layout();
    stage.addEventListener('touchstart', this.onStart, { passive: true });
    stage.addEventListener('touchend', this.onEnd);
    stage.addEventListener('click', this.onClick);
    stage.addEventListener('focusin', this.onFocus);
    stage.addEventListener('focusout', this.onFocus);

    let from = null; // swipes on the sheet: sideways for the next note, down on its top to close
    this.sheet.addEventListener('touchstart', e => { const t = e.touches[0]; from = { x: t.clientX, y: t.clientY, head: !!e.target.closest('.pn-head') }; }, { passive: true });
    this.sheet.addEventListener('touchend', e => {
      if (!from) return;
      const t = e.changedTouches[0], dx = t.clientX - from.x, dy = t.clientY - from.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) this.step(dx < 0 ? 1 : -1);
      else if (from.head && dy > 40) this.close();
    });
    this.layout();
  }

  editor() { try { return this.view(); } catch { return null; } } // not there until the editor has started

  /** Notes in reading order, each with where its words are now (null when they were rewritten). */
  find() {
    const v = this.editor();
    if (!v) return [];
    const flat = flatten(v.state.doc);
    return this.data.notes.map(note => ({ note, at: findQuote(flat, note.quote, note.at.i) }))
      .sort((a, b) => (a.at?.from ?? a.note.at.i) - (b.at?.from ?? b.note.at.i));
  }

  range(at) {
    try {
      const v = this.editor(), r = document.createRange(), s = v.domAtPos(at.from, 1), e = v.domAtPos(at.to, -1);
      r.setStart(s.node, s.offset); r.setEnd(e.node, e.offset); return r;
    } catch { return null; }
  }

  tap(x, y, target) {
    const v = this.editor();
    if (!v || !v.dom.contains(target) || v.hasFocus() || target.closest('a, button, input')) return false;
    // measured against the words' own boxes: the nearest cursor position would also count taps in the empty space beside them
    const i = this.places.findIndex(p => p.at && [...(this.range(p.at)?.getClientRects() || [])]
      .some(b => x >= b.left - 4 && x <= b.right + 4 && y >= b.top - 6 && y <= b.bottom + 6));
    if (i < 0) return false;
    this.show(i);
    return true;
  }

  show(i) {
    this.places = this.find();
    if (!this.places.length) return this.close();
    this.open = this.places[(i + this.places.length) % this.places.length].note.id;
    this.editor()?.dom.blur();
    this.screen.classList.add('pn-open');
    this.render();
    const at = this.places.find(p => p.note.id === this.open).at, range = at && this.range(at);
    if (range) this.screen.scrollTop += range.getBoundingClientRect().top - this.screen.getBoundingClientRect().top - 96; // the words, above the sheet
    this.paint();
  }
  step(by) { this.show(this.places.findIndex(p => p.note.id === this.open) + by); }
  close() {
    this.open = null; this.sheet.hidden = true; this.screen.classList.remove('pn-open');
    this.layout();
  }

  render() {
    const i = this.places.findIndex(p => p.note.id === this.open), { note, at } = this.places[i], many = this.places.length > 1;
    const turn = r => (r.who === 'ai' ? h('div.pn-ai', { html: markdown(r.text) }) : h('div.pn-me', r.text));
    const opener = note.kind === 'reply' && note.replies[0]?.who === 'me' ? 1 : 0; // what you asked sits above the answer
    const all = [...note.replies.slice(0, opener), { who: 'ai', text: note.text }, ...note.replies.slice(opener)];
    const arrow = (by, label) => h(`button.pn-btn.pn-${by < 0 ? 'prev' : 'next'}`, { type: 'button', 'aria-label': label, disabled: !many, html: icon(by < 0 ? 'chevron-left' : 'chevron-right', 16), on: { click: () => this.step(by) } });
    this.sheet.replaceChildren(
      h('div.pn-head',
        h('span.pn-kind', LABEL[note.kind] || 'Note'),
        h('span.pn-count', `${i + 1} of ${this.places.length}`),
        arrow(-1, 'Previous note'), arrow(1, 'Next note'),
        h('button.pn-btn', { type: 'button', 'aria-label': 'Close the note', html: icon('x', 16), on: { click: () => this.close() } })),
      h('div.pn-body',
        h('blockquote.pn-quote', note.quote),
        at ? null : h('p.pn-meta', 'These words have changed since the note was written.'),
        all.map(turn),
        note.diagram ? h('p.pn-meta', 'Its drawing is on the page, under these words.') : null,
        h('button.pn-copy', { type: 'button', on: { click: () => play('copy') || navigator.clipboard.writeText(all.filter(r => r.who === 'ai').map(r => r.text).join('\n\n')).then(() => toast('Copied'), () => toast('Couldn’t copy.')) } }, 'Copy the reply')));
    this.sheet.hidden = false; this.pill.hidden = true;
  }

  /** Underline the noted words; the one being read stands out. */
  paint() {
    if (!globalThis.CSS?.highlights || typeof Highlight === 'undefined') return;
    for (const [name, list] of [[MARK, this.places.filter(p => p.note.id !== this.open)], [ON, this.places.filter(p => p.note.id === this.open)]]) {
      const ranges = list.map(p => p.at && this.range(p.at)).filter(Boolean);
      if (ranges.length) CSS.highlights.set(name, new Highlight(...ranges)); else CSS.highlights.delete(name);
    }
  }

  layout() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      if (this.gone || !this.stage.getClientRects().length) return;
      this.places = this.find();
      const n = this.places.length;
      this.pill.textContent = `Read ${n} ${n === 1 ? 'note' : 'notes'}`;
      this.pill.hidden = !n || !!this.open || !!this.editor()?.hasFocus(); // out of the way of the keyboard
      this.paint();
    });
  }

  pause() { if (this.open) this.close(); globalThis.CSS?.highlights?.delete(MARK); globalThis.CSS?.highlights?.delete(ON); }
  destroy() {
    this.pause(); this.gone = true; cancelAnimationFrame(this.frame);
    for (const [type, fn] of [['touchstart', this.onStart], ['touchend', this.onEnd], ['click', this.onClick], ['focusin', this.onFocus], ['focusout', this.onFocus]]) this.stage.removeEventListener(type, fn);
    this.pill.remove(); this.sheet.remove();
  }
}
