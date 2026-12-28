// One chat beside a document (chat-dock.js holds several). It has one conversation with one "voice" and can quote the
// text you selected.
import { h, icon, markdown, menu, toast, autosize, esc } from './ui.js';
import { AiThread, DOC_VOICES, lookUp, wording } from './aichat.js';
import { intent, SAY } from './ai-intent.js';
import { planDay, weekAhead } from './ai-day.js';
import { localDay, addDays } from './due.js';
import { createMonth } from './calendar-view.js';
import { ADD_TOOLS, proposal } from './ai-actions.js';
import { apply, placeFor, placesFor } from './ai-apply.js';
import { toolbox } from './ai-sources.js';
import { play } from './sound.js';
import { BLEEPS } from './bleeps.js';
import { ContextMeter } from './context-meter.js';
import { nearMatters } from './ask-line-model.js';
import { typer } from './typer.js';
import { carry } from './carry.js';
import { parseTasks, answerOf, hasTaskMark, taskLines } from './task-reply.js';
import { instructionsFor } from './instructions.js';

// told to the model, or it offers things this app has no way of doing
const LIMITS = 'You are inside Benchroom. You see the user’s tasks, calendar and files only when they are given to you here. You cannot add, change or delete anything yourself, send messages, set phone reminders or browse the web, so never offer to.';

/** A reply as it is drawn: a list of tasks becomes rows you can drag into a task list. */
function replyHtml(text, asTasks) {
  const tasks = asTasks || hasTaskMark(text) ? parseTasks(text) : [];
  if (!tasks.length) return markdown(text);
  const answer = answerOf(text);
  return (answer ? markdown(answer) : '') + `<div class="cp-tasks"><div class="cp-tasks__h" data-drag="all" title="Drag to move them all">${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}</div><ul>${tasks.map((x, i) => `<li data-drag="${i}"><b>${esc(x.name)}</b>${x.notes ? `<span>${esc(x.notes)}</span>` : ''}</li>`).join('')}</ul></div>`;
}

