// The "Context" section of a chat panel, modelled on Claude's: one bar that says how much of the model's context
// window is in use, and on click a breakdown (what each part costs, what is left). Numbers are estimates (about
// 4 characters a token, the same rule the server uses); after each reply the count LM Studio reported is shown too.
import { h } from './ui.js';
import { memoryText } from './prefs.js';
import { tokens, breakdown } from './context-math.js';

const DEFAULT_SYSTEM = 'You are a thoughtful assistant on Benchroom, a local thinking bench. Be concrete and specific to what the user wrote.';
const fmt = n => n >= 10000 ? `${(n / 1000).toFixed(1)}K` : n >= 1000 ? `${(n / 1000).toFixed(2)}K` : String(Math.round(n));
const pct = (n, of) => of ? `${(n / of * 100).toFixed(n / of < 0.1 ? 1 : 0)}%` : '';

export class ContextMeter {
  /** opts: { host, getDoc(): string, getThread(): { text: string, who: 'me'|'ai' }[], getVoice(): string, getUsage(): {prompt, completion}|null, openSettings() } */
  constructor(opts) {
    Object.assign(this, opts);
    this.open = false; this.memory = '';
    this.label = h('span.grow');
    this.summary = h('span.mono');
    this.bar = h('div.ctx-bar');
    this.rows = h('div.ctx-rows');
    this.note = h('div.ctx-note');
    this.head = h('button.ctx-head', { type: 'button', 'aria-expanded': 'false', title: 'What is using the model’s context',
      on: { click: () => { this.open = !this.open; this.paint(); } } }, h('span', 'Context'), this.label, this.summary);
    this.body = h('div.ctx-body', { hidden: true }, this.rows, this.note);
    this.el = h('div.ctx', this.head, this.bar, this.body);
    this.offs = [this.host.on('status', () => this.paint()), this.host.on('settings', () => this.paint())];
    memoryText().then(t => { this.memory = t || ''; this.paint(); }).catch(() => {});
    this.paint();
  }

  limit() { const s = this.host.state; return Number(s.settings?.contextTokenLimit) || s.status?.model?.contextLength || null; }
  reserve() { return Number(this.host.state.settings?.defaults?.maxTokens) || 0; }

  parts() {
    const thread = this.getThread?.() || [];
    const doc = (this.getDoc?.() || '').slice(0, 24000);
    return [
      { key: 'sys', label: 'System prompt', tokens: tokens(DEFAULT_SYSTEM) + tokens(this.getVoice?.() || ''), color: 'var(--hot)' },
      { key: 'mem', label: 'Memory', tokens: this.memory ? tokens(this.memory) + 20 : 0, color: '#E07B00' },
      { key: 'page', label: 'This page, not sent yet', tokens: tokens(doc), color: '#7B3FE4' },
      { key: 'msg', label: 'Messages', tokens: thread.reduce((a, m) => a + tokens(m.text) + 4, 0), color: 'var(--paper-ink)' },
    ];
  }

  update() { this.paint(); }

  paint() {
    const parts = this.parts(), limit = this.limit(), reserve = this.reserve(), b = breakdown(parts, limit, reserve);
    const usage = this.getUsage?.();
    this.head.setAttribute('aria-expanded', String(this.open)); this.body.hidden = !this.open;
    this.head.classList.toggle('open', this.open);
    this.summary.textContent = limit ? `${pct(b.used, limit)} · ${fmt(b.used)} / ${fmt(limit)}` : `${fmt(b.used)} tokens`;
    this.head.classList.toggle('warn', limit && (b.used + b.reserve) / limit > 0.85);

    const seg = (n, color, cls = '') => h('i' + cls, { style: { width: `${limit ? n / limit * 100 : 0}%`, background: color }, title: '' });
    this.bar.replaceChildren(...(limit ? [...parts.filter(p => p.tokens).map(p => seg(p.tokens, p.color)), seg(b.reserve, 'transparent', '.res')] : []));
    this.bar.classList.toggle('unknown', !limit);

    const row = (color, label, n, of, dim) => h('div.ctx-row' + (dim ? '.dim' : ''), h('span.sw', { style: { background: color } }), h('span.grow', label), h('span.mono', fmt(n)), h('b.mono', limit ? pct(n, of) : ''));
    this.rows.replaceChildren(
      ...parts.map(p => row(p.color, p.label, p.tokens, limit)),
      h('div.ctx-gap'),
      row('transparent', 'Reserved for the reply', b.reserve, limit, true),
      ...(limit ? [row('var(--paper-2)', 'Free space', b.free, limit, true)] : []));
    const lines = [];
    if (!limit) lines.push('The model’s context size isn’t known yet. Load a model in LM Studio, or set the limit in Settings → Model.');
    if (b.over) lines.push('This is over the limit. Trim the page text or start a fresh conversation.');
    if (usage?.prompt != null) lines.push(`LM Studio counted ${fmt(usage.prompt)} prompt tokens on the last reply${usage.completion != null ? ` and wrote ${fmt(usage.completion)}` : ''}.`);
    lines.push('Estimates, about 4 characters per token. Refreshes when you send.');
    this.note.replaceChildren(...lines.map(t => h('div', t)),
      ...(!limit && this.openSettings ? [h('button.btn.sm', { type: 'button', on: { click: () => this.openSettings() } }, 'Open model settings')] : []));
  }

  destroy() { this.offs.forEach(f => f()); }
}
