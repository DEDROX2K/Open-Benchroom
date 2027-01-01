// Canvas screen: an infinite canvas of nodes, curved edges and frames, the composer, and the
// right-side panel (Inspector). Every change goes to a store (stores.js) as ops: a Drive file for canvases made in
// the web app, or the local server for vault canvases. Changes made elsewhere (the pipeline) are merged in.
import { popSquares } from '../pop-squares.js';
import { api, h, icon, markdown, menu, toast, autosize, closeMenu, screenTitle } from '../ui.js';
import { newNode } from './canvas-ops.js';
import { arrive } from '../game.js';
import { promptDialog, confirmDialog } from '../dialog.js';
import { oneShot } from '../aichat.js';
import { topbar } from '../settings.js';
import { GraphView, GRAPH_Z } from './graph.js';
import { Minimap } from './minimap.js';
import { wheelMove } from '../canvas-input.js';
import { look, shapeSvg, hl, trace } from '../shapes.js';
import { ServerStore, DriveStore } from './stores.js';
import { radialSpot, linkPoints, HUB } from './layout.js';
import { play, tune } from '../sound.js';
import { selectionEvents } from '../textfx.js';
import { VOICES, voiceByName, LENGTHS, tweaksFor } from './voices.js';

import { art } from '../pixelart.js';
import { isPhone } from '../device.js';
import { usageText, prompts, savePrompt, memoryText } from '../prefs.js';
import { suggestTitle, suggestTags } from '../autotag.js';
import * as drive from '../drive.js';
import { mountWriter } from '../writer.js';
import { openTaskWindow } from './task-window.js';
import { openFileMenu, fileItems, dotsButton } from '../file-menu.js';
import { download } from '../page-tools.js';
import { outlineOf } from './outline.js';
import { createBoardFind } from './find.js';
import { cleanTitle, fileName } from '../files.js';
import { renderText, refresh as refreshText, editText, lastStyle } from './textnode.js';
import { ContextMeter } from '../context-meter.js';
import { BLEEPS } from '../bleeps.js';
import { clip } from '../icon-life.js';
import { mark } from '../typer.js';
import { pageSheets } from '../sheets.js';