export class ChatPanel {
  /** opts: { host, side, getDoc(), onInsert(text), onReplace(text), onClose(panel), onMove(panel), onChange(), saved,
   *  kind() -> 'tasks' | 'page' | 'board', tasksTarget() -> { insert(tasks), over(x, y), drop(tasks, x, y) } | null } */
  constructor(opts) {
    Object.assign(this, opts);
    this.voiceList = opts.voiceList || DOC_VOICES; this.voice = this.voiceList[0]; this.excerpt = ''; this.thread = new AiThread(this.host); this.ctl = null; this.sentDoc = null;
    this.quote = h('div.cp-quote', { hidden: true });
    this.hintText = opts.hint || 'Select some text and press the sparkle in the toolbar, or just ask a question about this page.';
    this.log = h('div.cp-log', h('div.cp-hint', this.hintText));
    this.input = h('textarea', { rows: opts.side === 'right' ? 1 : 2, placeholder: opts.placeholder || 'Ask about this page…  (Enter sends)', spellcheck: true, 'aria-label': 'Ask the model' });
    this.input.addEventListener('input', () => autosize(this.input, 160));
    this.input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.send(); } e.stopPropagation(); });
    this.voices = h('div.cp-voices', { hidden: this.voiceList.length < 2 }, this.voiceList.map(v => h('button.chip' + (v === this.voice ? '.on' : ''), { type: 'button', on: { click: () => { this.voice = v; this.paintVoices(); } } }, v.name)));
    this.sendBtn = h('button.btn.primary.sm', { type: 'button', on: { click: () => (this.ctl ? this.ctl.abort() : this.send()) } }, 'Send');
    this.history = []; this.messages = [];
    this.meter = new ContextMeter({ host: this.host, getDoc: () => { const d = this.getDoc?.() || ''; return d === this.sentDoc ? '' : d; }, // once sent, the page is counted with the messages
      getThread: () => this.thread.sent().map(text => ({ text })), getVoice: () => [instructionsFor(this.kind?.()), this.voice.style].filter(Boolean).join('\n\n'), getUsage: () => this.thread.usage,
      openSettings: () => this.host.navigate('#/settings/ai') });
    this.el = h('aside.cp.win', { 'aria-label': 'Chat with the model' },
      h('span.win-tab', opts.tab || 'Ask'),
      h('div.cp-head', this.titleEl = h('span.grow', opts.title || 'Talking about this page'),
        this.onMove && h('button.icon-btn', { type: 'button', title: 'Move to the other side', 'aria-label': 'Move to the other side', html: icon('right', 16), on: { click: () => this.onMove?.(this) } }),
        h('button.icon-btn', { type: 'button', title: 'Close', 'aria-label': 'Close', html: icon('x', 16), on: { click: () => this.onClose?.(this) } })),
      this.meter.el, this.voices, this.quote, this.log, this.quickRow(), h('div.cp-foot', this.input, this.sendBtn));
    this.log.addEventListener('pointerdown', e => this.grab(e));
    if (opts.saved) this.restore(opts.saved);
  }

  /** Things to ask for with one press, so there is no phrasing to guess. */
  quickRow() {
    if (this.voiceList[0].id === 'planner') return null; // the task list's own planner is for new ideas
    const chip = (label, run) => h('button.chip', { type: 'button', on: { click: run } }, label);
    const send = text => () => { if (!this.ctl) { this.input.value = text; this.send(); } };
    return h('div.cp-quick', chip('Plan my day', send('Plan my day')), chip('What’s overdue', send('What is overdue?')),
      chip('Add task', () => { this.input.value = 'Add a task to '; autosize(this.input, 160); this.focus(); }));
  }

  /** Pick a task (or the whole list) out of a reply and carry it to a section. */
  grab(e) {
    const from = e.button === 0 && e.target.closest?.('[data-drag]'), msg = from && from.closest('.cp-msg');
    if (!msg) return;
    const all = parseTasks(msg.dataset.reply), tasks = from.dataset.drag === 'all' ? all : all.slice(Number(from.dataset.drag), Number(from.dataset.drag) + 1);
    if (!tasks.length) return;
    e.preventDefault();
    const x = e.clientX, y = e.clientY, boxes = from.dataset.drag === 'all' ? [...msg.querySelectorAll('li')] : [from];
    let ghost = null;
    const move = m => {
      if (!ghost) {
        if (Math.hypot(m.clientX - x, m.clientY - y) < 5) return;
        ghost = carry({ pieces: boxes.map(b => [b]), x, y }); play('lift');
      }
      ghost.move(m.clientX, m.clientY);
      this.tasksTarget?.()?.over(m.clientX, m.clientY);
    };
    const end = u => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      if (!ghost) return;
      const to = this.tasksTarget?.(), landed = u.type === 'pointerup' && !this.el.contains(document.elementFromPoint(u.clientX, u.clientY)) && !!to?.drop(tasks, u.clientX, u.clientY);
      to?.over(-1, -1);
      if (landed) { ghost.remove(); play('drop'); }
      else { ghost.drop(0, 0); if (!to) toast('Open a task list to drop these into.'); }
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }

  /** What is kept of this chat: the words on screen and the model's copy of the talk. */
  serialise() {
    return { voice: this.voice.id, messages: this.messages, history: this.history, sentDoc: this.sentDoc, canvas: this.thread.canvas, last: this.thread.last };
  }
  restore(data) {
    this.voice = this.voiceList.find(v => v.id === (data.voice?.id || data.voice)) || this.voiceList[0]; this.paintVoices();
    if (data.canvas && data.last) { this.thread.canvas = data.canvas; this.thread.last = data.last; this.sentDoc = data.sentDoc || null; }
    this.history = data.history || []; this.messages = data.messages || [];
    for (const m of this.messages) {
      const { msg, body } = this.add(m.role, m.text);
      if (m.looked) this.showLooked(msg, m.looked);
      if (m.proposal) this.showCard(msg, body, m);
      else if (m.role === 'ai') { msg.dataset.reply = m.text; body.innerHTML = replyHtml(m.text, m.tasks); msg.append(this.actions(m.text, m.excerpt, m.tasks)); }
    }
  }

  actions(reply, excerpt, asTasks) {
    const tasks = asTasks || hasTaskMark(reply) ? parseTasks(reply) : [];
    const insert = () => { const to = this.tasksTarget?.(); if (to) to.insert(tasks); else toast('Open a task list to add these.'); };
    return h('div.cp-actions',
      tasks.length ? h('button.btn.sm.primary', { type: 'button', on: { click: insert } }, `Insert ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`)
        : this.onInsert ? h('button.btn.sm', { type: 'button', on: { click: () => this.onInsert(reply) } }, 'Insert below') : null,
      this.onReplace && excerpt && !tasks.length ? h('button.btn.sm', { type: 'button', on: { click: () => this.onReplace(reply, excerpt) } }, 'Replace selection') : null,
      h('button.btn.sm', { type: 'button', on: { click: () => navigator.clipboard.writeText(tasks.length ? taskLines(tasks) : reply).then(() => toast('Copied')) } }, 'Copy'));
  }

  paintVoices() { [...this.voices.children].forEach((b, i) => b.classList.toggle('on', this.voiceList[i] === this.voice)); }
  focus() { this.input.focus(); }

  setExcerpt(text) {
    this.excerpt = String(text || '').trim();
    this.quote.hidden = !this.excerpt;
    this.quote.replaceChildren(...(this.excerpt ? [h('span.cp-q', this.excerpt.length > 220 ? `${this.excerpt.slice(0, 220)}…` : this.excerpt),
      h('button', { type: 'button', title: 'Stop quoting', 'aria-label': 'Stop quoting', html: icon('x', 14), on: { click: () => this.setExcerpt('') } })] : []));
    this.input.placeholder = this.excerpt ? 'Ask about it, or Send' : (this.placeholder || 'Ask about this page…  (Enter sends)');
  }

  add(role, text) {
    const body = h('div.cp-body', { html: role === 'ai' ? markdown(text) : '' });
    if (role !== 'ai') body.textContent = text;
    const msg = h('div.cp-msg.' + role, body);
    this.log.querySelector('.cp-hint')?.remove();
    this.log.append(msg); this.log.scrollTop = this.log.scrollHeight;
    return { msg, body };
  }

  /** Something the chat would add: nothing is saved until Add is pressed. Where and when can still be changed. */
  showCard(msg, body, m) {
    const p = m.proposal;
    const day = d => new Date(`${d}T00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const add = h('button.btn.sm.primary', { type: 'button' }, 'Add'), no = m.asked ? h('button.btn.sm', { type: 'button' }, 'Just answer') : null;
    const foot = h('div.cp-actions', add, no), card = h('div.cp-card');
    const pill = (label, title, run) => h('button.cp-pill', { type: 'button', title, disabled: !!m.added, on: { click: run } }, label);
    const changed = () => { paint(); this.onChange?.(); };
    let month = null; // the month to pick another day from, while it is open
    const paint = () => {
      const blocks = p.kind === 'plan';
      const head = blocks ? h('div.cp-card__h', 'For your calendar')
        : h('div.cp-card__h', p.kind === 'event' ? `Calendar${p.repeat ? `, repeats ${p.repeat === 'weekdays' ? 'on weekdays' : p.repeat}` : ''}` : h('span', p.kind === 'card' ? 'Card for ' : p.names.length === 1 ? 'Task for ' : `${p.names.length} tasks for `,
          pill(p.where, p.kind === 'card' ? 'Choose another board' : 'Choose another list', async e => {
            const anchor = e.currentTarget, places = await placesFor(p.kind);
            if (places.length) menu(anchor, places.map(x => ({ label: x.fileId === p.fileId ? `${x.where} ✓` : x.where, run: () => { Object.assign(p, x); changed(); } })));
          })));
      const rows = blocks
        ? p.blocks.map(x => h('button.cp-block', { type: 'button', 'aria-pressed': String(x.on), disabled: !!m.added, on: { click: () => { x.on = !x.on; changed(); } } }, h('i'), h('span', `${x.start} to ${x.end}`), h('b', x.title)))
        : (p.names || [p.title || p.text]).map(t => h('b', t));
      const when = p.kind === 'card' ? null : h('div.cp-when',
        pill(p.date ? day(p.date) : 'Add a date', 'Choose the day', () => { month = month ? null : createMonth({ month: p.date ? new Date(`${p.date}T00:00`) : new Date(), marks: () => ({ tag: p.date }), onPick: d => { p.date = d; month = null; changed(); } }); paint(); }),
        !blocks && (p.allDay || p.time || p.start) && h('span', p.allDay ? 'all day' : p.kind === 'event' ? `${p.start} to ${p.end}` : p.time),
        p.kind === 'task' && p.date && !m.added && pill('No date', 'Leave the date off', () => { delete p.date; month = null; changed(); }));
      card.replaceChildren(head, ...rows, ...(when ? [when] : []), ...(month ? [month.el] : []));
      if (blocks) { const n = p.blocks.filter(x => x.on).length; add.textContent = `Add ${n} to calendar`; add.disabled = !n; }
      if (m.added) foot.replaceChildren(h('span.cp-added', m.added));
    };
    add.addEventListener('click', async () => {
      add.disabled = true; if (no) no.disabled = true;
      try { m.added = await apply(p); month = null; play('success'); changed(); }
      catch (e) { add.disabled = false; if (no) no.disabled = false; toast(`Couldn’t add it: ${e.message}`); }
    });
    no?.addEventListener('click', () => {
      if (this.ctl) return;
      msg.remove(); this.messages.splice(this.messages.indexOf(m), 1);
      this.input.value = m.asked; this.send('', true);
    });
    paint();
    body.replaceChildren(...(m.text ? [h('div', { html: markdown(m.text) })] : []), card, foot);
  }

  /** Answers the app works out itself: what it can do, what it can't, and the day or week ahead. */
  async ownReply(want) {
    if (want.say) return { text: SAY[want.say] };
    const box = toolbox(), now = new Date(), from = localDay(now);
    const [tasks, events] = await Promise.all([box.run('list_tasks', { when: 'open' }), box.run('list_events', { from, to: addDays(now, 7) })]).then(r => r.map(x => JSON.parse(x)));
    if (tasks.error || events.error) throw new Error(tasks.error || events.error);
    if (want.day === 'week') return { text: weekAhead(tasks.tasks, events.events, now) };
    const plan = planDay(tasks.tasks, events.events, now);
    return { text: plan.text, proposal: plan.blocks.length ? { kind: 'plan', date: plan.date, blocks: plan.blocks } : undefined };
  }

  /** What was looked up for a reply, listed above it. */
  showLooked(msg, looked) {
    let box = msg.querySelector('.cp-looked');
    if (!box) msg.prepend(box = h('div.cp-looked'));
    box.replaceChildren(...looked.map(t => h('div', t)));
  }

  /** A question that came from somewhere else (a "/" line in the page). `near` is what was written just above it. */
  ask(question, { near = '' } = {}) {
    if (this.ctl) return false;
    this.input.value = question;
    this.send(near);
    return true;
  }

  async send(near = '', justAnswer = false) {
    if (!nearMatters(this.input.value, this.history.length)) near = ''; // or "those two" gets read as the page, not our talk
    if (this.ctl) return;
    const asked = this.input.value.trim(), excerpt = this.excerpt;
    if (asked) play('send');
    if (!asked && !excerpt) return;
    const question = asked || 'What do you think of this? Give me your honest take.';
    const parts = [], kind = this.kind?.(), asTasks = kind === 'tasks', standing = instructionsFor(kind);
    // (the standing instructions go as the system prompt, not inside your message)
    if (this.voice.style) parts.push(this.voice.style);
    const doc = this.getDoc?.() || ''; // sent again whenever it has changed since the model last saw it
    if (doc.trim() && doc !== this.sentDoc) { // only the newest copy stays in the conversation, or they pile up
      this.thread.forget('open file', '[an earlier version of the open file was here]');
      parts.push(`<<open file>>\nThe whole file I have open, as it is now (for context):\n${doc.length > 24000 ? `${doc.slice(0, 24000)}\n[cut here]` : doc}\n<<end of open file>>`);
    }
    if (near) parts.push(`I asked this right after writing:\n"""\n${near}\n"""`);
    parts.push(question);
    this.input.value = ''; autosize(this.input, 160);
    this.history.push({ who: 'me', text: (excerpt ? excerpt + '\n' : '') + question }); // voice and page are counted on their own
    this.meter.update();
    const shown = (excerpt ? `“${excerpt.slice(0, 120)}${excerpt.length > 120 ? '…' : ''}”\n\n` : '') + question;
    this.add('me', shown); this.messages.push({ role: 'me', text: shown });
    const { msg, body } = this.add('ai', '…');
    const looked = [];
    this.ctl = new AbortController(); this.sendBtn.textContent = 'Stop'; msg.classList.add('busy');
    this.onChange?.();
    const want = justAnswer ? null : intent(question);
    if (want?.say || want?.day) { // worked out by the app: exact, and no wait for the model
      try {
        const m = { role: 'ai', ...await this.ownReply(want) };
        this.messages.push(m); this.history.push({ who: 'ai', text: m.text });
        msg.classList.remove('busy');
        if (m.proposal) this.showCard(msg, body, m);
        else { msg.dataset.reply = m.text; body.innerHTML = markdown(m.text); msg.append(this.actions(m.text)); }
        play('receive');
      } catch (e) { msg.classList.remove('busy'); msg.classList.add('err'); body.textContent = e.message || 'Something went wrong.'; }
      this.ctl = null; this.sendBtn.textContent = 'Send'; this.log.scrollTop = this.log.scrollHeight;
      this.onChange?.();
      return;
    }
    if (want?.add) { // a card to accept, with no reply to wait for
      try {
        const raw = await wording(this.host, ADD_TOOLS[want.add], question, { turns: this.history.slice(0, -1), signal: this.ctl.signal });
        const made = !this.ctl.signal.aborted && proposal(want.add, raw, question);
        if (made) {
          const m = { role: 'ai', text: '', asked: question, proposal: await placeFor(made, question) };
          this.messages.push(m); this.history.push({ who: 'ai', text: `Proposed to add: ${(m.proposal.names || [m.proposal.title || m.proposal.text]).join(', ')}` });
          msg.classList.remove('busy'); this.showCard(msg, body, m); play('receive');
          this.ctl = null; this.sendBtn.textContent = 'Send'; this.log.scrollTop = this.log.scrollHeight;
          this.onChange?.();
          return;
        }
      } catch { /* answered in words instead */ }
    }
    const say = typer(body, t => replyHtml(t, asTasks), () => { this.log.scrollTop = this.log.scrollHeight; });
    let got = ''; // what has arrived, kept if Stop is pressed
    try {
      // first, anything of the user's own that the answer needs (web/ai-tools.js)
      const found = want?.look ? await lookUp(toolbox(), want, label => { looked.push(label); this.showLooked(msg, looked); BLEEPS.born(); }).catch(() => '') : '';
      if (this.ctl.signal.aborted) throw new Error('Stopped.');
      if (found) {
        this.thread.forget('looked up', '[an earlier lookup was here]');
        parts.splice(-1, 0, `<<looked up>>\nLooked up in my own files for this question. Answer from it, and say so if it doesn't hold the answer:\n${found}\n<<end of looked up>>`);
      }
      const reply = await this.thread.ask(parts.join('\n\n'), { excerpt, signal: this.ctl.signal, thinking: this.thinking?.(), instructions: [LIMITS, standing].filter(Boolean).join('\n\n'), onUpdate: t => say.feed(got = t) });
      this.sentDoc = doc;
      await say.finish(reply); msg.classList.remove('busy'); play('receive');
      this.history.push({ who: 'ai', text: reply }); this.meter.update();
      this.messages.push({ role: 'ai', text: reply, excerpt, tasks: asTasks || undefined, looked: looked.length ? looked : undefined });
      msg.dataset.reply = reply; msg.append(this.actions(reply, excerpt, asTasks));
    } catch (e) {
      say.stop(); msg.classList.remove('busy');
      if (this.ctl?.signal.aborted && got) { // stopped part way: what was written stays
        body.innerHTML = replyHtml(got, asTasks); msg.dataset.reply = got; msg.append(this.actions(got, excerpt, asTasks));
        this.history.push({ who: 'ai', text: got }); this.messages.push({ role: 'ai', text: got, excerpt, tasks: asTasks || undefined }); this.meter.update();
      } else { msg.classList.add('err'); body.textContent = e.message || 'Something went wrong.'; }
    } finally {
      this.ctl = null; this.sendBtn.textContent = 'Send'; this.log.scrollTop = this.log.scrollHeight;
      if (!this.gone) this.onChange?.();
    }
  }

  destroy() { this.gone = true; this.ctl?.abort(); this.meter.destroy(); this.el.remove(); }
}
