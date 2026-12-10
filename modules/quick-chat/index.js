// Quick chat: short chats outside any canvas. Each day's chats live in quick/YYYY-MM-DD.md.
// Replies go through the same pipeline as everything else, via the "quick" sink.
import crypto from 'node:crypto';

export const WINDOW_TITLE = 'Quick chat — Open Benchroom';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hhmm = iso => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

// ---------- file format ----------
// ## <title>
// <!-- chat q_<uuid> <createdAt ISO> -->
//
// **You** · 10:02
//
// text…
export function formatChats(date, chats) {
  const out = ['---', 'format: benchroom-quick', 'version: 1', `date: ${date}`, '---', ''];
  for (const c of chats) {
    out.push(`## ${c.title.replace(/\n/g, ' ')}`, `<!-- chat ${c.id} ${c.createdAt} -->`, '');
    for (const m of c.messages) out.push(`**${m.who}** · ${hhmm(m.at)}${m.role === 'assistant' ? ' ·model' : ''}`, `<!-- at ${m.at} -->`, '', m.text.trim(), '');
  }
  return out.join('\n');
}

export function parseChats(text) {
  const chats = [];
  // A chat starts only at a "## title" line followed by its chat marker, so "## " inside a message is just text.
  const src = String(text || '');
  const heads = [...src.matchAll(/^## (.*)\r?\n<!-- chat (q_[\w-]+) (\S+) -->/gm)];
  for (let i = 0; i < heads.length; i++) {
    const head = heads[i];
    const part = src.slice(head.index + 3, i + 1 < heads.length ? heads[i + 1].index : src.length);
    const chat = { id: head[2], title: head[1].trim(), createdAt: head[3], messages: [] };
    const re = /^\*\*(.+?)\*\* · \d\d:\d\d( ·model)?\r?\n<!-- at (\S+) -->\r?\n/gm;
    const marks = [...part.matchAll(re)];
    marks.forEach((m, i) => {
      const end = i + 1 < marks.length ? marks[i + 1].index : part.length;
      chat.messages.push({ who: m[1], role: m[2] ? 'assistant' : 'user', at: m[3], text: part.slice(m.index + m[0].length, end).trim() });
    });
    chats.push(chat);
  }
  return chats;
}

// ---------- state ----------
let api, pending = '', lastAlive = 0, pinned = true;
const days = new Map(); // date → chats[]

async function loadDay(date) {
  if (days.has(date)) return days.get(date);
  const rel = `quick/${date}.md`;
  const chats = api.storage.exists(rel) ? parseChats(await api.storage.readText(rel)) : [];
  days.set(date, chats);
  return chats;
}

async function findChat(id) {
  for (const chats of days.values()) { const c = chats.find(x => x.id === id); if (c) return c; }
  // Not in memory: look through recent days on disk.
  const files = (await api.storage.list('quick')).filter(n => DATE.test(n.slice(0, 10))).sort().reverse().slice(0, 60);
  for (const f of files) { const c = (await loadDay(f.slice(0, 10))).find(x => x.id === id); if (c) return c; }
  return null;
}

const dayOf = chat => localDay(new Date(chat.createdAt));
async function save(chat) { const d = dayOf(chat); await api.storage.writeText(`quick/${d}.md`, formatChats(d, await loadDay(d))); }

async function newChat(firstText) {
  const chat = { id: `q_${crypto.randomUUID()}`, title: firstText.split('\n')[0].slice(0, 60) || 'Quick chat', createdAt: new Date().toISOString(), messages: [] };
  (await loadDay(localDay())).push(chat);
  return chat;
}

function openWindow() {
  if (Date.now() - lastAlive < 8000) { api.desktop.helperCommand('focus', WINDOW_TITLE); api.events.emit('quick.open', {}); return 'focused'; }
  api.desktop.openWindow('/#/quick', { width: 420, height: 600 });
  if (pinned) api.desktop.helperCommand('topmost', WINDOW_TITLE);
  api.events.emit('quick.open', {});
  return 'opened';
}

// ---------- the pipeline sink ----------
const sink = {
  async resolve(ctx) {
    const chat = await findChat(ctx.request.chatId);
    if (!chat) throw new Error('That quick chat no longer exists.');
    ctx.chat = chat;
    return { chatId: chat.id, mode: 'quick', isPrivate: false, parentNode: null };
  },
  scopeRules: () => 'earlier messages of this quick chat',
  async scope(ctx) {
    const msgs = ctx.chat.messages.slice(0, -1); // the last one is the message being sent
    return { included: msgs.slice(-20).map((m, i) => ({ id: `${ctx.chat.id}#${i}`, role: m.role, who: m.who, text: m.text, reason: 'earlier in this chat' })), excluded: [] };
  },
  async write(ctx) {
    const who = ctx.target.voice?.name || 'Model';
    ctx.chat.messages.push({ who, role: 'assistant', at: new Date().toISOString(), text: ctx.text, voice: ctx.target.voice?.id || null });
    await save(ctx.chat);
    return { chatId: ctx.chat.id, index: ctx.chat.messages.length - 1 };
  },
};

export function init(a) {
  api = a;
  api.pipeline.registerSink('quick', sink);

  api.http.route('POST', 'open', async ({ body }) => { if (body?.text) pending = String(body.text); return { ok: true, window: openWindow() }; });
  api.http.route('GET', 'pending', async () => { const t = pending; pending = ''; return { text: t, pinned }; });
  api.http.route('POST', 'alive', async () => { lastAlive = Date.now(); return { ok: true }; });
  api.http.route('POST', 'pin', async ({ body }) => { pinned = !!body?.on; api.desktop.helperCommand(pinned ? 'topmost' : 'notopmost', WINDOW_TITLE); return { pinned }; });

  api.http.route('GET', 'chats', async ({ query }) => {
    const date = DATE.test(query.date || '') ? query.date : localDay();
    return (await loadDay(date)).map(c => ({ id: c.id, title: c.title, createdAt: c.createdAt, messages: c.messages.length }));
  });
  api.http.route('GET', 'chat/:id', async ({ params }) => {
    const c = await findChat(params.id);
    if (!c) throw Object.assign(new Error('No such chat'), { status: 404 });
    return c;
  });

  // Saves the user's message, then runs the pipeline. Answers with the run id straight away.
  api.http.route('POST', 'send', async ({ body }) => {
    const text = String(body?.text || '').trim();
    if (!text) throw Object.assign(new Error('Nothing to send'), { status: 400 });
    const chat = (body.chatId && await findChat(body.chatId)) || await newChat(text);
    chat.messages.push({ who: 'You', role: 'user', at: new Date().toISOString(), text });
    await save(chat);
    const runId = await new Promise((resolve, reject) => {
      api.gateway.run({ sink: 'quick', chatId: chat.id, text, voice: body.voice || null }, { dryRun: !!body.dryRun, step: !!body.step, onStart: resolve })
        .then(rec => resolve(rec?.runId ?? null)).catch(reject);
    });
    return { chatId: chat.id, runId, title: chat.title };
  });

  api.http.route('POST', 'chat/:id/save', async ({ params, body }) => {
    const c = await findChat(params.id);
    if (!c) throw Object.assign(new Error('No such chat'), { status: 404 });
    if (body?.to === 'journal') {
      const text = [`### Quick chat: ${c.title}`, ...c.messages.map(m => `**${m.who}:** ${m.text}`)].join('\n\n');
      await api.call('journal', 'appendToDay', { date: localDay(), text });
      return { ok: true, to: 'journal' };
    }
    if (body?.to === 'canvas') {
      // A straight chain: each message is a node under the previous one.
      const nodes = [], edges = [];
      let y = 0;
      c.messages.forEach((m, i) => {
        const id = `n_${crypto.randomUUID()}`;
        nodes.push({ id, type: m.role === 'assistant' ? 'reply' : 'prompt', x: 0, y, w: 360, h: 160, text: m.text, status: 'done', voiceName: m.role === 'assistant' && m.who !== 'Model' ? m.who : undefined });
        if (i) edges.push({ id: `e_${crypto.randomUUID()}`, from: nodes[i - 1].id, to: id, label: '', kind: 'reply' });
        y += 220;
      });
      const canvas = await api.canvas.create({ title: c.title, mode: 'free', nodes, edges });
      return { ok: true, to: 'canvas', canvasId: canvas.id };
    }
    return { ok: true, to: 'keep' }; // already saved in quick/
  });
}

export function start(a) {
  const startHotkey = () => a.desktop.startHotkey(a.appSettings().quickChatHotkey || 'Ctrl+Alt+Space', () => openWindow());
  startHotkey();
  a.events.on('settings.hotkey', startHotkey);
}

export const actions = {
  async listDay({ date }) {
    return (await loadDay(date)).map(c => ({ id: c.id, title: c.title, createdAt: c.createdAt, messages: c.messages.length }));
  },
};
