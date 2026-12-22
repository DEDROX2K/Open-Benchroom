// What a page's chats are called and how they are kept (no DOM, so it can be tested).
export const chatsKey = pageId => `benchroom.chats.${pageId}`;

/** A tab's name: the first thing you asked, or the chatbot's name while it is empty. */
export function chatName(messages, voiceName) {
  const first = (messages || []).find(m => m.role === 'me')?.text.replace(/\s+/g, ' ').trim();
  if (!first) return voiceName;
  return first.length > 22 ? `${first.slice(0, 21).trimEnd()}…` : first;
}

export function loadChats(store, pageId) {
  try {
    const v = JSON.parse(store.getItem(chatsKey(pageId)));
    return Array.isArray(v?.chats) ? { chats: v.chats, active: v.active || 0, min: !!v.min } : { chats: [], active: 0, min: false };
  } catch { return { chats: [], active: 0, min: false }; }
}

/** Saved on this device only. If it no longer fits, the words are kept and the model's copy of the talk is dropped. */
export function saveChats(store, pageId, state) {
  const key = chatsKey(pageId);
  if (!state.chats.length) return store.removeItem(key);
  try { store.setItem(key, JSON.stringify(state)); }
  catch {
    try { store.setItem(key, JSON.stringify({ ...state, chats: state.chats.map(({ canvas, last, sentDoc, ...c }) => c) })); } catch { /* storage is full */ }
  }
}
