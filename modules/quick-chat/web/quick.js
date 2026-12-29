// Quick chat: the home input, and a panel on the right of the window. The global hotkey brings the
// app to the front and opens the panel. The panel lives outside the routed screen, so it stays open
// (with its chat) while you move between home, canvases and the journal.
import { play } from '/sound.js';
import { clip } from '/icon-life.js';
import { shapeSvg, hl, PALETTE } from '/shapes.js';

const WIDTH_KEY = 'benchroom.quickWidth';

export default function register(host) {
  const { h, api, toast } = host;
  const { icon, markdown, menu } = host.ui;

  // ---------- the panel (built on first open) ----------
  let panel = null, chat = null, busy = null;
  let msgs, ta, titleEl;

  const setWidth = w => document.body.style.setProperty('--qw', `${Math.round(Math.min(Math.max(w, 320), Math.max(320, innerWidth * 0.6)))}px`);
  setWidth(Number(localStorage.getItem(WIDTH_KEY)) || 400);

  const since = at => { const s = Math.max(0, Math.round((Date.now() - at) / 1000)); return s < 45 ? 'just now' : s < 3600 ? `${Math.round(s / 60)}min ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : new Date(at).toLocaleDateString(); };
  const secs = ms => { const s = Math.max(1, Math.round(ms / 1000)); return s < 60 ? `${s}sec` : `${Math.floor(s / 60)}min ${s % 60}sec`; };
  setInterval(() => panel?.querySelectorAll('[data-at]').forEach(el => { el.textContent = since(Number(el.dataset.at)); }), 30000);

  // You: a blue ring; the model: a red sparkle, as on the canvas.
  const avatar = m => m.role === 'user' ? h('span.qm-av', { html: shapeSvg('ring', PALETTE.blue, 15) }) : h('span.qm-av', { html: shapeSvg('sparkle', PALETTE.red, 15) });
  function add(m, cls = '') {
    const at = m.at ? Date.parse(m.at) : Date.now();
    const el = h(`div.qm.${m.role === 'user' ? 'user' : 'model'}${cls}`,
      h('div.qm-head', avatar(m), hl(m.role === 'user' ? 'You' : (m.who || 'Model'), m.role === 'user' ? PALETTE.blue : PALETTE.red), h('span.qm-time', { 'data-at': at }, since(at))),
      h('div.qm-text', { html: markdown(m.text) }));
    msgs.append(el); msgs.scrollTop = msgs.scrollHeight;
    return el;
  }

  function reset() { chat = null; busy = null; titleEl.textContent = 'Quick chat'; msgs.replaceChildren(h('div.qp-empty', 'Ask anything.')); ta.focus(); }

  async function send(textArg) {
    const text = (textArg ?? ta.value).trim(); if (!text || busy) return;
    play('send');
    ta.value = ''; ta.style.height = 'auto';
    msgs.querySelector('.qp-empty')?.remove();
    add({ role: 'user', text });
    // "Model thinking… 3sec", which becomes "Model answered in 12sec" above the reply.
    const started = Date.now();
    const note = h('span.qm-note', 'thinking…');
    const wait = h('div.qm-thread', h('span.qm-av', { html: shapeSvg('sparkle', PALETTE.red, 13) }), h('span.qm-who', 'Model'), h('span.qm-think', { html: clip('writing-ai', { size: 14, loop: true }) }), note);
    const tick = setInterval(() => { note.textContent = `thinking… ${secs(Date.now() - started)}`; }, 1000);
    msgs.append(wait); msgs.scrollTop = msgs.scrollHeight;
    try {
      const r = await api('/api/m/quick-chat/send', { method: 'POST', body: { chatId: chat?.id, text } });
      chat = { id: r.chatId }; titleEl.textContent = r.title;
      busy = { runId: r.runId, wait, note, tick, started };
    } catch (e) { clearInterval(tick); wait.remove(); add({ role: 'model', text: `Couldn’t send: ${e.message}` }, '.err'); }
  }

  host.on('run.finished', async p => {
    if (!busy || p.runId !== busy.runId) return;
    const { wait, note, tick, started } = busy; busy = null; clearInterval(tick);
    if (p.status === 'error' || p.status === 'cancelled') {
      wait.remove();
      add({ role: 'model', text: p.error?.code === 'offline' ? 'LM Studio isn’t running. Start its server and load the model, then send again.' : `Didn’t finish: ${p.error?.message || p.status}` }, '.err');
      return;
    }
    note.textContent = `answered in ${secs(Date.now() - started)}`; // wall time, whether or not the model was thinking
    const c = await api(`/api/m/quick-chat/chat/${chat.id}`).catch(() => null);
    const last = c?.messages?.[c.messages.length - 1];
    if (last && last.role === 'assistant') add(last);
  });

  function build() {
    titleEl = h('span.qp-title', 'Quick chat');
    msgs = h('div.qp-body');
    ta = h('textarea', { rows: 1, placeholder: 'Ask anything…', 'aria-label': 'Message' });
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
    ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(180, ta.scrollHeight) + 'px'; });

    const btn = (name, title, run) => h('button.qp-ghost', { title, 'aria-label': title, html: icon(name, 17), on: { click: run } });
    const saveBtn = btn('more', 'Save…', () => {
      if (!chat) return toast('Nothing to save yet.');
      menu(saveBtn, [
        { label: 'Keep (saved in quick/)', run: () => toast('Kept in today’s quick chats.') },
        { label: 'Send to board', run: async () => { const r = await api(`/api/m/quick-chat/chat/${chat.id}/save`, { method: 'POST', body: { to: 'canvas' } }); toast('Saved as a board.', { label: 'Open', run: () => host.navigate(`#/canvas/${r.canvasId}`) }); } },
        { label: 'Send to daily notes', disabled: !host.has('journal'), run: async () => { await api(`/api/m/quick-chat/chat/${chat.id}/save`, { method: 'POST', body: { to: 'journal' } }); host.emit('journal.changed', { date: 'today' }); toast('Added to today’s daily notes.'); } },
      ]);
    });

    // Drag the left edge to resize.
    const grip = h('div.qp-grip', { title: 'Drag to resize' });
    grip.addEventListener('pointerdown', e => {
      grip.setPointerCapture(e.pointerId); document.body.classList.add('qp-resizing');
      const move = ev => setWidth(innerWidth - ev.clientX);
      const up = () => { grip.removeEventListener('pointermove', move); document.body.classList.remove('qp-resizing'); localStorage.setItem(WIDTH_KEY, parseInt(getComputedStyle(document.body).getPropertyValue('--qw'))); };
      grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up, { once: true });
    });

    panel = h('aside.qpanel', { 'aria-label': 'Quick chat', hidden: true },
      grip,
      h('header.qp-head', titleEl, saveBtn, btn('x', 'Close (Esc)', close)),
      msgs,
      h('div.qp-comp',
        h('div.qp-box', ta,
          h('div.qp-actions',
            h('button.qp-send', { title: 'Send (Enter)', 'aria-label': 'Send', html: icon('up', 14), on: { click: () => send() } }),
            h('span.qp-sep'),
            h('button.qp-ghost', { title: 'New chat', 'aria-label': 'New chat', html: icon('chat-new', 19), on: { click: reset } })))));
    panel.addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('.menu')) { e.stopPropagation(); close(); } });
    document.body.append(panel);
    reset();
  }

  function open(text) {
    if (!panel) build();
    panel.hidden = false;
    void panel.offsetWidth; // lay out the hidden panel first so it slides in (rAF would stall in a background window)
    document.body.classList.add('quick-open');
    ta.focus();
    if (text) send(text);
  }
  function close() {
    if (!panel) return;
    document.body.classList.remove('quick-open');
    setTimeout(() => { if (!document.body.classList.contains('quick-open')) panel.hidden = true; }, 260);
  }
  host.openQuick = open;
  host.closeQuick = close;
  host.toggleQuick = () => (document.body.classList.contains('quick-open') ? close() : open());

  // From the hotkey (or another window): the server brings a window to the front; that one opens it.
  host.on('quick.open', p => {
    if (document.hasFocus()) return open(p.text);
    const onFocus = () => { clearTimeout(t); open(p.text); };
    const t = setTimeout(() => removeEventListener('focus', onFocus), 1000);
    addEventListener('focus', onFocus, { once: true });
  });

  // ---------- home input ----------
  host.registerHomeSection({
    id: 'quick-chat', order: 20,
    render(el) {
      const input = h('textarea', { rows: 1, placeholder: 'Ask something quickly. Opens a chat on the right.' });
      const go = () => { const text = input.value.trim(); if (!text) return; input.value = ''; open(text); };
      input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } });
      input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(200, input.scrollHeight) + 'px'; });
      const hk = host.state.settings?.quickChatHotkey;
      el.append(h('h2', 'Quick chat', hk && host.state.status?.platform === 'win32' ? h('kbd', { title: 'Global hotkey' }, hk) : null),
        h('div.quick-input', input, h('button.btn.primary', { on: { click: go } }, 'Ask')));
    },
  });

  // Old links to the separate quick chat window land here.
  host.registerScreen('quick', () => { host.navigate('#/'); open(); });
}