const ZMIN = 0.1, ZMAX = 3;
const CARD_W = 520, MIN_W = 440, WIDE_W = 880, WIDE_AT = 700; // a long answer gets a double-width card with two columns
function fitW(n) { const t = (n.text || '').replace(/[#*_`>\-]/g, ''), longest = Math.max(0, ...t.split('\n').map(l => l.length)); return Math.max(MIN_W, Math.min(CARD_W, Math.round(longest * 9.6 + 40))); }
function isWide(n) { return REPLY_TYPES.has(n.type) && (n.text || '').length > WIDE_AT; }
const REPLY_TYPES = new Set(['reply', 'voiceReply', 'lensReply', 'summary', 'argument', 'rebuttal', 'judgeSummary', 'outcome', 'counter']);
const WHO = { prompt: 'You', note: 'Note', reply: 'Model', summary: 'Summary', voiceReply: 'Voice', lensReply: 'Lens', scene: 'Scene', argument: 'Argument',
  rebuttal: 'Rebuttal', choice: 'Choice', outcome: 'Outcome', claim: 'Claim', evidence: 'Evidence', counter: 'Counter', judgeSummary: 'Judge', matrixCell: 'Cell' };
const STATUS_TEXT = { queued: 'queued', streaming: 'writing…', error: 'error', cancelled: 'cancelled', idle: '' };
// Black or white text for a coloured header.
const onColor = c => { const m = /^#([0-9a-f]{6})$/i.exec(c || ''); if (!m) return '#fff'; const n = parseInt(m[1], 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150 ? '#111' : '#fff'; };
const newId = p => `${p}_${crypto.randomUUID()}`;

export async function renderCanvas(root, host, id) {
  const screen = new CanvasScreen(host, id, /^c_/.test(id) ? new ServerStore(id) : new DriveStore(id));
  await screen.mount(root);
  const cleanup = () => screen.destroy();
  cleanup.onShow = () => screen.onShow();
  cleanup.onHide = () => screen.onHide();
  cleanup.onPoll = () => screen.onPoll();
  return cleanup;
}

class CanvasScreen {
  constructor(host, id, store) {
    this.host = host; this.id = id; this.store = store;
    this.els = new Map(); this.sel = null; this.multi = new Set(); this.space = false; this.undo = [];
    this.offs = []; this.timers = {};
  }

  // ---------- setup ----------
  async mount(root) {
    const { canvas, readOnly } = await this.store.load();
    this.c = canvas; this.readOnly = readOnly;
    this.view = { x: canvas.view?.x ?? 0, y: canvas.view?.y ?? 0, z: canvas.view?.zoom ?? 1 };
    screenTitle('canvas', this.id, canvas.title);

    this.stage = h('div.cv-stage');
    this.world = h('div.cv-world');
    this.framesEl = h('div.cv-frames');
    this.edgesEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.edgesEl.setAttribute('class', 'cv-edges');
    this.nodesEl = h('div.cv-nodes');
    this.world.append(this.framesEl, this.edgesEl, this.nodesEl);
    const graphEl = h('canvas.cv-graph');
    this.stage.append(this.world, graphEl);

    this.el = h('div.cv', this.stage, this.buildTopbar(), this.buildComposer(), this.buildSelBar(), this.toolbar); // the writing box stays put; the board moves under it
    const mm = h('canvas.minimap');
    if (this.store.kind === 'drive' && this.host.state.serverless && !this.host.state.relay) this.el.append(h('div.cv-banner', 'AI isn’t connected. Open the Benchroom app on this computer (with LM Studio running) and it will connect when you send a message. Writing and arranging still work.'));
    if (!readOnly) { // the pages of this board, bottom right
      // a board's page is "Page n" until it is given a name of its own
      this.pager = pageSheets({ kind: 'board', name: i => { const t = this.c.pages?.[i]?.title || ''; return /^Page \d+$/.test(t) ? '' : t; }, rename: (i, name) => this.renamePage(i, name), count: () => this.c.pages?.length || 1, current: () => Math.max(0, this.c.pages?.findIndex(p => p.id === this.c.activePage) ?? 0),
        pick: i => this.turnPage({ op: 'switchPage', id: this.c.pages[i].id }), add: () => this.turnPage({ op: 'addPage' }), remove: i => this.removePage(i), surface: () => this.world.children });
      this.el.append(this.pager.el);
    }
    root.append(this.el);
    arrive(this.el);
    this.el.chatCtx = { kind: 'board', fileId: this.store.fileId,
      // a card the chat proposed and the user accepted: under everything else (web/ai-apply.js)
      addCard: text => { const all = this.c.nodes; return this.ops([{ op: 'addNode', node: newNode({ text, x: all.length ? Math.min(...all.map(n => n.x)) : 0, y: all.length ? Math.max(...all.map(n => n.y + (n.h || 120))) + 24 : 0 }) }]); },
      getDoc: () => this.c.nodes.filter(n => n.text).map(n => `[${n.type}] ${n.text}`).join('\n\n'),
      selection: () => (this.multi.size ? [...this.multi] : [this.sel]).map(id => this.node(id)?.text).filter(Boolean).join('\n\n') };

    this.graph = new GraphView(this, graphEl);
    this.minimap = new Minimap(this, mm);
    this.buildSide();
    this.finder = createBoardFind(this);
    this.bindInput();
    this.bindEvents();
    // Select text in an answer and a small "Reply to this" appears next to it; the reply then quotes what you selected.
    const onSel = e => this.showSelActions(e.detail), onDesel = () => this.hideSelActions();
    selectionEvents.addEventListener('textselect', onSel); selectionEvents.addEventListener('textdeselect', onDesel);
    this.offs.push(() => { selectionEvents.removeEventListener('textselect', onSel); selectionEvents.removeEventListener('textdeselect', onDesel); this.hideSelActions(); });
    const before = new Map(canvas.nodes.map(n => [n.id, n.w]));
    this.renderAll();
    if (!readOnly) this.makeRoom(before);
    // a text left empty (the page closed while it was being typed) is not kept
    const empty = readOnly ? [] : canvas.nodes.filter(n => n.type === 'text' && !n.text?.trim()).map(n => n.id);
    if (empty.length) this.remove(empty, true).then(() => this.undo.pop());
    if (!canvas.view || (canvas.view.x === 0 && canvas.view.y === 0 && canvas.nodes.length)) {
      this.fit(false);
      // never open so far out that the words can't be read: then show the top of the board at a readable size
      if (canvas.nodes.length && this.view.z < 0.75) { const n = canvas.nodes[0]; this.centerOn(n.x + n.w / 2, n.y + this.stage.clientHeight / 3, 0.75); }
    }
    else if (!canvas.nodes.length) this.centerOn(0, 0, Math.min(1, (this.visW() - 24) / HUB.w));
    if (innerWidth < 700) { // phone: open at reading size, on the newest thought (or on the chat box of an empty board)
      const n = canvas.nodes.length ? this.node(this.sel) || canvas.nodes[0] : null;
      if (n) this.centerOn(n.x + n.w / 2, n.y + (n.h || 120) / 2, Math.min(1, (this.visW() - 24) / n.w)); else this.centerOn(0, 0, 1);
    }
    this.selectDefault();
    this.applyView();
    this.updateCtx();
    if (!canvas.nodes.length) setTimeout(() => this.input.focus(), 480); // once it has arrived: a hidden box cannot take focus
  }

  // Switching tabs keeps the canvas alive in the background: it is measured again when it comes back, and saved when it leaves.
  // the same board changed somewhere else (not while a card is being dragged or written by the model)
  async onPoll() {
    if (this.c.nodes.some(n => n.status === 'queued' || n.status === 'streaming')) return;
    if (await this.store.changed?.()) await this.reload();
  }
  onShow() { this.applyView(); this.graph?.resize(); this.measureSoon(); }
  onHide() { this.flushView(); this.store.flush(); closeMenu(); }

  destroy() {
    for (const off of this.offs) off();
    for (const t of Object.values(this.timers)) clearTimeout(t);
    this.graph.destroy();
    this.finder.destroy();
    this.pager?.destroy();
    this.panel?.destroy?.(); this.meter?.destroy?.();
    this.flushView();
    this.store.detach();
    this.store.flush();
    closeMenu();
  }

  // ---------- pages ----------
  /** Open another page of the board (or make one): what is on screen is put away with its own view and undo. */
  async turnPage(op) {
    if (this.c.nodes.some(n => n.status === 'queued' || n.status === 'streaming')) { toast('The model is still writing on this page. Wait, or stop it first.'); return false; }
    document.activeElement?.blur?.();
    this.flushView();
    if (!await this.ops([op])) return false;
    this.store.lent = false; // the relay's copy is of the page we left; the next question lends it afresh
    this.stopFly(); this.hideSelActions(); this.hideHub();
    for (const el of this.els.values()) el.remove();
    this.els.clear(); this.undo = []; this.sel = null; this.multi.clear(); this.seen = null;
    const { canvas } = await this.store.load();
    this.c = canvas; this.view = { x: canvas.view?.x ?? 0, y: canvas.view?.y ?? 0, z: canvas.view?.zoom ?? 1 };
    this.renderAll();
    if (!canvas.nodes.length) this.centerOn(0, 0, Math.min(1, (this.visW() - 24) / HUB.w));
    else if (!canvas.view?.x && !canvas.view?.y) this.fit(false);
    this.selectDefault(); this.applyView(); this.renderTop(); this.updateCtx();
    this.pager.paint();
    return true;
  }
  async renamePage(i, name) {
    const page = this.c.pages?.[i], title = name || `Page ${i + 1}`;
    if (this.readOnly) return;
    // a board that has never had a second page has no list of them yet
    if (await this.ops([{ op: 'patchPage', id: page?.id, patch: { title } }])) {
      const p = this.c.pages?.[i];
      if (p) p.title = title; else { const { canvas } = await this.store.load(); this.c.pages = canvas.pages; this.c.activePage = canvas.activePage; }
      this.pager.paint();
    }
  }
  async removePage(i) {
    const pages = this.c.pages;
    if (!pages || pages.length < 2) return;
    const gone = pages[i], open = gone.id === this.c.activePage;
    const data = structuredClone(open ? { nodes: this.c.nodes, edges: this.c.edges, frames: this.c.frames, view: this.c.view } : gone.data);
    if (!await this.turnPage({ op: 'deletePage', id: gone.id })) return;
    toast('Page deleted', { label: 'Undo', run: () => this.turnPage({ op: 'addPage', id: gone.id, title: gone.title, at: i, data }) });
  }

  // ---------- chrome ----------
  buildTopbar() {
    // the saved thumb, after the name, for a moment; it sits over the bar, so nothing moves
    let gone = 0;
    const saidSaved = name => {
      clearTimeout(gone); name.parentNode.querySelector('.tb-saved')?.remove();
      const mark = h('span.tb-saved', { role: 'status', 'aria-label': 'Name saved', html: clip('saved-thumbs-up', { size: 14 }) });
      name.after(mark); play('done');
      gone = setTimeout(() => mark.remove(), 2400);
    };
    const h1 = h('div.title', { title: 'Click to rename', tabindex: 0 }, this.c.title);
    h1.onclick = () => {
      if (this.readOnly || h1.isContentEditable) return;
      h1.contentEditable = 'true'; h1.focus();
      document.getSelection().selectAllChildren(h1);
    };
    const finish = async save => {
      if (h1.contentEditable !== 'true') return;
      h1.contentEditable = 'false';
      const t = h1.textContent.trim().slice(0, 200);
      if (!save || !t || t === this.c.title) { h1.textContent = this.c.title; return; }
      this.c.title = t; h1.textContent = t; screenTitle('canvas', this.id, t);
      saidSaved(h1);
      await this.ops([{ op: 'patchCanvas', patch: { title: t } }]);
    };
    h1.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } if (e.key === 'Escape') finish(false); });
    h1.addEventListener('blur', () => finish(true));
    this.titleEl = h1;

    const modeName = id => { const m = this.host.modes.find(x => x.id === id); return m?.chip || m?.name || id; };
    this.modeChip = h('button.chip.mode-chip', { title: 'Mode: click to switch' }, modeName(this.c.mode));
    this.modeChip.onclick = () => this.modeMenu(this.modeChip);
    this.modeMenu = anchor => menu(anchor, [{ head: 'Mode' }, ...this.host.modes.map(m => ({
      label: m.name + (m.id === this.c.mode ? '  ✓' : ''), disabled: this.readOnly || m.id === this.c.mode,
      run: async () => { const from = this.c.mode; this.c.mode = m.id; this.modeChip.textContent = modeName(m.id); await this.ops([{ op: 'patchCanvas', patch: { mode: m.id }, from }]); },
    }))]);

    this.graphBtn = h('button.icon-btn', { title: 'Graph view (G)', html: icon('graph'), on: { click: () => this.toggleGraph() } });
    this.sideBtn = h('button.icon-btn', { title: 'Context and inspector', html: icon('inspector'), on: { click: () => this.toggleSide() } });
    const back = h('button.cv-back', { type: 'button', title: 'Home', 'aria-label': 'Home', html: icon('home', 16), on: { click: () => this.host.navigate('#/') } });
    // the tools sit next to the back button; the name is already on the tab, so it shows here only while it is being renamed
    return topbar(this.host,
      h('div.tb-left', back, h1,
        this.readOnly ? h('span.chip.readonly-badge', { title: 'Made by a newer version of Benchroom' }, 'read-only') : null,
        this.c.private ? h('span.chip', { title: 'Private board', html: icon('lock', 13) + '<span>private</span>' }) : null,
        this.modeChip),
      h('span.grow'),
      this.buildZoom(),
      h('div.tools',
        this.host.has('sound') ? h('span#sound-slot') : null,
        dotsButton(anchor => this.openMenu(anchor))));
  }

  async openMenu(anchor) {
    const ns = this.c.nodes, asked = ns.filter(n => n.type === 'prompt').length, answers = ns.filter(n => REPLY_TYPES.has(n.type)).length;
    const mode = this.host.modes.find(m => m.id === this.c.mode)?.name || this.c.mode;
    // the Drive file, for the star and Delete (boards kept by the desktop app have none)
    if (this.store.kind === 'drive') this.meta ||= await drive.getFile(this.store.fileId).catch(() => null);
    openFileMenu(anchor, [
      { head: `${asked} ${asked === 1 ? 'question' : 'questions'} · ${answers} ${answers === 1 ? 'answer' : 'answers'}` },
      { label: 'Find on board (Ctrl+F)', icon: 'search', run: () => this.finder.open() },
      !this.readOnly && { label: 'Rename', icon: 'edit', run: () => setTimeout(() => this.titleEl.click(), 0) },
      this.sideEl && !isPhone() && { label: 'Context and inspector (I)', icon: 'inspector', run: () => this.toggleSide() },
      !this.readOnly && { label: 'Add text (N)', icon: 'textbox', run: () => this.addNote() },
      '-', { head: 'View' },
      { label: 'Fit everything (F)', icon: 'fit', run: () => this.fit() },
      { label: 'Graph view (G)', icon: 'graph', run: () => this.toggleGraph() },
      !this.readOnly && !isPhone() && { label: `Mode: ${mode}`, icon: 'sparkles', run: () => this.modeMenu(anchor) },
      ...fileItems({
        host: this.host, kind: 'canvas', fileId: this.store.fileId, meta: this.meta, title: () => cleanTitle(this.c.title),
        duplicate: this.store.kind === 'drive' && (() => { const title = `${cleanTitle(this.c.title)} copy`; return drive.createFile(fileName(title, 'canvas'), { ...structuredClone(this.c), id: `c_${crypto.randomUUID().slice(0, 8)}`, title }); }),
        download: { label: 'Download as outline', run: () => download(fileName(this.c.title, 'md'), outlineOf(this.c)) },
        extra: [!this.readOnly && ns.length && { label: 'Erase and restart', icon: 'retry', danger: true, run: () => this.restart() }],
        stop: () => this.store.stop(), resume: () => this.store.resume(),
      }),
    ]);
  }

  // The board's tools: choose several cards, write on the board, zoom.
  buildToolbar() {
    const b = (label, ic, run, word) => h('button', { type: 'button', title: label, 'aria-label': label, html: icon(ic, 16) + (word ? `<span class="word">${word}</span>` : ''), on: { click: run } });
    this.pickBtn = b('Choose several cards', 'pointer', () => this.setPicking(!this.picking), 'Select');
    this.pickBtn.setAttribute('aria-pressed', 'false');
    return h('div.cv-toolbar', { role: 'toolbar', 'aria-label': 'Board tools' },
      this.readOnly ? null : this.pickBtn,
      this.readOnly ? null : b('Add text (N)', 'textbox', () => this.addNote(), 'Text'));
  }

  // Zoom, out of the way at the side: only the number until you point at it or press it.
  buildZoom() {
    const b = (label, ic, run, word) => h('button', { type: 'button', title: label, 'aria-label': label, html: ic ? icon(ic, 16) : word, on: { click: run } });
    const box = h('div.cv-zoom', { role: 'toolbar', 'aria-label': 'Zoom' });
    this.zoomLabel = h('button.z', { type: 'button', title: 'Zoom', 'aria-expanded': 'false', on: { click: () => this.zoomLabel.setAttribute('aria-expanded', String(box.classList.toggle('open'))) } }, '100%');
    box.append(b('Zoom out', 'minus', () => this.zoomAt(0.8)), this.zoomLabel, b('Zoom in', 'plus', () => this.zoomAt(1.25)), b('Back to 100%', null, () => this.zoomAt(1 / this.view.z), '1:1'), b('Fit everything (F)', 'fit', () => this.fit()));
    return box;
  }

  // Shown while several cards are chosen (or Select is on): what can be done with all of them.
  buildSelBar() {
    this.selCount = h('span.n', { role: 'status' });
    this.selSend = h('button.go', { type: 'button', html: icon('task', 16) + '<span>Send to tasks</span>', on: { click: () => this.tasksFromPicked() } });
    this.selDel = h('button.bad', { type: 'button', html: icon('trash', 16) + '<span>Delete</span>', on: { click: () => this.deleteMulti() } });
    this.selBarEl = h('div.cv-selbar', { hidden: true }, this.selCount, this.selSend, this.selDel,
      h('button', { type: 'button', title: 'Done', 'aria-label': 'Stop choosing', html: icon('x', 16), on: { click: () => { this.setPicking(false); this.pickMulti([]); } } }));
    return this.selBarEl;
  }
  paintSelBar() {
    if (!this.selBarEl) return;
    const n = this.multi.size, show = !this.readOnly && (this.picking || n > 1);
    this.selBarEl.hidden = !show;
    this.selCount.textContent = n ? `${n} ${n === 1 ? 'card' : 'cards'}` : 'Tap the cards you want';
    this.selSend.disabled = this.selDel.disabled = !n;
  }
  setPicking(on) {
    this.picking = on;
    this.pickBtn.setAttribute('aria-pressed', String(on));
    this.el.classList.toggle('picking', on);
    this.stage.classList.toggle('picking', on);
    if (on) { this.input.blur(); this.select(null); this.pickMulti([]); }
    else this.pickMulti([]);
  }
  tasksFromPicked() {
    const nodes = [...this.multi].map(id => this.node(id)).filter(n => n?.text?.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
    if (!nodes.length) { toast('Choose a card with words in it.'); return; }
    this.makeTask(nodes);
  }

  buildComposer() {
    this.active = [];                 // the voices that will answer (none = the plain model)
    this.len = 0; this.lenTouched = false;
    this.input = h('textarea', { rows: 1, placeholder: '', 'aria-label': 'Write to the board', disabled: this.readOnly, spellcheck: true });
    this.input.addEventListener('input', () => { this.growInput(); this.slashMenu(); this.meter?.update(); });
    this.input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.send({ inspect: e.ctrlKey || e.metaKey }); }
      if (e.key === 'Escape') { e.stopPropagation(); this.closeReply(); }
    });
    this.topRow = h('div.dock-who');
    this.pill = h('button.dock-pill', { type: 'button', title: 'Model', on: { click: () => this.host.navigate(this.host.state.serverless ? '#/settings' : '#/model') } });
    this.lenBox = h('div.dock-len', { role: 'group', 'aria-label': 'Answer length' }, LENGTHS.map((l, i) => h('button', { type: 'button', title: l.label, 'aria-label': l.label, 'aria-pressed': 'false', html: `<span>${['Short', 'Medium', 'Long'][i] || l.label}</span>`,
      on: { click: () => { this.len = i; this.lenTouched = true; this.paintLen(); this.input.focus(); } } })));
    // What the reply will carry: the thread above the node you are answering, your draft and the chosen voices.
    this.meter = new ContextMeter({ host: this.host, getDoc: () => '',
      getThread: () => { const out = []; for (let id = this.replyTarget()?.id, k = 0; id && k < 60; id = this.parentOf(id), k++) { const n = this.node(id); if (n?.text) out.unshift({ text: n.text, who: REPLY_TYPES.has(n.type) ? 'ai' : 'me' }); } const d = this.input.value.trim(); if (d) out.push({ text: d, who: 'me' }); return out; },
      getVoice: () => this.active.map(v => v.name).join(', '),
      getUsage: () => this.node(this.sel)?.generation?.usage || null, openSettings: () => this.host.navigate('#/settings') });
    this.toolbar = this.buildToolbar();
    this.dock = h('div.cv-dock', h('h2.dock-ask', 'What are you working out?'), this.topRow, this.input,
      h('div.dock-bar', isPhone() ? null : this.lenBox,
        h('button.dock-send', { type: 'button', title: isPhone() ? 'Add a card' : 'Enter sends, Shift+Enter makes a new line', disabled: this.readOnly, on: { click: () => this.send({}) } }, isPhone() ? 'Add' : 'Send')));
    this.renderTop(); this.paintLen();
    return this.dock;
  }

  /** The card the next message answers: the chosen one (a loose text or several at once answer nothing). */
  replyTarget() { const n = this.multi.size ? null : this.node(this.sel); return n && n.type !== 'text' ? n : null; }

  // The box grows with what you type, up to about a third of the window, then scrolls inside itself. Its width never changes.
  growInput() { autosize(this.input, Math.max(96, innerHeight * 0.32)); }

  paintLen() { [...this.lenBox.children].forEach((b, i) => { b.classList.toggle('on', i === this.len); b.setAttribute('aria-pressed', String(i === this.len)); }); }

  // The row above the text box: who you are replying to, the voices that will answer (each can be removed), and a + to add one.
  renderTop() {
    if (!this.topRow) return;
    this.meter?.update();
    const dark = c => { const m = /^#([0-9a-f]{6})$/i.exec(c || ''); if (!m) return true; const n = parseInt(m[1], 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 150; }; // dark chip: white x
    const chip = (name, color, font, shape, onRemove) => h('span.vchip' + (dark(color) ? '.dark' : ''), { style: { background: color } },
      h('span.vi', { html: shapeSvg(shape || 'ring', '#fff', 18) }), h('span.vn', name),
      onRemove ? h('button.vx', { type: 'button', title: `Remove ${name}`, 'aria-label': `Remove ${name}`, html: icon('x', 14), on: { click: onRemove } }) : null);
    const kids = [];
    const n = this.replyTarget();
    this.input.placeholder = this.readOnly ? 'This board is read-only.' : n ? 'Reply…' : isPhone() ? 'Write or paste anything…' : 'Write a question, or paste anything…';
    if (!this.lenTouched) this.len = n ? 1 : 0; // a first question gets a short answer, a reply a medium one
    this.paintLen();
    if (n) {
      const who = n.voiceName || n.lensName || WHO[n.type] || 'You', v = voiceByName(who), lk = this.look(n);
      kids.push(h('span.dock-reply', { html: icon('reply', 14) + '<span>Replying to</span>' }),
        chip(who, v?.color || lk.color, v?.font, v?.shape || lk.shape, () => this.closeReply()));
    }
    const replyingName = n ? (n.voiceName || n.lensName || WHO[n.type] || 'You') : null;
    for (const v of this.active.filter(x => x.name !== replyingName)) kids.push(chip(v.name, v.color, v.font, v.shape, () => { this.active = this.active.filter(x => x !== v); this.renderTop(); this.input.focus(); }));
    const plus = h('button.vplus', { type: 'button', title: 'Answer in the voice of…', 'aria-label': 'Add a voice', html: icon('plus', 14) + '<span>Voice</span>', on: { click: () => menu(plus, [{ head: 'Answer in the voice of' },
      ...VOICES.filter(v => !this.active.includes(v)).map(v => ({ label: v.name, run: () => { this.active.push(v); this.renderTop(); this.input.focus(); } }))]) } });
    if (!isPhone()) kids.push(plus);
    if (this.excerpt) kids.push(h('div.dock-quote', h('span', `“${this.excerpt.length > 160 ? this.excerpt.slice(0, 160) + '…' : this.excerpt}”`),
      h('button', { type: 'button', title: 'Reply without the quote', 'aria-label': 'Remove the quote', html: icon('x', 14), on: { click: () => { this.excerpt = ''; this.renderTop(); this.input.focus(); } } })));
    this.topRow.replaceChildren(...kids);
    this.el?.classList.toggle('replying', !!this.replying);
  }

  /** The writing box is only there while you are replying (an empty board keeps it, or there is nowhere to begin). */
  closeReply() { this.replying = false; this.excerpt = ''; this.input.blur(); this.renderTop(); }

  /** Where a new, unanswering thought goes: round the middle of what is on screen (layout.js keeps cards apart). */
  hubBox() { const r = this.stage.getBoundingClientRect(), c = this.toWorld(r.left + this.visW() / 2, r.top + this.stage.clientHeight / 2); return { x: c.x - HUB.w / 2, y: c.y - 100, w: HUB.w, h: HUB.h }; }
  /** After sending, or when several cards are picked: put the writing box back to plain. */
  hideHub() { this.excerpt = ''; this.lenTouched = false; this.replying = false; this.input.blur(); this.el?.classList.remove('replying'); }
  showSelActions({ text, rect, host }) {
    this.hideSelActions();
    const nodeEl = host.closest('.node');
    if (this.readOnly || !text || !nodeEl || !this.el.contains(nodeEl) || !this.el.getClientRects().length) return;
    const n = this.node(nodeEl.dataset.id);
    if (!n) return;
    const bar = h('div.sel-actions', h('button', { type: 'button', title: 'Reply, quoting the selected text',
      on: { pointerdown: e => e.preventDefault(), click: () => { getSelection().removeAllRanges(); this.hideSelActions(); this.replyTo(n, text); } } }, 'Reply to this'));
    document.body.append(bar);
    // above the first selected line, so it never covers the text
    bar.style.left = Math.max(8, Math.min(innerWidth - bar.offsetWidth - 8, rect.left)) + 'px';
    bar.style.top = Math.max(56, rect.top - bar.offsetHeight - 12) + 'px';
    this.selBar = bar;
  }
  clearTextSelection() { const sel = getSelection(); if (sel && !sel.isCollapsed) sel.removeAllRanges(); this.hideSelActions(); }
  hideSelActions() { this.selBar?.remove(); this.selBar = null; }

  replyTo(n, excerpt = '') {
    if (!n || this.readOnly) return;
    this.excerpt = excerpt.trim().slice(0, 600);
    this.select(n.id); this.replying = true; this.renderTop(); this.input.focus();
    this.ensureVisible(n);
  }
  newThought() {
    if (this.readOnly) return;
    this.excerpt = ''; this.select(null); this.replying = true; this.renderTop(); this.input.focus();
  }
  // Pan the canvas just enough that node `n` is fully on screen (used for the question you just sent and its answer).
  ensureVisible(n) {
    if (!n) return;
    const el = this.els.get(n.id), h = el?.offsetHeight || n.h || 120, z = this.view.z, s = this.stage;
    const top = this.view.y + n.y * z, bot = top + h * z, left = this.view.x + n.x * z, right = left + n.w * z;
    let dy = 0, dx = 0;
    const floor = s.clientHeight - this.dock.offsetHeight - 40; // the writing box lies over the foot of the board
    if (bot > floor) dy = floor - bot;
    if (top + dy < 90) dy = 90 - top;
    if (right > this.visW() - 20) dx = this.visW() - 20 - right;
    if (left + dx < 20) dx = 20 - left;
    if (dx || dy) this.flyView(this.view.x + dx, this.view.y + dy, this.view.z, 450);
  }

  // The camera: moves the view to x, y, z in six frames. Any touch of the mouse wheel or a drag takes the camera back.
  flyView(x, y, z, ms = 900) {
    cancelAnimationFrame(this.fly); const v = this.view, a = { x: v.x, y: v.y, z: v.z }, t0 = performance.now();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 0;
    const step = now => {
      const k = ms ? Math.min(1, (now - t0) / ms) : 1, e = Math.ceil(k * 6) / 6;
      v.x = a.x + (x - a.x) * e; v.y = a.y + (y - a.y) * e; v.z = a.z + (z - a.z) * e; this.applyView();
      if (k < 1) this.fly = requestAnimationFrame(step); else { this.fly = 0; this.saveViewSoon(); }
    };
    this.fly = requestAnimationFrame(step);
  }
  stopFly() { if (this.fly) { cancelAnimationFrame(this.fly); this.fly = 0; this.saveViewSoon(); } }

  // 'overview': ease out until the whole node (your long question) is in view. 'read': ease in on a reply, its top near the top of the screen.
  focusNode(n, how) {
    if (!n) return;
    const el = this.els.get(n.id), nh = el?.offsetHeight || n.h || 120, W = this.visW(), H = this.stage.clientHeight;
    if (how === 'overview') {
      const z = Math.max(ZMIN, Math.min(this.view.z, (W - 160) / n.w, (H - 260) / nh));
      this.flyView(W / 2 - (n.x + n.w / 2) * z, H * 0.42 - (n.y + nh / 2) * z, z, 1000);
    } else {
      const z = Math.max(ZMIN, Math.min(1, (W - 140) / n.w));
      this.flyView(W / 2 - (n.x + n.w / 2) * z, 110 - n.y * z, z, 1200);
    }
  }

  // "/" in the composer lists commands.
  slashMenu() {
    const v = this.input.value;
    if (!/^\/\w*$/.test(v)) return;
    const q = v.slice(1).toLowerCase();
    const cmds = [
      { id: 'graph', title: 'Graph view', run: () => this.toggleGraph() },
      { id: 'fit', title: 'Fit everything', run: () => this.fit() },
      { id: 'note', title: 'Add text here', run: () => this.addNote() },
      ...this.host.modes.filter(m => m.id !== this.c.mode).map(m => ({ id: `mode-${m.id}`, title: `Switch mode: ${m.name}`, run: () => this.ops([{ op: 'patchCanvas', patch: { mode: m.id }, from: this.c.mode }]).then(() => { this.c.mode = m.id; this.modeChip.textContent = m.name; }) })),
      ...this.host.commands.filter(c => c.canvas && c.run),
      ...prompts().map(p => ({ id: p.name, title: p.text.replace(/\s+/g, ' ').slice(0, 48), run: () => { this.input.value = p.text; autosize(this.input); this.input.focus(); } })),
    ].filter(c => !q || c.id.includes(q) || c.title.toLowerCase().includes(q));
    if (!cmds.length) return;
    const r = this.input.getBoundingClientRect();
    menu({ getBoundingClientRect: () => ({ left: r.left, top: r.top - 4, bottom: r.top - 4 }) }, [{ head: 'Commands' }, ...cmds.map(c => ({ label: `/${c.id}  ${c.title}`, run: () => { this.input.value = ''; autosize(this.input); c.run(this); } }))]);
  }

  buildSide() {
    const p = this.host.panels.find(x => x.where === 'right');
    this.sideEl = h('aside.side', { hidden: true });
    this.el.append(this.sideEl);
    if (p) this.panel = p.render(this.sideEl, { host: this.host, canvasId: this.c.id, screen: this, close: () => this.toggleSide(false) });
    // What the next reply will carry (the Context meter) sits at the top of the right panel, not in the chat box.
    if (this.meter) this.sideEl.prepend(h('div.side-ctx', this.meter.el));
  }

  // Width the Inspector covers on the right; the visible canvas is the stage minus this.
  sideW() { return this.sideEl && !this.sideEl.hidden ? this.sideEl.offsetWidth : 0; }
  visW() { return this.stage.clientWidth - this.sideW(); }

  toggleSide(force) {
    if (!this.sideEl) return;
    const open = force ?? this.sideEl.hidden;
    if (open === !this.sideEl.hidden) { if (open) this.panel?.shown?.(); return; }
    const before = this.sideW();
    this.sideEl.hidden = !open;
    // Keep what was in the middle in the middle of what is still visible.
    this.view.x += (before - this.sideW()) / 2; this.applyView();
    this.el.classList.toggle('side-open', open);
    this.dock.style.right = `${this.sideW()}px`;
    this.sideBtn?.classList.toggle('on', open);
    if (open) this.panel?.shown?.();
    this.drawMinimapSoon();
  }

  inspect(runId, stage) {
    if (!this.panel) return;
    this.toggleSide(true);
    this.panel.focus?.(runId, stage);
  }

  // ---------- data ----------
  node(id) { return this.c.nodes.find(n => n.id === id); }
  parentOf(id) { return this.c.edges.find(e => e.to === id)?.from ?? null; }
  // The first question on a canvas is the master: a fixed pill at the top that the whole tree hangs from.
  isMaster(n) { return !!n && this.isRoot(n) && this.c.nodes.find(x => this.isRoot(x)) === n; }
  isRoot(n) { return !this.c.edges.some(e => e.to === n.id) && n.type === 'prompt'; }
  // Shape and colour of a node (see ../shapes.js): the same in the cards, the graph and the minimap.
  look(n) { return look(n, this.isRoot(n), this.voices); }
  colorOf(n) { return this.look(n).color; }

  async ops(list) {
    if (this.readOnly) { toast('This board is read-only.'); return null; }
    try { return await this.store.applyOps(list, this.host.windowId); }
    catch (e) { toast(`Couldn’t save: ${e.message}`); this.reload(); return null; }
  }

  // Someone else changed the canvas (the pipeline, another window): fetch it again and merge.
  reloadSoon() { clearTimeout(this.timers.reload); this.timers.reload = setTimeout(() => this.reload(), 60); }
  async reload() {
    try {
      const { canvas } = await this.store.load();
      const keepView = this.view;
      this.c = canvas; this.view = keepView;
      if (this.titleEl.contentEditable !== 'true') this.titleEl.textContent = canvas.title;
      this.renderAll();
    } catch (e) { if (e.status === 404) { toast('This board was deleted.'); this.host.navigate('#/'); } }
  }

  bindEvents() {
    const mine = p => p.canvasId === this.id && p.source !== this.host.windowId;
    if (this.store.kind === 'server') {
      for (const ev of ['node.created', 'node.updated', 'node.deleted', 'edge.created', 'edge.deleted', 'frame.changed', 'canvas.updated']) {
        this.offs.push(this.host.on(ev, p => { if (mine(p)) this.reloadSoon(); }));
      }
    } else { this.store.attach(this.host); this.store.onRemote = () => this.reloadSoon(); } // a Drive canvas pulls what the pipeline wrote
    this.offs.push(this.host.on('run.finished', p => {
      if (this.myRuns?.has(p.runId)) this.tagSoon();
      const pending = this.pendingSelect;
      if (pending && pending.runId === p.runId) {
        this.pendingSelect = null;
        if (p.nodeId && this.sel === pending.promptId) setTimeout(() => { this.select(p.nodeId); this.ensureVisible(this.node(p.nodeId)); setTimeout(() => { this.clearOf(p.nodeId); this.ensureVisible(this.node(p.nodeId)); }, 600); }, 120); // again once the words are drawn
      }
      if (p.status === 'error' && p.error && this.myRuns?.has(p.runId)) {
        toast(p.error.code === 'offline' ? 'LM Studio isn’t running, so nothing was sent.' : p.error.code === 'over-budget' ? p.error.message : `Didn’t finish: ${p.error.message}`,
          this.panel ? { label: 'Inspector', run: () => this.inspect(p.runId) } : null);
      }
    }));
    this.offs.push(this.host.on('server', s => { if (s.up) this.reload(); }));
  }

  // ---------- rendering ----------
  // A canvas with nothing on it shows the centred card (mode chip, text box, Send, model); otherwise the composer sits at the bottom.
  // The hub: the voice row (Model plus every voice already on this canvas) and the AI status stamp.
  paintHub() {
    this.el.classList.toggle('blank', !this.c.nodes.length);
    const m = this.host.state.status?.model;
    const on = this.host.state.serverless ? !!this.host.state.relay : m?.state === 'loaded';
    const name = m?.model || this.host.state.settings?.lmStudio?.model || (this.host.state.serverless ? 'AI not connected' : 'No model');
    this.pill.replaceChildren(...(on ? [h('span.dot.ok')] : [h('span.hub-warn', { html: icon('warn', 22) })]), h('span', name));
  }

  // A reply written under a chosen voice gets that voice's name and colour (the server only knows the instruction).
  nameVoiceReplies() {
    if (!this.runVoice?.size || this.readOnly) return;
    for (const n of this.c.nodes) {
      const v = n.generation?.runId && this.runVoice.get(n.generation.runId);
      if (v && n.voiceName !== v.name) { Object.assign(n, { voiceName: v.name, color: v.color, type: 'voiceReply' }); this.ops([{ op: 'patchNode', id: n.id, patch: { voiceName: v.name, color: v.color, type: 'voiceReply' }, noHistory: true }]); }
    }
  }

  // A reply is placed before its question has been drawn: under a long one it would land on top of it, so move it down.
  clearOf(id) {
    const n = this.node(id), el = this.els.get(id);
    if (!n || !el || this.readOnly || n.pinned) return;
    const tall = x => this.els.get(x.id)?.offsetHeight || x.h || 120;
    let y = n.y;
    for (let again = true, k = 0; again && k < 40; k++) {
      again = false;
      for (const o of this.c.nodes) {
        if (o === n || o.type === 'text' || n.x >= o.x + o.w + 16 || n.x + n.w <= o.x - 16 || y >= o.y + tall(o) + 32 || y + el.offsetHeight <= o.y - 16) continue;
        y = Math.round(o.y + tall(o) + 48); again = true;
      }
    }
    if (y === n.y) return;
    n.y = y;
    this.place(el, n); this.renderEdges(); this.drawMinimapSoon();
    this.ops([{ op: 'patchNode', id, patch: { y: n.y }, noHistory: true }]);
  }

  // Several voices answer the same question at once and the server places each before the others exist, so they can land on the
  // same spot: slide later ones to the right of the earlier ones.
  separateSiblings() {
    if (this.readOnly) return;
    const by = new Map(), ops = [];
    for (const e of this.c.edges) (by.get(e.from) || by.set(e.from, []).get(e.from)).push(this.node(e.to));
    for (const kids of by.values()) {
      const list = kids.filter(Boolean).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
      for (let i = 1; i < list.length; i++) {
        const a = list[i], before = list.slice(0, i);
        if (before.some(p => a.x < p.x + p.w + 20 && a.x + a.w + 20 > p.x && Math.abs(a.y - p.y) < 40)) {
          a.x = Math.max(...before.map(p => p.x + p.w)) + 40; ops.push({ op: 'patchNode', id: a.id, patch: { x: a.x }, noHistory: true });
        }
      }
    }
    if (ops.length) this.ops(ops);
  }

  renderAll() {
    this.voices = [...new Set(this.c.nodes.map(n => n.voiceName || n.lensName).filter(Boolean))];
    // A reply that shows up under the node you are looking at scrolls into view.
    const fresh = this.seen && this.c.nodes.find(n => !this.seen.has(n.id) && this.parentOf(n.id) && this.parentOf(n.id) === this.sel);
    this.seen = new Set(this.c.nodes.map(n => n.id));
    if (fresh) requestAnimationFrame(() => requestAnimationFrame(() => this.focusNode(this.node(fresh.id), 'read')));
    this.paintHub();
    this.nameVoiceReplies();
    this.separateSiblings();
    const seen = new Set();
    for (const n of this.c.nodes) { seen.add(n.id); this.renderNode(n); }
    for (const [id, el] of this.els) if (!seen.has(id)) { el.remove(); this.els.delete(id); }
    if (this.sel && !seen.has(this.sel)) this.select(null);
    this.renderFrames();
    this.measureSoon();
    this.renderEdges();
    this.graph.sync();
    this.updateCtx();
    this.drawMinimapSoon();
  }

  renderNode(n) {
    let el = this.els.get(n.id);
    if (!el) {
      el = h('div.node', { 'data-id': n.id });
      this.nodesEl.append(el);
      this.els.set(n.id, el);
    }
    if (el.classList.contains('editing')) { this.place(el, n); if (n.type === 'text') refreshText(this, n, el); return; }
    const status = n.status || 'idle';
    el.className = `node s-${status}` + (REPLY_TYPES.has(n.type) ? ' rc' : ' mine') + (this.isRoot(n) ? ' root' : '') + (this.isMaster(n) ? ' master' : '') + (n.pinned ? ' pinned' : '') + ((n.id === this.sel || this.multi?.has(n.id)) ? ' selected' : '') + (n.collapsed ? ' collapsed' : '') + (n.type === 'text' ? ' txt' : ' card' + (isWide(n) && !this.isMaster(n) ? ' wide' : ''));
    el.style.setProperty('--c', this.colorOf(n));
    if (n.type === 'prompt' && (n.text?.length > 600 || n.text?.split('\n').length > 10)) el.classList.add('long');
    this.place(el, n);
    if (n.type === 'text') { renderText(this, n, el); return; } // plain text written straight on the canvas (textnode.js)

    const who = this.isMaster(n) ? 'Question' : n.voiceName || n.lensName || WHO[n.type] || n.type;
    const lk = this.look(n);
    const ink = onColor(lk.color);
    el.style.setProperty('--hc', lk.color); el.style.setProperty('--hi', ink);

    let body;
    if ((status === 'queued' || status === 'streaming') && !n.text) {
      body = h('div.nt', h('span.thinking-dots', h('i'), h('i'), h('i')), h('span.placeholder', status === 'queued' ? '  waiting for a slot' : '  the model is writing'));
    } else {
      body = h('div.nt', { html: n.text ? markdown(n.text) : '' });
      if (!n.text && status !== 'error' && status !== 'cancelled') body.append(h('span.placeholder', 'Empty'));
      if (REPLY_TYPES.has(n.type) && n.text.length > 2600 && !el.dataset.expanded) body.classList.add('clamped');
    }

    const err = n.status === 'error' && n.error ? h('div.err', n.error) : null;
    const fb = (label, ic, title, run, on) => h(`button.fb${on ? '.on' : ''}`, { type: 'button', title, 'aria-label': label || title, html: icon(ic, 16) + (label ? `<span>${label}</span>` : ''), on: { click: e => { e.stopPropagation(); run(e); } } });
    const use = status === 'done' ? usageText(n.generation?.usage) : '';
    const foot = h('div.nf', h('span.status', { title: use ? 'Tokens used by this reply (prompt + answer). Set prices in Settings to see a cost.' : '' }, [STATUS_TEXT[status] || '', n.partial ? 'partial' : '', use].filter(Boolean).join(' · ')));
    if (!this.readOnly) {
      if (status === 'queued' || status === 'streaming') foot.append(fb('Stop', 'stop', 'Stop this request', () => this.cancel(n)));
      else if ((status === 'error' || status === 'cancelled') && !isPhone()) foot.append(fb('Retry', 'retry', 'Run it again', () => this.retry(n)));
      else foot.prepend(...[fb('', 'reply', 'Reply to this (Enter)', () => this.replyTo(n)), n.text?.trim() ? fb('', 'task', 'Send to tasks', () => this.makeTask([n])) : null].filter(Boolean));
      for (const a of this.host.nodeActions) if (!a.when || a.when(n)) foot.append(fb(a.label, a.icon || 'ask', a.title || a.label, e => a.run(n, this, e)));
      foot.append(fb('', 'star', n.starred ? 'Unstar' : 'Star', e => { popSquares(e.currentTarget, !n.starred); this.patch(n, { starred: !n.starred }); }, n.starred));
    }
    foot.append(fb('', 'more', 'More', e => this.moreMenu(n, e.currentTarget)));
    // Who it is from as a tab hanging from the lid; the pin at the other end of the head.
    const head = h('div.nh',
      h('span.who-tab', h('span.mark', { html: shapeSvg(lk.shape, ink, 20) }), h('span.who', who)),
      n.private ? h('span.nh-mark', { title: 'Private', html: icon('lock', 14) }) : null,
      this.readOnly || this.isMaster(n) ? null : fb('', 'pin', n.pinned ? 'Unpin: lets you move it again' : 'Pin: it stays where it is', () => { if (!n.pinned) BLEEPS.pin(); this.patch(n, { pinned: !n.pinned }); }, n.pinned));
    const more = body.classList.contains('clamped') ? h('button.fb.more', { on: { click: e => { e.stopPropagation(); el.dataset.expanded = '1'; this.renderNode(n); this.measureSoon(); } } }, 'Show more') : null;
    el.replaceChildren(head, h('div.nb', ...[body, err, more].filter(Boolean)), foot);
    if (status === 'streaming' && n.text) mark(body);
  }

  // Every card is the same width, so a conversation reads as one even column; only plain text and the first question differ.
  place(el, n) { if (n.type !== 'text') n.w = this.isMaster(n) ? ((n.text || '').length > 80 ? 640 : CARD_W) : isWide(n) ? WIDE_W : REPLY_TYPES.has(n.type) ? fitW(n) : CARD_W; el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; el.style.width = n.type === 'text' && n.autoWidth !== false ? 'max-content' : n.w + 'px'; }

  // Node heights come from the page; the canvas file keeps them so edges and layouts are right.
  // Cards are wider than they were (user, 2026-12-29). Where a board's two cards sat side by side and only the new width
  // makes them touch, the right one moves over. Cards someone laid on top of each other, and pinned ones, stay.
  makeRoom(before) {
    const tall = n => this.els.get(n.id)?.offsetHeight || n.h || 120, moved = [];
    const list = this.c.nodes.filter(n => n.type !== 'text').sort((a, b) => a.x - b.x), was = new Map(list.map(n => [n.id, n.x]));
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.pinned) continue;
      let x = b.x;
      for (const a of list.slice(0, i)) {
        const apart = was.get(a.id) + (before.get(a.id) || a.w) <= was.get(b.id);
        if (apart && a.y < b.y + tall(b) && b.y < a.y + tall(a)) x = Math.max(x, a.x + a.w + 32);
      }
      if (x === b.x) continue;
      b.x = Math.round(x);
      this.place(this.els.get(b.id), b);
      moved.push({ op: 'patchNode', id: b.id, patch: { x: b.x }, noHistory: true });
    }
    if (moved.length) { this.renderEdges(); this.ops(moved); }
  }

  measureSoon() { cancelAnimationFrame(this.timers.measure); this.timers.measure = requestAnimationFrame(() => this.measure()); }
  measure() {
    const changed = [];
    for (const n of this.c.nodes) {
      const el = this.els.get(n.id); if (!el) continue;
      const hgt = Math.round(el.offsetHeight);
      let dirty = false;
      if (hgt && Math.abs(hgt - (n.h || 0)) > 3) { n.h = hgt; dirty = true; }
      if (n.type === 'text' && n.autoWidth !== false) { const wd = Math.round(el.offsetWidth); if (wd && Math.abs(wd - (n.w || 0)) > 3) { n.w = wd; dirty = true; } }
      if (dirty) changed.push(n);
    }
    if (changed.length) {
      this.renderEdges(); this.drawMinimapSoon();
      clearTimeout(this.timers.heights);
      this.timers.heights = setTimeout(() => {
        const live = changed.filter(n => this.node(n.id));
        if (live.length && !this.readOnly) this.ops(live.map(n => ({ op: 'patchNode', id: n.id, patch: n.type === 'text' ? { h: n.h, w: n.w } : { h: n.h }, noHistory: true })));
      }, 600);
    }
  }

  renderEdges() {
    const ns = 'http://www.w3.org/2000/svg';
    const mk = (tag, attrs = {}) => { const el = document.createElementNS(ns, tag); for (const k in attrs) el.setAttribute(k, attrs[k]); return el; };
    this.edgesEl.replaceChildren();
    // A line that is new draws itself out from the node it comes from (and carries on if the lines are redrawn meanwhile).
    const drawn = (this.edgeDrawn ||= new Map()), first = !this.edgesSeeded, now = performance.now();
    this.edgesSeeded = true;
    const box = n => ({ x: n.x, y: n.y, w: this.els.get(n.id)?.offsetWidth || n.w, h: this.els.get(n.id)?.offsetHeight || n.h || 120 });
    const links = this.c.edges.map(e => ({ ...e, a: this.node(e.from), b: this.node(e.to) })).filter(e => e.a && e.b);

    // Answers hang from the middle of the bottom edge of what they answer: one line down to a junction, then it branches
    // sideways (or straight on) to each answer, with a short diagonal. Anything not below its parent gets a plain straight line.
    const PL = 12, PZ = 9, TAIL = 22; // pointer length and half-width (a small triangle attached to the card edge), and the straight run into a card from above
    const below = e => box(e.b).y >= box(e.a).y + box(e.a).h + 24;
    // where the line leaves the vertical: the start of its diagonal into the answer
    const splitY = e => { const pb = box(e.b), sx = box(e.a).x + box(e.a).w / 2, dx = Math.abs(pb.x + pb.w / 2 - sx), inside = sx > pb.x + 16 && sx < pb.x + pb.w - 16;
      return inside ? pb.y - dx - PL - TAIL : pb.y + 40 - Math.max(0, Math.min(60, Math.abs((sx < pb.x ? pb.x : pb.x + pb.w) - sx) - 24)); };
    const junction = new Map();
    for (const e of links) if (below(e)) {
      const pa = box(e.a), sy = pa.y + pa.h, top = Math.min(splitY(e), junction.get(e.from)?.top ?? Infinity);
      junction.set(e.from, { top, y: Math.max(sy + 24, top) });
    }
    const route = e => {
      const pa = box(e.a), pb = box(e.b), sx = pa.x + pa.w / 2, sy = pa.y + pa.h, jy = junction.get(e.from).y;
      const cx = pb.x + pb.w / 2, inside = sx > pb.x + 16 && sx < pb.x + pb.w - 16;
      let ex, ey, dir;
      if (inside) { ex = cx; ey = pb.y; dir = 'down'; } else if (cx < sx) { ex = pb.x + pb.w; ey = pb.y + 40; dir = 'left'; } else { ex = pb.x; ey = pb.y + 40; dir = 'right'; }
      // the line runs from the tip of the pointer under the parent to the tip of the pointer on the answer
      const tx = dir === 'down' ? ex : dir === 'left' ? ex + PL : ex - PL, ty = dir === 'down' ? ey - PL : ey, sy2 = sy + PL;
      const sg = Math.sign(tx - sx) || 1, dx = Math.abs(tx - sx);
      let pts;
      if (dir === 'down') { const yEnd = ty - TAIL, d = Math.max(0, Math.min(dx, yEnd - jy)); pts = [[sx, sy2], [sx, jy], [sx, yEnd - d], [ex, yEnd], [ex, ty]]; }
      else { const d = Math.max(0, Math.min(ty - jy, 60, dx - 24)); pts = [[sx, sy2], [sx, jy], [sx, ty - d], [sx + sg * d, ty], [tx, ty]]; }
      return { d: 'M' + pts.map(p => p.map(Math.round).join(',')).join(' L'), ex, ey, dir, sx, sy, jy };
    };
    const tip = (x, y, dir) => ({ down: [[x - PZ, y], [x + PZ, y], [x, y - PL]], left: [[x, y - PZ], [x, y + PZ], [x + PL, y]], right: [[x, y - PZ], [x, y + PZ], [x - PL, y]] }[dir]);
    const poly = pts => mk('polygon', { points: pts.map(p => p.map(Math.round).join(',')).join(' '), class: 'earrow' });
    const marked = new Set();
    // A link that doesn't hang below its parent leaves from the side of the parent that faces the answer and arrives on the side of
    // the answer that faces the parent (top, bottom, left or right), with a pointer attached to each of those edges.
    const SIDE = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
    const anchor = (pb, side) => ({ top: { x: pb.x + pb.w / 2, y: pb.y }, bottom: { x: pb.x + pb.w / 2, y: pb.y + pb.h }, left: { x: pb.x, y: pb.y + pb.h / 2 }, right: { x: pb.x + pb.w, y: pb.y + pb.h / 2 } })[side];
    const pointer = (pt, side) => { const [dx, dy] = SIDE[side]; return dx ? [[pt.x, pt.y - PZ], [pt.x, pt.y + PZ], [pt.x + dx * PL, pt.y]] : [[pt.x - PZ, pt.y], [pt.x + PZ, pt.y], [pt.x, pt.y + dy * PL]]; };
    const sidesFor = (pa, pb) => {
      const ax = pa.x + pa.w / 2, ay = pa.y + pa.h / 2, bx = pb.x + pb.w / 2, by = pb.y + pb.h / 2;
      const nx = Math.abs(bx - ax) / ((pa.w + pb.w) / 2), ny = Math.abs(by - ay) / ((pa.h + pb.h) / 2);
      if (ny >= nx) return by < ay ? ['top', 'bottom'] : ['bottom', 'top'];
      return bx < ax ? ['left', 'right'] : ['right', 'left'];
    };

    for (const e of links) {
      const { a, b } = e;
      let d, extra = [];
      if (below(e)) {
        const r = route(e); d = r.d;
        extra.push(poly(tip(r.ex, r.ey, r.dir)));
        if (!marked.has(e.from)) { marked.add(e.from); extra.push(poly([[r.sx - PZ, r.sy], [r.sx + PZ, r.sy], [r.sx, r.sy + PL]])); }
      } else {
        const pa = box(a), pb = box(b), [sa, sb] = sidesFor(pa, pb), A = anchor(pa, sa), B = anchor(pb, sb), STUB = 14;
        const tipA = { x: A.x + SIDE[sa][0] * PL, y: A.y + SIDE[sa][1] * PL }, tipB = { x: B.x + SIDE[sb][0] * PL, y: B.y + SIDE[sb][1] * PL };
        const a1 = { x: tipA.x + SIDE[sa][0] * STUB, y: tipA.y + SIDE[sa][1] * STUB }, b1 = { x: tipB.x + SIDE[sb][0] * STUB, y: tipB.y + SIDE[sb][1] * STUB };
        d = 'M' + [tipA, a1, b1, tipB].map(q => Math.round(q.x) + ',' + Math.round(q.y)).join(' L');
        extra.push(poly(pointer(B, sb)));
        const key = e.from + sa; if (!marked.has(key)) { marked.add(key); extra.push(poly(pointer(A, sa))); }
      }
      const path = mk('path', { d, class: `e k-${e.kind}` }), hit = mk('path', { d, class: 'hit' });
      const label = e.label || ({ reply: 'reply', lens: 'lens', voice: 'voice' }[e.kind] || e.kind);
      hit.addEventListener('pointerenter', ev => this.showEdgeLabel(label, ev));
      hit.addEventListener('pointermove', ev => this.showEdgeLabel(label, ev));
      hit.addEventListener('pointerleave', () => this.edgeTip?.remove());
      if (first) drawn.set(e.id, -1e9); else if (!drawn.has(e.id)) drawn.set(e.id, now);
      const age = now - drawn.get(e.id);
      if (age < 720) { // a mask reveals the dashed line along its length
        const id = 'em-' + e.id, mask = mk('mask', { id, maskUnits: 'userSpaceOnUse', x: -20000, y: -20000, width: 40000, height: 40000 });
        const reveal = mk('path', { d, pathLength: 1, class: 'reveal' }); reveal.style.animationDelay = `-${Math.max(0, Math.round(age))}ms`;
        mask.append(reveal); this.edgesEl.append(mask); path.setAttribute('mask', `url(#${id})`);
        // gone once drawn: a mask this big can fail to paint when zoomed far out, and takes its line with it
        setTimeout(() => { path.removeAttribute('mask'); mask.remove(); }, 720 - age);
        extra.forEach(x => { x.style.animation = 'edge-fade .24s steps(3, end) backwards'; x.style.animationDelay = `${Math.max(0, 480 - age)}ms`; });
      }
      this.edgesEl.append(path, hit, ...extra);
      // While the answer is still being written, two or three quiet dots travel from the question to it.
      if ((b.status === 'queued' || b.status === 'streaming') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        for (let k = 0; k < 3; k++) {
          const dot = mk('circle', { r: 3, class: 'edot' });
          dot.append(mk('animateMotion', { dur: '2.8s', repeatCount: 'indefinite', begin: `${k * 0.9}s`, path: d, keyPoints: '0;1', keyTimes: '0;1', calcMode: 'spline', keySplines: '.45 0 .25 1' }));
          this.edgesEl.append(dot);
        }
      }
    }
  }

  showEdgeLabel(text, ev) {
    if (!this.edgeTip) this.edgeTip = h('div.cv-edge-label');
    this.edgeTip.textContent = text;
    const r = this.el.getBoundingClientRect();
    this.edgeTip.style.left = (ev.clientX - r.left) + 'px'; this.edgeTip.style.top = (ev.clientY - r.top - 16) + 'px';
    if (!this.edgeTip.isConnected) this.el.append(this.edgeTip);
  }

  renderFrames() {
    this.framesEl.replaceChildren(); return; // frames are retired: nothing draws them
    this.framesEl.replaceChildren();
    for (const f of this.c.frames) {
      const title = h('span.ftitle', { title: 'Double-click to rename' }, f.title || 'Frame');
      const el = h('div.frame', { 'data-frame': f.id, style: { left: f.x + 'px', top: f.y + 'px', width: f.w + 'px', height: f.h + 'px' } },
        h('div.fbar', title, this.readOnly ? null : h('button.fx', { title: 'Delete frame (keeps its nodes)', html: icon('trash', 14), on: { click: e => { e.stopPropagation(); this.deleteFrame(f); } } })),
        this.readOnly ? null : h('div.fresize'));
      if (f.color) el.style.setProperty('--fc', f.color);
      title.addEventListener('dblclick', e => {
        if (this.readOnly) return;
        e.stopPropagation(); title.contentEditable = 'true'; title.focus(); document.getSelection().selectAllChildren(title);
      });
      const done = () => { if (title.contentEditable !== 'true') return; title.contentEditable = 'false'; const t = title.textContent.trim() || 'Frame'; if (t !== f.title) { f.title = t; this.ops([{ op: 'patchFrame', id: f.id, patch: { title: t } }]); } };
      title.addEventListener('blur', done);
      title.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); done(); } });
      this.framesEl.append(el);
    }
  }

  drawMinimapSoon() { return; if (this.timers.mm) return; this.timers.mm = requestAnimationFrame(() => { this.timers.mm = 0; this.minimap.draw(); }); }

  // ---------- view ----------
  applyView() { this.paintView(); }

  paintView() {
    this.lastPaint = performance.now();
    const v = this.view;
    if (![v.x, v.y, v.z].every(Number.isFinite) || v.z <= 0) { v.x = 0; v.y = 0; v.z = 1; } // a bad number must never blank the canvas
    this.world.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.z})`;
    this.world.style.setProperty('--ui', String(1 / v.z)); // selection frames, handles and the text toolbar keep their screen size at any zoom
    this.stage.style.backgroundSize = `${24 * v.z}px ${24 * v.z}px`;
    this.stage.style.backgroundImage = v.z < 0.5 ? 'none' : '';
    this.stage.style.backgroundPosition = `${v.x}px ${v.y}px`;
    // The graph is something you ask for (G or the menu). Zooming out just shows the cards, smaller, as in Figma: swapping
    // by itself piled labels over one another and cards and lines seemed to vanish (user, 2026-12-29).
    if (v.z >= GRAPH_Z) this.graphOn = false;
    const graph = !!this.graphOn && v.z < GRAPH_Z;
    this.el.classList.toggle('graph', graph);
    this.graphBtn.classList.toggle('on', graph);
    this.graph.setActive(graph);
    if (graph) this.graph.request();
    this.zoomLabel.textContent = Math.round(v.z * 100) + '%';
    this.drawMinimapSoon();
  }

  saveViewSoon() { clearTimeout(this.timers.view); this.timers.view = setTimeout(() => this.flushView(), 800); }
  flushView() {
    clearTimeout(this.timers.view);
    const v = { x: Math.round(this.view.x), y: Math.round(this.view.y), zoom: Math.round(this.view.z * 1000) / 1000 };
    const o = this.c.view || {};
    if (this.readOnly || (o.x === v.x && o.y === v.y && o.zoom === v.zoom)) return;
    this.c.view = v;
    this.store.applyOps([{ op: 'patchCanvas', patch: { view: v } }], this.host.windowId).catch(() => {});
  }

  zoomAt(factor, sx = this.visW() / 2, sy = this.stage.clientHeight / 2) {
    const v = this.view, z = Math.min(ZMAX, Math.max(ZMIN, v.z * factor));
    v.x = sx - (sx - v.x) * z / v.z; v.y = sy - (sy - v.y) * z / v.z; v.z = z;
    this.applyView(); this.saveViewSoon();
  }

  centerOn(wx, wy, z = this.view.z) {
    this.view.z = z;
    this.view.x = this.visW() / 2 - wx * z;
    this.view.y = this.stage.clientHeight / 2 - wy * z;
    this.applyView();
  }

  fit(save = true) {
    const ns = this.c.nodes;
    if (!ns.length) { this.centerOn(0, 0, 1); return; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of ns) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + n.w); y1 = Math.max(y1, n.y + (n.h || 120)); }
    const top = 64, foot = this.dock.offsetHeight ? this.dock.offsetHeight + 96 : 80;
    const W = this.visW() - 48, H = this.stage.clientHeight - top - foot;
    const z = Math.min(1, Math.max(ZMIN, Math.min(W / (x1 - x0), H / (y1 - y0))));
    this.view.z = z;
    this.view.x = 24 + (W - (x1 - x0) * z) / 2 - x0 * z;
    this.view.y = top + Math.max(0, H - (y1 - y0) * z) / 2 - y0 * z;
    this.applyView();
    if (save) this.saveViewSoon();
  }

  toggleGraph() {
    if (this.view.z >= GRAPH_Z && this.c.nodes.length) { // zoom out far enough to show every node, centred, so the graph is never an empty patch
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const n of this.c.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + n.w); y1 = Math.max(y1, n.y + (n.h || 120)); }
      const z = Math.max(ZMIN, Math.min(GRAPH_Z * 0.99, (this.visW() - 160) / Math.max(1, x1 - x0), (this.stage.clientHeight - 200) / Math.max(1, y1 - y0)));
      this.beforeGraph = { ...this.view };
      this.graphOn = true;
      this.centerOn((x0 + x1) / 2, (y0 + y1) / 2, z); this.saveViewSoon(); return;
    }
    if (this.view.z < GRAPH_Z && this.graphOn) {
      this.graphOn = false;
      const n = this.node(this.sel), was = this.beforeGraph; // back to where you were looking
      this.beforeGraph = null;
      if (was && was.z >= GRAPH_Z) { Object.assign(this.view, was); this.applyView(); }
      else if (n) this.centerOn(n.x + n.w / 2, n.y + (n.h || 120) / 2, 1);
      else this.fit(false);
    } else {
      const cx = (this.visW() / 2 - this.view.x) / this.view.z, cy = (this.stage.clientHeight / 2 - this.view.y) / this.view.z;
      this.graphOn = true;
      this.centerOn(cx, cy, GRAPH_Z * 0.99);
    }
    this.saveViewSoon();
  }

  /** A shape dragged in the graph view: put the card there, redraw its lines and save it like any other move. */
  async moveNodeCentre(n, cx, cy) {
    if (this.readOnly) { this.graph.sync(); return; }
    const h = this.els.get(n.id)?.offsetHeight || n.h || 120;
    n.x = Math.round(cx - (n.w || 320) / 2); n.y = Math.round(cy - h / 2);
    const el = this.els.get(n.id); if (el) this.place(el, n);
    this.renderEdges(); this.drawMinimapSoon();
    await this.ops([{ op: 'patchNode', id: n.id, patch: { x: n.x, y: n.y }, noHistory: true }]);
  }

  diveTo(n) { this.select(n.id); this.centerOn(n.x + n.w / 2, n.y + (n.h || 120) / 2, 1); this.saveViewSoon(); }

  toWorld(cx, cy) { const r = this.stage.getBoundingClientRect(); return { x: (cx - r.left - this.view.x) / this.view.z, y: (cy - r.top - this.view.y) / this.view.z }; }

  // ---------- selection & composer context ----------
  select(id) {
    this.setMulti([]);
    const prev = this.sel;
    this.sel = id;
    if (id !== prev) this.replying = false;
    if (prev) this.els.get(prev)?.classList.remove('selected');
    if (id) this.els.get(id)?.classList.add('selected');
    for (const k of new Set([prev, id])) { const t = k && this.node(k); if (t?.type === 'text') this.renderNode(t); } // text shows its handles and toolbar only while selected
    this.updateCtx();
    this.drawMinimapSoon();
  }

  // ---- several cards at once: hold Ctrl and drag a rectangle (Ctrl+click adds or removes one); Delete removes them all ----
  setMulti(ids) {
    for (const id of this.multi) if (!ids.includes(id)) this.els.get(id)?.classList.remove('selected');
    this.multi = new Set(ids);
    for (const id of ids) this.els.get(id)?.classList.add('selected');
    this.el.classList.toggle('multi', ids.length > 0);
    this.paintSelBar();
  }
  pickMulti(ids) {
    if (ids.length) { const prev = this.sel; this.sel = null; if (prev) this.els.get(prev)?.classList.remove('selected'); }
    this.setMulti(ids); this.updateCtx(); this.drawMinimapSoon();
    if (ids.length > 1) this.hideHub?.();
  }
  nodesIn(x0, y0, x1, y1) { // cards touching a rectangle given in canvas coordinates
    return this.c.nodes.filter(n => { const h = this.els.get(n.id)?.offsetHeight || n.h || 120, w = this.els.get(n.id)?.offsetWidth || n.w || 320; return n.x < x1 && n.x + w > x0 && n.y < y1 && n.y + h > y0; }).map(n => n.id);
  }
  async deleteMulti() {
    const ids = [...this.multi].filter(id => !this.isMaster(this.node(id)));
    if (!ids.length) { toast('The first question can’t be deleted here. Use Restart.'); return; }
    this.setMulti([]);
    await this.remove(ids);
  }

  selectDefault() {
    // Continue where the thread ends: the newest node with no children.
    // never a loose text: with one chosen, the next letter pressed replaces its words
    const leaves = this.c.nodes.filter(n => n.type !== 'text' && !this.c.edges.some(e => e.from === n.id));
    leaves.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    if (leaves[0]) this.select(leaves[0].id);
  }

  updateCtx() { this.renderTop(); this.meter?.update(); }

  // ---------- actions ----------
  // New boxes grow in rings around the chat box and around the node being answered (layout.js).
  spot(parent, w, h) {
    return radialSpot({ nodes: this.c.nodes, edges: this.c.edges, parent, w, h, hub: this.hubBox(), hubSolid: false, heightOf: n => this.els.get(n.id)?.offsetHeight || n.h || 120 });
  }

  // Restart: everything on the canvas goes, the file stays, and the next question becomes the new master.
  async restart() {
    if (this.readOnly || !this.c.nodes.length) return;
    const ok = await confirmDialog({ title: 'Start over?', message: 'Every question and answer on this board is erased. The file stays and you begin again from the first question.', confirm: 'Erase and restart', danger: true });
    if (!ok) return;
    const ids = this.c.nodes.map(n => n.id);
    this.c.nodes = []; this.c.edges = []; this.sel = null; this.edgeDrawn?.clear();
    this.c.title = 'Untitled'; this.titleEl.textContent = 'Untitled'; screenTitle('canvas', this.id, 'Untitled');
    this.renderAll();
    await this.ops([...ids.map(id => ({ op: 'deleteNode', id })), { op: 'patchCanvas', patch: { title: 'Untitled' } }]);
    this.updateCtx(); this.input.focus();
  }

  // The local model gives an untitled canvas its name, once, from the first question. (A title made from the words shows meanwhile.)
  async nameFromModel(text, guess) {
    try {
      if (!(await this.aiReady())) return;
      const t = (await oneShot(this.host, 'Give the question below a title of two to five words that says what it is about. No quotes, no full stop, no preamble.', text.slice(0, 600))).split('\n')[0].replace(/^["'“]+|["'”.]+$/g, '').trim().slice(0, 60);
      if (!t || t.split(/\s+/).length > 9 || this.c.title !== guess || this.c.nodes.length === 0) return; // renamed, restarted or nonsense: leave it
      this.c.title = t; this.titleEl.textContent = t; screenTitle('canvas', this.id, t);
      await this.ops([{ op: 'patchCanvas', patch: { title: t } }]);
    } catch { /* the words-based title stays */ }
  }

  async send({ dryRun = false, step = false, inspect = false } = {}) {
    const typed = this.input.value.trim();
    if (!typed || this.readOnly) return;
    const quote = this.excerpt ? this.excerpt.split('\n').map(l => `> ${l}`).join('\n') + '\n\n' : ''; // the quote travels in the question, as a blockquote
    const text = quote + typed;
    this.excerpt = '';
    play('send');
    const parent = this.replyTarget();
    const w = parent ? 380 : 460;
    const pos = this.spot(parent, w, 90);
    this.hideHub();
    const node = { id: newId('n'), type: isPhone() ? 'note' : 'prompt', text, x: Math.round(pos.x), y: Math.round(pos.y), w, h: 90, status: 'done' };
    const ops = [{ op: 'addNode', node }];
    if (parent) ops.push({ op: 'addEdge', edge: { id: newId('e'), from: parent.id, to: node.id, label: '', kind: 'reply' } });
    // The first thought names an untitled canvas (the user can still rename it).
    if (!parent && !this.c.nodes.length && this.c.title === 'Untitled') {
      const t = suggestTitle(text) || text.replace(/\s+/g, ' ').slice(0, 60).trim();
      ops.push({ op: 'patchCanvas', patch: { title: t } });
      this.c.title = t; this.titleEl.textContent = t; screenTitle('canvas', this.id, t);
      this.namingGuess = t; this.namingText = text;
    }
    this.c.nodes.push({ ...node, createdAt: new Date().toISOString(), tags: [], history: [] });
    if (parent) this.c.edges.push(ops[1].edge);
    this.input.value = ''; this.growInput();
    this.tagSoon();
    this.renderAll();
    this.select(node.id);
    requestAnimationFrame(() => this.focusNode(this.node(node.id), 'overview'));
    if (!(await this.ops(ops))) return;
    if (this.namingGuess) { const g = this.namingGuess, tx = this.namingText; this.namingGuess = null; if (!isPhone()) this.nameFromModel(tx, g); }
    if (isPhone() || !(await this.aiReady())) return;
    try {
      const memory = await memoryText(), len = LENGTHS[this.len] || LENGTHS[1];
      // no voice picked: answer in the voice of the node you are replying to, so a conversation with one voice carries on
      const voices = this.active.length ? this.active.slice() : [voiceByName(parent?.voiceName) || null];
      let first = true;
      for (const v of voices) {          // each chosen voice answers on its own, side by side under the question
        const r = await api('/api/run', { method: 'POST', body: { request: { canvasId: this.c.id, parentId: node.id, text, memory, tweaks: tweaksFor(v, len), maxTokens: len.maxTokens }, dryRun, step } });
        if (!r.runId) continue;
        (this.myRuns ||= new Set()).add(r.runId);
        if (v) (this.runVoice ||= new Map()).set(r.runId, v);
        if (first) {
          if (!dryRun && !step) this.pendingSelect = { runId: r.runId, promptId: node.id };
          if (inspect) this.inspect(r.runId, 'send');
          else if (dryRun || step) this.inspect(r.runId, step ? 'budget' : null);
        }
        first = false;
      }
      if (dryRun) toast('Dry run: stages 1–6 recorded, nothing sent.');
    } catch (e) { toast(`Couldn’t start: ${e.message}`); }
  }

  // Arrow keys move the selected node 10 px (50 with Shift), like FigJam.
  nudge(e) {
    const n = this.node(this.sel), d = e.shiftKey ? 50 : 10;
    if (!n || n.pinned || this.isMaster(n)) return;
    n.x += e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0; n.y += e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0;
    this.place(this.els.get(n.id), n); this.renderEdges(); this.drawMinimapSoon();
    clearTimeout(this.timers.nudge);
    this.timers.nudge = setTimeout(() => this.ops([{ op: 'patchNode', id: n.id, patch: { x: n.x, y: n.y }, noHistory: true }]), 400);
  }

  // Ctrl+D: a copy of the selected node, a little down and to the right.
  async duplicate() {
    const n = this.node(this.sel); if (!n || this.readOnly) return;
    const copy = { id: newId('n'), type: n.type === 'prompt' ? 'note' : n.type, text: n.text || '', x: n.x + 30, y: n.y + 30, w: n.w, h: n.h || 120, status: 'done' };
    this.c.nodes.push({ ...copy, tags: [], history: [] });
    this.renderAll(); this.select(copy.id); tune('Carbon copy');
    await this.ops([{ op: 'addNode', node: copy }]);
  }

  // Tags come from the words that repeat across the canvas; kept on the Drive file so Home can show and search them.
  tagSoon() {
    if (this.store.kind !== 'drive' || this.readOnly) return;
    clearTimeout(this.timers.tags);
    this.timers.tags = setTimeout(async () => {
      const tags = suggestTags(this.c.nodes.map(n => n.text).join('\n'));
      if (!tags.length || tags.join() === this.tagged) return;
      this.tagged = tags.join();
      try { await drive.setTags(this.id, tags); } catch { /* tags are a nicety */ }
    }, 4000);
  }

  // Send to tasks: a window picks the file and the section (see task-window.js).
  makeTask(nodes) {
    if (this.readOnly) return;
    openTaskWindow({ host: this.host, nodes, canvas: this.c, sent: () => { if (this.picking || this.multi.size) this.setPicking(false); }, open: id => this.host.navigate(`#/workbench/${encodeURIComponent(id)}`) });
  }

  async addNote(at) {
    const p = at || this.toWorld(this.stage.getBoundingClientRect().left + this.visW() / 2, this.stage.getBoundingClientRect().top + this.stage.clientHeight / 2);
    const st = lastStyle(); // new text starts with the style you used last
    const node = { id: newId('n'), type: 'text', text: '', x: Math.round(p.x - 6), y: Math.round(p.y - st.size * 0.6), w: 24, h: Math.round(st.size * 1.25 + 8), autoWidth: true, style: st, status: 'done' };
    if (!at) Object.assign(node, this.spot(null, 120, node.h));
    this.c.nodes.push({ ...node, tags: [], history: [] });
    this.renderAll(); tune('New card', 'add');
    await this.ops([{ op: 'addNode', node }]);
    this.select(node.id);
    this.edit(this.node(node.id));
  }

  async patch(n, patch) {
    Object.assign(n, patch);
    this.renderNode(n); this.measureSoon();
    await this.ops([{ op: 'patchNode', id: n.id, patch, noHistory: !('text' in patch) }]);
  }

  // Only your own words can be edited: model replies are what the model said.
  editable(n) { return !!n && !REPLY_TYPES.has(n.type) && !this.isMaster(n); }

  edit(n, opts) {
    if (this.readOnly || !this.editable(n)) return;
    if (n.type === 'text') { editText(this, n, opts); return; }
    const el = this.els.get(n.id); if (!el || el.classList.contains('editing')) return;
    const box = h('div.nb-writer');
    el.classList.add('editing');
    el.querySelector('.nb')?.replaceWith(box);
    let ed = null, closed = false, text = n.text;
    const done = async save => {
      if (closed) return; closed = true;
      el.classList.remove('editing');
      this.lastEditEnd = Date.now();
      const t = ed ? ed.value : text;
      ed?.destroy();
      if ((n.type === 'note' || n.type === 'text') && !t.trim()) { this.remove([n.id], true); return; } // an empty note just goes away
      if (save && t !== n.text) await this.patch(n, { text: t });
      else { this.renderNode(n); this.measureSoon(); }
    };
    box.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); done(false); } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); done(true); } e.stopPropagation(); });
    box.addEventListener('focusout', () => setTimeout(() => { if (!closed && !el.contains(document.activeElement)) done(true); }, 120));
    mountWriter(box, { value: n.text, placeholder: 'Write something…', toolbar: false, onChange: m => { text = m; this.measureSoon(); } })
      .then(e => { if (closed) { e.destroy(); return; } ed = e; e.focus(); this.measureSoon(); })
      .catch(err => { toast('The editor didn’t load: ' + err.message); done(false); });
  }

  async remove(ids, quiet = false) {
    const set = new Set(ids);
    const nodes = this.c.nodes.filter(n => set.has(n.id));
    const edges = this.c.edges.filter(e => set.has(e.from) || set.has(e.to));
    if (!nodes.length) return;
    this.undo.push({ nodes, edges });
    this.c.nodes = this.c.nodes.filter(n => !set.has(n.id));
    this.c.edges = this.c.edges.filter(e => !set.has(e.from) && !set.has(e.to));
    this.renderAll();
    await this.ops(ids.map(id => ({ op: 'deleteNode', id })));
    if (!quiet) tune('Card removed', 'delete');
    if (!quiet) toast(nodes.length === 1 ? 'Node deleted' : `${nodes.length} nodes deleted`, { label: 'Undo', run: () => this.undoDelete() });
  }

  async undoDelete() {
    const u = this.undo.pop(); if (!u) return;
    this.c.nodes.push(...u.nodes); this.c.edges.push(...u.edges.filter(e => !this.c.edges.some(x => x.id === e.id)));
    this.renderAll();
    await this.ops([...u.nodes.map(n => ({ op: 'addNode', node: n })), ...u.edges.map(e => ({ op: 'addEdge', edge: e }))]);
  }

  // AI needs the local server. A Drive canvas is lent to it first; with no server, say so and carry on.
  async aiReady() {
    if (this.host.state.serverless && !(await this.host.connectRelay())) { toast('Couldn’t reach the Benchroom app on this computer. Start it (with LM Studio) and try again.'); return false; }
    this.el.querySelector('.cv-banner')?.remove();
    try { await this.store.lend(); return true; }
    catch (e) { toast(`Couldn’t reach the AI relay: ${e.message}`); return false; }
  }

  async cancel(n) {
    const runId = n.generation?.runId;
    if (!runId) return toast('Can’t find the request for this node.');
    await api(`/api/runs/${runId}/cancel`, { method: 'POST' }).catch(e => toast(e.message, null, 'failure'));
  }

  // Run the parent prompt again; the failed node is replaced.
  async retry(n) {
    const pid = this.parentOf(n.id), parent = this.node(pid);
    if (!parent) return toast('Nothing to retry from: the message this answered is gone.');
    this.c.nodes = this.c.nodes.filter(x => x.id !== n.id);
    this.c.edges = this.c.edges.filter(e => e.to !== n.id && e.from !== n.id);
    this.renderAll();
    await this.ops([{ op: 'deleteNode', id: n.id }]);
    this.select(parent.id);
    if (!(await this.aiReady())) return;
    const r = await api('/api/run', { method: 'POST', body: { request: { canvasId: this.c.id, parentId: parent.id, text: parent.text, memory: await memoryText() } } }).catch(e => { toast(e.message, null, 'failure'); return null; });
    if (r?.runId) { (this.myRuns ||= new Set()).add(r.runId); this.pendingSelect = { runId: r.runId, promptId: parent.id }; }
  }

  moreMenu(n, anchor) {
    const ro = this.readOnly;
    menu(anchor, [
      this.editable(n) ? { label: 'Edit text', icon: 'edit', disabled: ro, run: () => this.edit(n) } : null,
      n.text?.trim() ? { label: 'Send to tasks…', icon: 'task', run: () => this.makeTask([n]) } : null,
      { label: 'Copy text', icon: 'copy', run: () => navigator.clipboard.writeText(n.text || '').then(() => toast('Copied')) },
      (n.collapsed || (this.els.get(n.id)?.querySelector('.nt')?.offsetHeight || 0) > 48) && { label: n.collapsed ? 'Expand' : 'Collapse', icon: n.collapsed ? 'expand' : 'collapse', disabled: ro, run: () => this.patch(n, { collapsed: !n.collapsed }) },
      n.generation?.runId && this.panel && !isPhone() ? { label: 'Show in Inspector', icon: 'inspector', run: () => this.inspect(n.generation.runId) } : null,
      n.type === 'prompt' && n.text?.trim() ? { label: 'Save as slash command', icon: 'star', run: () => { promptDialog({ title: 'Save as a slash command', label: 'Letters and dashes. You will type it after a / in the chat box.', value: suggestTitle(n.text, 24).toLowerCase() }).then(name => { const s = name && savePrompt(name, n.text); if (s) toast(`Saved. Type /${s} in the chat box.`); }); } } : null,
      n.history?.length && this.editable(n) ? { label: `Earlier versions (${n.history.length})`, icon: 'retry', run: () => this.historyMenu(n, anchor) } : null,
      '-',
      this.isMaster(n) ? { label: 'Erase and restart', icon: 'retry', danger: true, disabled: ro, run: () => this.restart() } : { label: 'Delete', icon: 'trash', danger: true, disabled: ro, run: () => this.remove([n.id]) },
    ].filter(Boolean));
  }

  historyMenu(n, anchor) {
    menu(anchor, [{ head: 'Restore an earlier version' }, ...n.history.slice().reverse().slice(0, 12).map(t => ({
      label: t.replace(/\s+/g, ' ').slice(0, 60) || '(empty)', run: () => this.patch(n, { text: t }),
    }))]);
  }

  async addFrame() {
    if (this.readOnly) return;
    const n = this.node(this.sel);
    let f;
    if (n) f = { x: n.x - 40, y: n.y - 60, w: n.w + 80, h: (n.h || 120) + 100 };
    else { const c = this.toWorld(this.stage.getBoundingClientRect().left + this.visW() / 2, this.stage.getBoundingClientRect().top + this.stage.clientHeight / 2); f = { x: c.x - 300, y: c.y - 200, w: 600, h: 400 }; }
    const frame = { id: newId('f'), title: 'Frame', color: null, ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, Math.round(v)])) };
    this.c.frames.push(frame);
    const inside = this.c.nodes.filter(x => this.frameAt(x)?.id === frame.id);
    for (const x of inside) x.frameId = frame.id;
    this.renderFrames(); tune('Framed', 'add');
    await this.ops([{ op: 'addFrame', frame }, ...inside.map(x => ({ op: 'patchNode', id: x.id, patch: { frameId: frame.id }, noHistory: true }))]);
  }

  async deleteFrame(f) {
    this.c.frames = this.c.frames.filter(x => x.id !== f.id);
    for (const n of this.c.nodes) if (n.frameId === f.id) n.frameId = null;
    this.renderFrames();
    await this.ops([{ op: 'deleteFrame', id: f.id }]);
  }

  // The frame a node belongs to: the last-drawn frame containing its centre.
  frameAt(n) {
    const cx = n.x + n.w / 2, cy = n.y + (n.h || 120) / 2;
    return [...this.c.frames].reverse().find(f => cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h) || null;
  }

  // ---------- input ----------
  bindInput() {
    const st = this.stage;
    // as on every canvas (canvas-input.js): a trackpad as in Figma, a mouse wheel zooms
    this.el.addEventListener('wheel', e => {
      const zoom = e.ctrlKey || e.metaKey, move = wheelMove(e);
      if (!zoom && e.target.closest?.('.side, .cv-find, .sel-actions')) return;
      // Over a box that scrolls (the chat box, a note you are editing): the wheel scrolls that box, not the canvas.
      const sc = e.target.closest?.('textarea, .writer, .ctx-body, .side');
      if (sc && !zoom && sc.scrollHeight > sc.clientHeight + 1 && ((e.deltaY < 0 && sc.scrollTop > 0) || (e.deltaY > 0 && sc.scrollTop + sc.clientHeight < sc.scrollHeight - 1))) return;
      e.preventDefault(); this.stopFly();
      const r = st.getBoundingClientRect();
      if (move.zoom) return this.zoomAt(move.zoom, e.clientX - r.left, e.clientY - r.top);
      this.view.x -= move.dx; this.view.y -= move.dy; this.applyView(); this.saveViewSoon();
    }, { passive: false });

    st.addEventListener('pointerdown', e => { this.stopFly(); this.pointerDown(e); });
    st.addEventListener('pointermove', e => this.pointerMove(e));
    st.addEventListener('pointerup', e => this.pointerUp(e));
    st.addEventListener('pointercancel', e => this.pointerUp(e));
    st.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
    st.addEventListener('dblclick', e => {
      if (this.readOnly) return;
      const nodeEl = e.target.closest('.node');
      if (nodeEl) { if (!e.target.closest('.nf, textarea, .qt-h, .qt-barwrap')) this.edit(this.node(nodeEl.dataset.id), { selectAll: false }); return; }
      if (e.target.closest('.frame .fbar')) return;
      // One double-click on empty canvas = one note. Clicking away from a note you were typing in only finishes it.
      if (this.stage.querySelector('.node.editing') || Date.now() - (this.lastEditEnd || 0) < 700) return;
      this.addNote(this.toWorld(e.clientX, e.clientY));
    });

    const key = e => {
      if (!this.el.getClientRects().length) return; // this tab is in the background
      const typing = e.target.closest?.('textarea, input, [contenteditable]:not([contenteditable="false"])');
      if (e.type === 'keyup') { if (e.code === 'Space') { this.space = false; st.classList.remove('space'); } return; }
      if (typing) return;
      const sn = this.node(this.sel);
      if (sn?.type === 'text' && !this.readOnly && !e.ctrlKey && !e.metaKey && !e.altKey) { // selected text: Enter edits it, typing a letter replaces it
        if (e.key === 'Enter') { e.preventDefault(); this.edit(sn, { selectAll: true }); return; }
        if (e.key.length === 1 && e.code !== 'Space') { e.preventDefault(); this.edit(sn, { replace: e.key }); return; }
      }
      if (e.code === 'Space') { this.space = true; st.classList.add('space'); e.preventDefault(); return; }
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && ['Digit0', 'Digit1', 'Digit2'].includes(e.code)) {
        e.preventDefault();
        if (e.code === 'Digit0') this.zoomAt(1 / this.view.z);
        else if (e.code === 'Digit1') this.fit();
        else { const n = this.node(this.sel); if (n) { const z = Math.min(1.5, Math.max(ZMIN, Math.min((this.visW() - 160) / n.w, (this.stage.clientHeight - 260) / (n.h || 120)))); this.centerOn(n.x + n.w / 2, n.y + (n.h || 120) / 2, z); this.saveViewSoon(); } }
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        if (e.key === 'd' || e.key === 'D') { e.preventDefault(); this.duplicate(); return; }
        if (e.key === 'z') { e.preventDefault(); this.undoDelete(); }
        if (e.key === '0') { e.preventDefault(); this.zoomAt(1 / this.view.z); }
        if (e.key === '=' || e.key === '+') { e.preventDefault(); this.zoomAt(1.25); }
        if (e.key === '-') { e.preventDefault(); this.zoomAt(0.8); }
        return;
      }
      if (e.key === 'h' || e.key === 'H') { this.hand = true; st.classList.add('space'); }          // hand tool: drag anywhere to pan
      else if (e.key === 'v' || e.key === 'V') { this.hand = false; st.classList.remove('space'); } // select tool
      else if (e.key === 'n' || e.key === 'N' || e.key === 's' || e.key === 'S') this.addNote();      // sticky note, like FigJam's S
      else if (e.key === '+' || e.key === '=') this.zoomAt(1.25);
      else if (e.key === '-' || e.key === '_') this.zoomAt(0.8);
      else if (e.key.startsWith('Arrow') && this.sel && !this.readOnly) { e.preventDefault(); this.nudge(e); }
      else if (e.key === 'g' || e.key === 'G') this.toggleGraph();
      else if (e.key === 'i' || e.key === 'I') { if (this.sideEl) this.toggleSide(); else toast('The Inspector needs the Benchroom app on this computer.'); }
      else if (e.key === 'f' || e.key === 'F') this.fit();
      else if ((e.key === 'Delete' || e.key === 'Backspace') && this.multi.size && !this.readOnly) { e.preventDefault(); this.deleteMulti(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel && !this.readOnly) { if (this.isMaster(this.node(this.sel))) this.restart(); else this.remove([this.sel]); }
      else if (e.key === 'Enter') { e.preventDefault(); this.sel ? this.replyTo(this.node(this.sel)) : this.newThought(); }
      else if (e.key === 'Escape') { if (this.picking) this.setPicking(false); else if (this.multi.size) this.pickMulti([]); else if (this.replying) this.closeReply(); else { this.clearTextSelection(); this.select(null); } }
    };
    addEventListener('keydown', key); addEventListener('keyup', key);
    this.offs.push(() => { removeEventListener('keydown', key); removeEventListener('keyup', key); });
    const onResize = () => { this.applyView(); };
    addEventListener('resize', onResize); this.offs.push(() => removeEventListener('resize', onResize));
  }

  pointerDown(e) {
    (this.ptrs ||= new Map()).set(e.pointerId, { x: e.clientX, y: e.clientY });
    // pressing anywhere outside the text you are typing in finishes it (the gestures below cancel the browser's own blur)
    const typing = this.stage.querySelector('.node.editing');
    if (typing && !typing.contains(e.target)) document.activeElement?.blur?.();
    if (this.ptrs.size === 2) { // two fingers: pinch to zoom, drag to pan
      this.gesture = null; this.stage.classList.remove('panning');
      const [a, b] = [...this.ptrs.values()];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      return;
    }
    if (e.target.closest('.cv-dock, .topbar, .cv-zoom, .cv-toolbar, .cv-selbar, .side, .menu, .sheets')) return;
    // Pan calls preventDefault, which keeps focus where it was: leave the composer by hand so G, I, F work.
    if (this.titleEl?.isContentEditable) this.titleEl.blur();
    if (document.activeElement === this.input && !e.target.closest('textarea, input, [contenteditable="true"]')) this.input.blur();
    const ae = document.activeElement; // pan stops the browser moving focus, so a note being typed in must be left by hand
    if (ae?.matches?.('textarea.edit') && !e.target.closest('textarea.edit')) ae.blur();
    const nodeEl = e.target.closest('.node'), frameBar = e.target.closest('.fbar'), resize = e.target.closest('.fresize');
    // Ctrl (or the Select tool): a tap adds or removes a card, a drag draws a rectangle
    const empty = !nodeEl && !frameBar && !resize;
    if (e.button === 0 && (e.ctrlKey || e.metaKey || this.picking || (empty && e.pointerType === 'mouse')) && !this.space && !this.hand && !e.target.closest('.node.editing, button')) {
      e.preventDefault();
      if (empty) this.clearTextSelection();
      const r = this.stage.getBoundingClientRect(), add = e.shiftKey || this.picking;
      this.gesture = { kind: 'marquee', sx: e.clientX, sy: e.clientY, moved: false, add, base: add ? [...this.multi, ...(this.sel ? [this.sel] : [])] : [], clickId: nodeEl?.dataset.id || null, box: h('div.cv-marquee'), r };
      this.stage.append(this.gesture.box); this.stage.setPointerCapture(e.pointerId);
      return;
    }
    const pan = e.button === 1 || (e.button === 0 && (this.space || this.hand || empty));
    if (pan) {
      e.preventDefault();
      // the pan gesture stops the browser's own click-to-deselect, so clearing a text selection (and its Ask/Reply bar) is done here
      if (e.button === 0 && !nodeEl) this.clearTextSelection();
      this.gesture = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: this.view.x, vy: this.view.y, moved: false };
      this.stage.classList.add('panning');
      this.stage.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0 || this.readOnly) { if (nodeEl) this.select(nodeEl.dataset.id); return; }
    if (nodeEl) {
      const n = this.node(nodeEl.dataset.id);
      const wasSel = this.sel === n.id;
      this.select(n.id);
      // A card is dragged from anywhere on it (user, 2026-12-29). Once it is selected its words are for selecting; a finger
      // drags by the head only, so it can still scroll over a card.
      const onWords = e.target.closest('.nb') && !e.target.matches('.nb');
      if (n.type === 'text' ? (e.detail > 1 || nodeEl.classList.contains('editing'))
        : (e.target.closest('button, a, input, textarea, [contenteditable="true"]') || (e.pointerType === 'touch' ? !e.target.closest('.nh') : wasSel && onWords))) return;
      if (n.pinned || this.isMaster(n)) return; // pinned (and the first question) stay where they are
      this.gesture = { kind: 'node', n, el: nodeEl, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y, moved: false, wasSel };
    } else if (frameBar && !e.target.closest('.fx, [contenteditable="true"]')) {
      const f = this.c.frames.find(x => x.id === frameBar.parentElement.dataset.frame);
      const members = this.c.nodes.filter(n => n.frameId === f.id).map(n => ({ n, ox: n.x, oy: n.y }));
      this.gesture = { kind: 'frame', f, el: frameBar.parentElement, sx: e.clientX, sy: e.clientY, ox: f.x, oy: f.y, members, moved: false };
    } else if (resize) {
      const f = this.c.frames.find(x => x.id === resize.parentElement.dataset.frame);
      BLEEPS.resize();
      this.gesture = { kind: 'resize', f, el: resize.parentElement, sx: e.clientX, sy: e.clientY, ow: f.w, oh: f.h, moved: false };
    } else return;
    e.preventDefault();
    this.stage.setPointerCapture(e.pointerId);
  }

  pointerMove(e) {
    if (this.ptrs?.has(e.pointerId)) this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pinch && this.ptrs.size === 2) {
      const [a, b] = [...this.ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, r = this.stage.getBoundingClientRect();
      this.view.x += mx - this.pinch.mx; this.view.y += my - this.pinch.my;
      this.zoomAt(d / this.pinch.d, mx - r.left, my - r.top);
      this.pinch = { d, mx, my };
      return;
    }
    const g = this.gesture; if (!g) return;
    const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
    if (g.kind === 'marquee') {
      if (!g.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
      g.moved = true;
      const x0 = Math.min(g.sx, e.clientX) - g.r.left, y0 = Math.min(g.sy, e.clientY) - g.r.top, x1 = Math.max(g.sx, e.clientX) - g.r.left, y1 = Math.max(g.sy, e.clientY) - g.r.top;
      Object.assign(g.box.style, { left: x0 + 'px', top: y0 + 'px', width: (x1 - x0) + 'px', height: (y1 - y0) + 'px' });
      const a = this.toWorld(g.sx, g.sy), b = this.toWorld(e.clientX, e.clientY);
      this.pickMulti([...new Set([...g.base, ...this.nodesIn(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y))])]);
      return;
    }
    if (!g.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
    if (!g.moved && (g.kind === 'node' || g.kind === 'frame')) tune('Pick up card', 'lift');
    g.moved = true;
    const z = this.view.z;
    if (g.kind === 'pan') { this.view.x = g.vx + dx; this.view.y = g.vy + dy; this.applyView(); }
    else if (g.kind === 'node') { g.n.x = Math.round(g.ox + dx / z); g.n.y = Math.round(g.oy + dy / z); g.el.classList.add('dragging'); this.place(g.el, g.n); this.renderEdges(); }
    else if (g.kind === 'frame') {
      g.f.x = Math.round(g.ox + dx / z); g.f.y = Math.round(g.oy + dy / z);
      g.el.style.left = g.f.x + 'px'; g.el.style.top = g.f.y + 'px';
      for (const m of g.members) { m.n.x = Math.round(m.ox + dx / z); m.n.y = Math.round(m.oy + dy / z); this.place(this.els.get(m.n.id), m.n); }
      this.renderEdges();
    } else if (g.kind === 'resize') {
      g.f.w = Math.max(160, Math.round(g.ow + dx / z)); g.f.h = Math.max(100, Math.round(g.oh + dy / z));
      g.el.style.width = g.f.w + 'px'; g.el.style.height = g.f.h + 'px';
    }
  }

  async pointerUp(e) {
    this.ptrs?.delete(e.pointerId);
    if (this.pinch) { if (this.ptrs.size < 2) { this.pinch = null; this.saveViewSoon(); } return; }
    const g = this.gesture; this.gesture = null;
    this.stage.classList.remove('panning');
    if (!g) return;
    if (g.kind === 'marquee') {
      g.box.remove();
      if (!g.moved && g.clickId) { // Ctrl+click: add or remove one card
        const cur = new Set([...this.multi, ...(this.sel ? [this.sel] : [])]);
        cur.has(g.clickId) ? cur.delete(g.clickId) : cur.add(g.clickId);
        this.pickMulti([...cur]);
      } else if (!g.moved && !g.add) { this.pickMulti([]); this.select(null); }
      if (this.multi.size === 1 && !this.picking) { const only = [...this.multi][0]; this.select(only); } // one card is the ordinary selection
      return;
    }
    if (g.kind === 'pan') { if (g.moved) this.saveViewSoon(); else if (!e.target.closest('.node, .frame')) this.select(null); return; }
    if (!g.moved) { if (g.kind === 'node' && g.n.type === 'text' && g.wasSel && !e.target.closest('.qt-h, .qt-barwrap')) this.edit(g.n); return; } // a click on text that was already selected types into it
    if (g.kind === 'node' || g.kind === 'frame') tune('Put down card', 'drop');
    if (g.kind === 'node') {
      g.el.classList.remove('dragging');
      const fr = this.frameAt(g.n);
      g.n.frameId = fr ? fr.id : null;
      this.drawMinimapSoon();
      await this.ops([{ op: 'patchNode', id: g.n.id, patch: { x: g.n.x, y: g.n.y, frameId: g.n.frameId }, noHistory: true }]);
    } else if (g.kind === 'frame') {
      this.drawMinimapSoon();
      await this.ops([{ op: 'patchFrame', id: g.f.id, patch: { x: g.f.x, y: g.f.y } }, ...g.members.map(m => ({ op: 'patchNode', id: m.n.id, patch: { x: m.n.x, y: m.n.y }, noHistory: true }))]);
    } else if (g.kind === 'resize') {
      // Membership follows the new size: nodes now inside join, nodes now outside leave.
      const ops = [{ op: 'patchFrame', id: g.f.id, patch: { w: g.f.w, h: g.f.h } }];
      for (const n of this.c.nodes) {
        const fr = this.frameAt(n), want = fr ? fr.id : null;
        if (want !== n.frameId) { n.frameId = want; ops.push({ op: 'patchNode', id: n.id, patch: { frameId: want }, noHistory: true }); }
      }
      this.drawMinimapSoon();
      await this.ops(ops);
    }
  }
}
