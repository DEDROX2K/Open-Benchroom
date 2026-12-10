// Quick chat: the home input, and the small window (#/quick) that the hotkey opens.
const TITLE = 'Quick chat — Open Benchroom';

export default function register(host) {
  const { h, api, toast } = host;
  const svg = p => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;

  host.registerHomeSection({
    id: 'quick-chat', order: 20,
    render(el) {
      const ta = h('textarea', { rows: 1, placeholder: 'Ask something quickly. Opens a small chat window.' });
      const go = async () => {
        const text = ta.value.trim(); if (!text) return;
        ta.value = '';
        try { await api('/api/m/quick-chat/open', { method: 'POST', body: { text } }); }
        catch (e) { toast(`Quick chat didn’t open: ${e.message}`); ta.value = text; }
      };
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } });
      ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(200, ta.scrollHeight) + 'px'; });
      const hk = host.state.settings?.quickChatHotkey;
      el.append(h('h2', `Quick chat${hk && host.state.status?.platform === 'win32' ? ` · ${hk}` : ''}`),
        h('div.quick-input', ta, h('button.btn.primary', { on: { click: go } }, 'Ask')));
    },
  });

  host.registerScreen('quick', async root => {
    document.title = TITLE;
    let chat = null, pinned = true, busy = null;
    const titleEl = h('span.qt', 'Quick chat');
    const msgs = h('div.qbody');
    const ta = h('textarea', { placeholder: 'Message… (Enter to send)', rows: 1 });
    const pinBtn = h('button.icon-btn.on', { title: 'Keep on top', html: svg('<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>') });
    pinBtn.onclick = async () => { pinned = !pinned; pinBtn.classList.toggle('on', pinned); await api('/api/m/quick-chat/pin', { method: 'POST', body: { on: pinned } }).catch(() => {}); };
    const saveBtn = h('button.icon-btn', { title: 'Save…', html: svg('<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>') });
    saveBtn.onclick = () => {
      if (!chat) return toast('Nothing to save yet.');
      const { menu } = host.ui;
      menu(saveBtn, [
        { label: 'Keep (saved in quick/)', run: () => toast('Kept in today’s quick chats.') },
        { label: 'Send to canvas', run: async () => { const r = await api(`/api/m/quick-chat/chat/${chat.id}/save`, { method: 'POST', body: { to: 'canvas' } }); toast('Saved as a canvas.'); window.open(`/#/canvas/${r.canvasId}`, '_blank'); } },
        { label: 'Send to journal', disabled: !host.has('journal'), run: async () => { await api(`/api/m/quick-chat/chat/${chat.id}/save`, { method: 'POST', body: { to: 'journal' } }); toast('Added to today’s journal.'); } },
      ]);
    };
    const newBtn = h('button.icon-btn', { title: 'New chat', html: svg('<path d="M12 5v14M5 12h14"/>'), on: { click: () => { chat = null; titleEl.textContent = 'Quick chat'; msgs.replaceChildren(); ta.focus(); } } });
    const closeBtn = h('button.icon-btn', { title: 'Close', html: svg('<path d="M6 6l12 12M18 6L6 18"/>'), on: { click: () => window.close() } });

    const { markdown } = host.ui;
    const add = (m, cls = '') => {
      const el = h(`div.msg.${m.role === 'user' ? 'user' : 'model'}${cls}`);
      if (m.role !== 'user' && m.who && m.who !== 'Model') el.append(h('div.mw', m.who));
      const body = h('div', { html: markdown(m.text) });
      el.append(body);
      msgs.append(el); msgs.scrollTop = msgs.scrollHeight;
      return el;
    };

    const send = async () => {
      const text = ta.value.trim(); if (!text || busy) return;
      ta.value = ''; ta.style.height = 'auto';
      add({ role: 'user', text });
      const wait = h('div.msg.model', h('span.faint', 'Thinking…'));
      msgs.append(wait); msgs.scrollTop = msgs.scrollHeight;
      try {
        const r = await api('/api/m/quick-chat/send', { method: 'POST', body: { chatId: chat?.id, text } });
        chat = { id: r.chatId }; titleEl.textContent = r.title; document.title = `${TITLE}`;
        busy = { runId: r.runId, wait };
      } catch (e) { wait.remove(); add({ role: 'model', text: `Couldn’t send: ${e.message}` }, '.err'); }
    };
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
    ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; });

    const off = host.on('run.finished', async p => {
      if (!busy || p.runId !== busy.runId) return;
      const { wait } = busy; busy = null; wait.remove();
      if (p.status === 'error' || p.status === 'cancelled') {
        add({ role: 'model', text: p.error?.code === 'offline' ? 'LM Studio isn’t running. Start its server and load the model, then send again.' : `Didn’t finish: ${p.error?.message || p.status}` }, '.err');
        return;
      }
      const c = await api(`/api/m/quick-chat/chat/${chat.id}`).catch(() => null);
      const last = c?.messages?.[c.messages.length - 1];
      if (last && last.role === 'assistant') add(last);
    });

    root.append(h('div.quick', h('header.qhead', titleEl, newBtn, pinBtn, saveBtn, closeBtn), msgs, h('div.qcomp', ta)));
    const alive = () => api('/api/m/quick-chat/alive', { method: 'POST' }).catch(() => {});
    alive(); const timer = setInterval(alive, 4000);
    const p = await api('/api/m/quick-chat/pending').catch(() => ({}));
    pinned = p.pinned ?? true; pinBtn.classList.toggle('on', pinned);
    ta.focus();
    if (p.text) { ta.value = p.text; send(); }
    const onOpen = async () => { const q = await api('/api/m/quick-chat/pending').catch(() => ({})); if (q.text) { ta.value = q.text; send(); } ta.focus(); };
    const off2 = host.on('quick.open', onOpen);
    return () => { off(); off2(); clearInterval(timer); };
  });
}
