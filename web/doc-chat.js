// The chat panels beside a document. Up to two can be open at once, one on each side of the sheet, so the writing stays
// in the middle and you talk to the model on the left, the right, or both (three columns). A panel holds one
// conversation with one "voice" and can quote the text you selected.
import { h, icon, markdown, toast, autosize } from './ui.js';
import { AiThread, DOC_VOICES } from './aichat.js';
import { play } from './sound.js';
import { ContextMeter } from './context-meter.js';

export class ChatPanel {
  /** opts: { host, side, getDoc(), onInsert(text), onReplace(text), onClose(panel), onMove(panel) } */
  constructor(opts) {
    Object.assign(this, opts);
    this.voiceList = opts.voiceList || DOC_VOICES; this.voice = this.voiceList[0]; this.excerpt = ''; this.thread = new AiThread(this.host); this.ctl = null; this.sentDoc = null;
    this.quote = h('div.cp-quote', { hidden: true });
    this.hintText = opts.hint || 'Select some text and press the sparkle in the toolbar, or just ask a question about this page.';
    this.log = h('div.cp-log', h('div.cp-hint', this.hintText));
    this.input = h('textarea', { rows: 2, placeholder: opts.placeholder || 'Ask about this page…  (Enter sends)', spellcheck: true, 'aria-label': 'Ask the model' });
    this.input.addEventListener('input', () => autosize(this.input, 160));
    this.input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.send(); } e.stopPropagation(); });
    this.voices = h('div.cp-voices', { hidden: this.voiceList.length < 2 }, this.voiceList.map(v => h('button.chip' + (v === this.voice ? '.on' : ''), { type: 'button', on: { click: () => { this.voice = v; this.paintVoices(); } } }, v.name)));
    this.sendBtn = h('button.btn.primary.sm', { type: 'button', on: { click: () => (this.ctl ? this.ctl.abort() : this.send()) } }, 'Send');
    this.history = [];
    this.meter = new ContextMeter({ host: this.host, getDoc: () => this.getDoc?.() || '', getThread: () => this.history, getVoice: () => this.voice.style, getUsage: () => this.thread.usage,
      openSettings: () => this.host.navigate('#/settings') });
    this.el = h('aside.cp.win', { 'aria-label': 'Chat with the model' },
      h('span.win-tab', opts.tab || 'Ask'),
      h('div.cp-head', this.titleEl = h('span.grow', opts.title || 'Talking about this page'),
        this.onMove && h('button.icon-btn', { type: 'button', title: 'Move to the other side', 'aria-label': 'Move to the other side', html: icon('right', 16), on: { click: () => this.onMove?.(this) } }),
        h('button.icon-btn', { type: 'button', title: 'Close', 'aria-label': 'Close', html: icon('x', 16), on: { click: () => this.onClose?.(this) } })),
      this.meter.el, this.voices, this.quote, this.log, h('div.cp-foot', this.input, this.sendBtn));
  }

  paintVoices() { [...this.voices.children].forEach((b, i) => b.classList.toggle('on', this.voiceList[i] === this.voice)); }
  focus() { this.input.focus(); }

  setExcerpt(text) {
    this.excerpt = String(text || '').trim();
    this.quote.hidden = !this.excerpt;
    this.quote.replaceChildren(...(this.excerpt ? [h('span.cp-q', this.excerpt.length > 220 ? `${this.excerpt.slice(0, 220)}…` : this.excerpt),
      h('button', { type: 'button', title: 'Stop quoting', 'aria-label': 'Stop quoting', html: icon('x', 14), on: { click: () => this.setExcerpt('') } })] : []));
    this.input.placeholder = this.excerpt ? 'Ask about the selection, or just press Send…' : 'Ask about this page…  (Enter sends)';
  }

  add(role, text) {
    const body = h('div.cp-body', { html: role === 'ai' ? markdown(text) : '' });
    if (role !== 'ai') body.textContent = text;
    const msg = h('div.cp-msg.' + role, body);
    this.log.querySelector('.cp-hint')?.remove();
    this.log.append(msg); this.log.scrollTop = this.log.scrollHeight;
    return { msg, body };
  }

  async send() {
    if (this.ctl) return;
    const asked = this.input.value.trim(), excerpt = this.excerpt;
    if (!asked && !excerpt) return;
    const question = asked || 'What do you think of this? Give me your honest take.';
    const parts = [];
    if (this.voice.style) parts.push(this.voice.style);
    const doc = this.getDoc?.() || ''; // sent again whenever it has changed since the model last saw it
    if (doc.trim() && doc !== this.sentDoc) parts.push(`The page I'm writing, as it is now (for context):\n"""\n${doc.length > 24000 ? `${doc.slice(0, 24000)}\n[cut here]` : doc}\n"""`);
    parts.push(question);
    this.input.value = ''; autosize(this.input, 160);
    this.history.push({ who: 'me', text: (excerpt ? excerpt + '\n' : '') + question }); // voice and page are counted on their own
    this.meter.update();
    this.add('me', (excerpt ? `“${excerpt.slice(0, 120)}${excerpt.length > 120 ? '…' : ''}”\n\n` : '') + question);
    const { msg, body } = this.add('ai', '…');
    this.ctl = new AbortController(); this.sendBtn.textContent = 'Stop'; msg.classList.add('busy');
    try {
      const reply = await this.thread.ask(parts.join('\n\n'), { excerpt, signal: this.ctl.signal, onUpdate: t => { body.innerHTML = this.formatReply ? this.formatReply(t) : markdown(t); } });
      this.sentDoc = doc;
      body.innerHTML = this.formatReply ? this.formatReply(reply) : markdown(reply); msg.classList.remove('busy'); play('receive');
      this.history.push({ who: 'ai', text: reply }); this.meter.update();
      const row = h('div.cp-actions',
        this.onInsert && (this.insertLabel ? this.insertLabel(reply) : 'Insert below') ? h('button.btn.sm' + (this.insertLabel ? '.primary' : ''), { type: 'button', on: { click: () => this.onInsert(reply) } }, this.insertLabel ? this.insertLabel(reply) : 'Insert below') : null,
        this.onReplace && excerpt ? h('button.btn.sm', { type: 'button', on: { click: () => this.onReplace(reply, excerpt) } }, 'Replace selection') : null,
        h('button.btn.sm', { type: 'button', on: { click: () => navigator.clipboard.writeText(reply).then(() => toast('Copied')) } }, 'Copy'));
      msg.append(row);
    } catch (e) {
      msg.classList.remove('busy'); msg.classList.add('err'); body.textContent = e.message || 'Something went wrong.';
    } finally {
      this.ctl = null; this.sendBtn.textContent = 'Send'; this.log.scrollTop = this.log.scrollHeight;
    }
  }

  destroy() { this.ctl?.abort(); this.meter.destroy(); this.el.remove(); }
}
