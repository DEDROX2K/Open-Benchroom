// The app's chats: several conversations with the model, each with its own chatbot (voice) and memory, in one small
// window that floats at the bottom right of every screen. Text you select anywhere is quoted into the chat in front.
// What the screen offers as context comes from its `.screen` element (`screen.chatCtx`, set by a page).
import { h, icon } from './ui.js';
import { build, away } from './game.js';
import { ChatPanel } from './doc-chat.js';
import { DOC_VOICES } from './aichat.js';
import { chatsKey, loadChats, saveChats } from './chat-model.js';

// the floating button's plate: a round drawn in square steps
const PLATE = '<svg class="cd-plate" width="36" height="36" preserveAspectRatio="none" viewBox="0 0 64 65" aria-hidden="true"><path d="M47.1641 6.05859C47.1641 7.16316 48.0595 8.05859 49.1641 8.05859H54.2314C55.336 8.05859 56.2314 8.95402 56.2314 10.0586V13.1309C56.2314 14.2354 57.1269 15.1309 58.2314 15.1309H61.9248C63.0294 15.1309 63.9248 16.0263 63.9248 17.1309V47.5244C63.9248 48.629 63.0294 49.5244 61.9248 49.5244H58.2314C57.1269 49.5244 56.2314 50.4198 56.2314 51.5244V54.5967C56.2314 55.7012 55.336 56.5967 54.2314 56.5967H49.1641C48.0595 56.5967 47.1641 57.4921 47.1641 58.5967V62.6553C47.1641 63.7598 46.2686 64.6553 45.1641 64.6553H18.7607C17.6562 64.6553 16.7607 63.7598 16.7607 62.6553V58.5967C16.7607 57.4921 15.8653 56.5967 14.7607 56.5967H9.69336C8.58879 56.5967 7.69336 55.7012 7.69336 54.5967V51.5244C7.69336 50.4198 6.79793 49.5244 5.69336 49.5244H2C0.895431 49.5244 0 48.629 0 47.5244V17.1309C0 16.0263 0.895431 15.1309 2 15.1309H5.69336C6.79793 15.1309 7.69336 14.2354 7.69336 13.1309V10.0586C7.69336 8.95402 8.58879 8.05859 9.69336 8.05859H14.7607C15.8653 8.05859 16.7607 7.16316 16.7607 6.05859V2C16.7607 0.89543 17.6562 0 18.7607 0H45.1641C46.2686 0 47.1641 0.895431 47.1641 2V6.05859Z"/></svg>';

let app = null;
/** The one chat of the app (none on phones: they can't reach the model). */
export const appChat = () => app;
export function installAppChat(host) { app ||= createChatDock(host); return app; }

