// The side panel's chats: several conversations with the model beside one page, each with its own chatbot (voice) and
// memory. A tab per chat; new, minimise and delete. They are kept on this device, per page.
import { h, icon } from './ui.js';
import { ChatPanel } from './doc-chat.js';
import { DOC_VOICES } from './aichat.js';
import { chatName, loadChats, saveChats } from './chat-model.js';

/** opts: { host, dock, screen, pageId, panel (ChatPanel options), beforeOpen(), onLayout() } */
export function createChatDock({ host, dock, screen, pageId, panel, beforeOpen, onLayout }) {
  const saved = loadChats(localStorage, pageId);
  let chats = [], active = 0, shown = false, menu = false, asking = null; // asking = the tab whose × was pressed once
  const voiceOf = c => c.voice?.name || 'Model';

  const tabs = h('div.cd-tabs', { role: 'tablist' });
  const list = h('div.cd-menu', { hidden: true, role: 'menu' }, h('span.cd-label', 'New chat with'),
    DOC_VOICES.map(v => h('button', { type: 'button', role: 'menuitem', on: { click: () => add(v.id) } }, h('b', v.name), h('span', v.style ? v.style.replace(/^Answer as an? /, '').replace(/:.*/, '') : 'no set style'))));
  const addBtn = h('button.icon-btn', { type: 'button', title: 'New chat', 'aria-label': 'New chat', 'aria-expanded': 'false', on: { click: () => setMenu(!menu) } }, '+');
  const body = h('div.cd-body');
  const el = h('section.cd', { 'aria-label': 'Chats' },
    h('div.cd-head', tabs, addBtn, h('button.icon-btn', { type: 'button', title: 'Minimise (your chats are kept)', 'aria-label': 'Minimise', on: { click: () => minimise() } }, '–'), list),
    body);
  const pill = h('button.cd-pill', { type: 'button', hidden: true, on: { click: () => open() } });
  const button = h('button.btn.sm.sg-toggle', { type: 'button', 'aria-pressed': 'false', title: 'Chat with the model beside this page', on: { click: () => (shown ? minimise() : open()) } },
    h('span', { html: icon('sparkles', 14) }), h('span', 'Chat'), h('i.sg-led'));
  screen.append(pill);

  function setMenu(on) { menu = on; list.hidden = !on; addBtn.setAttribute('aria-expanded', String(on)); }

  function make(data = {}) {
    const chat = new ChatPanel({ ...panel, host, placeholder: 'Ask about this page…', side: 'right', saved: data, onChange: () => { paint(); save(); } });
    chats.push(chat);
    return chat;
  }
  function add(voiceId = 'model') {
    setMenu(false);
    make({ voice: voiceId });
    active = chats.length - 1; paint(); save(); chats[active].focus();
  }
  function select(i) { active = i; asking = null; setMenu(false); paint(); save(); chats[active].focus(); }
  function remove(i) {
    const chat = chats[i];
    if (chat.messages.length && asking !== chat) { asking = chat; return paint(); } // a talk is only deleted on the second press
    asking = null; chat.destroy(); chats.splice(i, 1);
    if (i < active || active >= chats.length) active = Math.max(0, active - 1);
    if (!chats.length) { hide(); pill.hidden = true; }
    else paint();
    save();
  }

  function paint() {
    tabs.replaceChildren(...chats.map((c, i) => h('span.cd-tab', { 'data-on': String(i === active), 'data-busy': String(!!c.ctl) },
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(i === active), title: `${voiceOf(c)} · ${chatName(c.messages, voiceOf(c))}`, on: { click: () => select(i) } }, chatName(c.messages, voiceOf(c))),
      h('button.cd-x' + (asking === c ? '.sure' : ''), { type: 'button', 'aria-label': asking === c ? 'Press again to delete this chat' : 'Delete chat', title: asking === c ? 'Press again to delete' : 'Delete chat', on: { click: () => remove(i) } }, asking === c ? 'Delete?' : '×'))));
    const current = chats[active];
    if (current && body.firstChild !== current.el) body.replaceChildren(current.el);
    pill.replaceChildren(h('span', { html: icon('sparkles', 14) }), h('span', chats.length === 1 ? '1 chat' : `${chats.length} chats`));
    pill.dataset.busy = String(chats.some(c => c.ctl));
    button.setAttribute('aria-pressed', String(shown));
  }

  const save = () => saveChats(localStorage, pageId, { chats: chats.map(c => c.serialise()), active, min: !shown });

  function hide() {
    if (!shown) return;
    shown = false; asking = null; setMenu(false); el.remove(); dock.hidden = true; screen.classList.remove('chat-open');
    pill.hidden = !chats.length; button.setAttribute('aria-pressed', 'false'); onLayout();
  }
  function minimise() { hide(); paint(); if (chats.length) save(); }
  /** Show the panel, starting a chat if there is none. Returns the chat in front. */
  function open() {
    if (!chats.length) { make({ voice: 'model' }); active = 0; }
    if (!shown) {
      beforeOpen();
      shown = true; dock.replaceChildren(el); dock.hidden = false; screen.classList.add('chat-open'); pill.hidden = true; onLayout();
    }
    paint(); save();
    return chats[active];
  }

  saved.chats.forEach(make);
  active = Math.max(0, Math.min(saved.active, chats.length - 1));
  paint();
  pill.hidden = !chats.length; // they come back minimised: the page is what you opened it for

  return {
    button, open, minimise,
    get isOpen() { return shown; },
    destroy() { chats.forEach(c => c.destroy()); chats = []; pill.remove(); el.remove(); },
  };
}