const ID = 'app'; // where the chats are kept
function createChatDock(host) {
  const dock = h('div.app-chat', { hidden: true });
  document.body.append(dock);
  const here = () => [...document.querySelectorAll('#app > .view:not([hidden]) > *')].find(e => e.chatCtx) || [...document.querySelectorAll('#app > .view:not([hidden]) > .screen')].pop();
  const ctx = () => here()?.chatCtx || {};
  const panel = { tab: 'Chat', voiceList: [DOC_VOICES[0]], // one plain model, no characters 
    getDoc: () => ctx().getDoc?.() || '', thinking: () => ctx().thinking?.(), kind: () => ctx().kind, tasksTarget: () => ctx().tasks || null,
    onInsert: t => (ctx().onInsert ? ctx().onInsert(t) : toast('Open a page to insert this.')),
    onReplace: (t, excerpt) => (ctx().onReplace ? ctx().onReplace(t, excerpt) : toast('Open the page you quoted to replace it.')) };
  // chats used to be kept page by page: bring those into the one list, once
  if (!localStorage.getItem(chatsKey(ID))) {
    const old = Object.keys(localStorage).filter(k => k.startsWith(chatsKey('')));
    const chats = old.flatMap(k => loadChats(localStorage, k.slice(chatsKey('').length)).chats);
    if (chats.length) { saveChats(localStorage, ID, { chats, active: 0, min: true }); if (localStorage.getItem(chatsKey(ID))) old.forEach(k => localStorage.removeItem(k)); }
  }
  const saved = loadChats(localStorage, ID);
  let chats = [], shown = false, asking = null, closing = 0; // asking = the chat whose clear button was pressed once
  const older = saved.chats.filter((_, i) => i !== Math.max(0, Math.min(saved.active, saved.chats.length - 1)));
  
  // no header (user): one conversation, and a button that wipes it (pressed twice, as it can't be undone)
  const clear = h('button.cd-clear', { type: 'button', on: { click: () => wipe() } }, h('span', { html: icon('refresh', 14) }), h('span.cd-sure', 'Clear?'));
  const body = h('div.cd-body');
  const shut = h('button.cd-x2', { type: 'button', title: 'Close', 'aria-label': 'Close the chat', html: icon('x', 14), on: { click: () => minimise() } });
  const el = h('section.cd', { 'aria-label': 'Chat' }, h('div.cd-top', h('span', 'Chat'), clear, shut), body);
  const SIZE = 'benchroom.chatSize';
  const size = (w, hgt) => { dock.style.width = `${Math.max(280, Math.min(720, w))}px`; dock.style.height = `${Math.max(240, Math.min(innerHeight - 140, hgt))}px`; };
  const grips = ['top', 'left', 'corner'].map(side => h(`div.cd-size.${side}`, { 'aria-hidden': 'true', on: { pointerdown: e => {
    e.preventDefault(); const g = e.currentTarget, from = dock.getBoundingClientRect(), x = e.clientX, y = e.clientY;
    const move = m => size(from.width + (side === 'top' ? 0 : x - m.clientX), from.height + (side === 'left' ? 0 : y - m.clientY));
    const done = () => { g.removeEventListener('pointermove', move); localStorage.setItem(SIZE, JSON.stringify([parseInt(dock.style.width, 10) || from.width, parseInt(dock.style.height, 10) || from.height])); };
    g.setPointerCapture(e.pointerId); g.addEventListener('pointermove', move); g.addEventListener('lostpointercapture', done, { once: true });
  } } }));
  try { const kept = JSON.parse(localStorage.getItem(SIZE)); if (kept) size(...kept); } catch { /* a size that no longer reads is dropped */ }
  // always there, bottom right: press to open the chats, press again to put them away
  const fab = h('button.cd-fab', { type: 'button', 'data-ai': '', title: 'Chat with the model', 'aria-label': 'Chat with the model', 'aria-expanded': 'false', html: PLATE, on: { pointerdown: e => e.preventDefault(), click: () => (shown ? minimise() : open()) } });
  document.body.append(fab);
  const face = on => { fab.querySelector('.ic:not(.cd-plate)')?.remove(); fab.insertAdjacentHTML('beforeend', icon(on ? 'chevron-down' : 'ai-bubble', 14)); };
  face(false);
  // a side panel (Inspector, AI review) has the right edge: step in beside it
  const place = () => {
    const screen = here(), side = screen?.querySelector('.pg-dock:not([hidden])');
    if (screen) [screen, ...screen.children].forEach(x => ro.observe(x)); // a scrollbar comes and goes with the content
    if (side) ro.observe(side);
    // only a scrollbar that is showing pushes them in: an empty gutter would leave the right gap wider than the bottom one
    const sides = screen && getComputedStyle(screen).scrollbarGutter.includes('both') ? 2 : 1;
    const bar = screen && screen.scrollHeight > screen.clientHeight ? (screen.offsetWidth - screen.clientWidth) / sides : 0, w = side?.getBoundingClientRect().width;
    document.body.style.setProperty('--chat-right', `${w ? Math.round(w) + 24 : 16 + bar}px`);
  };
  const ro = new ResizeObserver(place);
  new MutationObserver(place).observe(document.querySelector('#app'), { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  host.on('routed', place); place();

  function make(data = {}) {
    const chat = new ChatPanel({ ...panel, host, placeholder: 'Send…', side: 'right', saved: data, onChange: () => { paint(); save(); } });
    chats.push(chat);
    return chat;
  }
  function wipe() {
    if (asking !== chats[0]) { asking = chats[0]; return paint(); }
    asking = null; chats[0].destroy(); chats = []; make(); paint(); save(); chats[0].focus();
  }
  function paint() {
    const front = chats[0];
    if (front && body.firstChild !== front.el) body.replaceChildren(front.el);
    const sure = !!asking && asking === front, words = sure ? 'Press again to clear this chat' : 'Clear the chat';
    clear.hidden = !front?.messages.length; clear.classList.toggle('sure', sure); clear.title = words; clear.setAttribute('aria-label', words);
    fab.dataset.busy = String(!!front?.ctl);
    fab.setAttribute('aria-expanded', String(shown));
  }

  // older conversations stay stored, though only the one in front is shown
  const save = () => saveChats(localStorage, ID, { chats: [...chats.map(c => c.serialise()), ...older], active: 0, min: !shown });

  function hide() {
    if (!shown) return;
    shown = false; asking = null; dock.inert = true;
    const turn = ++closing;
    away([['wipe', [el]]]).then(back => { if (turn !== closing) return back(); el.remove(); dock.hidden = true; dock.inert = false; back(); });
    fab.setAttribute('aria-expanded', 'false'); face(false);
  }
  function minimise() { asking = null; hide(); paint(); if (chats.length) save(); }
  /** Show the panel, starting a chat if there is none. Returns the chat in front. */
  function open() {
    if (!chats.length) make();
    if (!shown) {
      shown = true; closing++; dock.inert = false;
      dock.replaceChildren(el, ...grips); dock.hidden = false; face(true); place();
      // the window opens from its middle, then what is in it, one after another
      build([el]); build([el.querySelector('.cd-top'), chats[0].log, chats[0].input.parentElement], 160);
      take();
    }
    paint(); save();
    return chats[0];
  }

  if (saved.chats.length) make(saved.chats[Math.max(0, Math.min(saved.active, saved.chats.length - 1))]);
  paint();
  // they come back minimised: the page is what you opened it for

  // ---------- what you select, anywhere outside the chat, is quoted into the chat in front ----------
  let from = document; // the root of the last click: a shadow root (the task list) has its own selection
  function selectionOf() {
    let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    if (a && dock.contains(a)) return '';
    if (/^(TEXTAREA|INPUT)$/.test(a?.tagName || '') && a.type !== 'password' && a.selectionStart !== a.selectionEnd) return a.value.slice(a.selectionStart, a.selectionEnd).trim();
    const sel = from.getSelection?.() || getSelection();
    if (!sel || sel.isCollapsed || !sel.anchorNode || dock.contains(sel.anchorNode)) return '';
    return String(sel).trim();
  }
  // words you select win; else what is ticked or selected in the file (tasks, cards on a board)
  let picked = ''; // the quote that came from the file's own selection, so it goes when the selection does
  function take() {
    const words = selectionOf(), chat = chats[0]; if (!chat) return;
    if (words) { picked = ''; ctx().onQuote?.(); return chat.setExcerpt(words); }
    const own = String(ctx().selection?.() || '').trim();
    if (own) { picked = own; chat.setExcerpt(own); }
    else if (picked && chat.excerpt === picked) { picked = ''; chat.setExcerpt(''); }
  }
  function quote(e) {
    if (e.composedPath().includes(dock) || e.composedPath().includes(fab)) return;
    from = e.composedPath()[0]?.getRootNode?.() || document;
    setTimeout(() => { if (shown) take(); }, 30);
  }
  addEventListener('pointerup', quote); addEventListener('keyup', e => { if (e.shiftKey || e.key === 'Shift' || (e.ctrlKey && e.key.toLowerCase() === 'a')) quote(e); });

  return { open, minimise, get isOpen() { return shown; } };
}
