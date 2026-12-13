// Canvas screen: an infinite canvas of nodes, curved edges and frames, the composer, and the
// right-side panel (Inspector). Every change goes to a store (stores.js) as ops: a Drive file for canvases made in
// the web app, or the local server for vault canvases. Changes made elsewhere (the pipeline) are merged in.
import { api, h, icon, markdown, menu, toast, autosize, closeMenu } from '../ui.js';
import { topbar } from '../settings.js';
import { GraphView, GRAPH_Z } from './graph.js';
import { Minimap } from './minimap.js';
import { look, shapeSvg, hl, trace } from '../shapes.js';
import { ServerStore, DriveStore } from './stores.js';
import { ensurePages } from './canvas-ops.js';

const ZMIN = 0.1, ZMAX = 3;
const REPLY_TYPES = new Set(['reply', 'voiceReply', 'lensReply', 'summary', 'argument', 'rebuttal', 'judgeSummary', 'outcome', 'counter']);
const WHO = { prompt: 'You', note: 'Note', reply: 'Model', summary: 'Summary', voiceReply: 'Voice', lensReply: 'Lens', scene: 'Scene', argument: 'Argument',
  rebuttal: 'Rebuttal', choice: 'Choice', outcome: 'Outcome', claim: 'Claim', evidence: 'Evidence', counter: 'Counter', judgeSummary: 'Judge', matrixCell: 'Cell' };
const STATUS_TEXT = { queued: 'queued', streaming: 'writing…', error: 'error', cancelled: 'cancelled', idle: '' };
const newId = p => `${p}_${crypto.randomUUID()}`;
const readOnlyOf = s => s.readOnly;

export async function renderCanvas(root, host, id) {
  const screen = new CanvasScreen(host, id, /^c_/.test(id) ? new ServerStore(id) : new DriveStore(id));
  await screen.mount(root);
  return () => screen.destroy();
}

class CanvasScreen {
  constructor(host, id, store) {
    this.host = host; this.id = id; this.store = store;
    this.els = new Map(); this.sel = null; this.space = false; this.undo = [];
    this.offs = []; this.timers = {};
  }

  // ---------- setup ----------
  async mount(root) {
    const { canvas, readOnly } = await this.store.load();
    this.c = canvas; this.readOnly = readOnly;
    this.view = { x: canvas.view?.x ?? 0, y: canvas.view?.y ?? 0, z: canvas.view?.zoom ?? 1 };
    document.title = `${canvas.title} — Open Benchroom`;

    this.stage = h('div.cv-stage');
    this.world = h('div.cv-world');
    this.framesEl = h('div.cv-frames');
    this.edgesEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.edgesEl.setAttribute('class', 'cv-edges');
    this.nodesEl = h('div.cv-nodes');
    this.world.append(this.framesEl, this.edgesEl, this.nodesEl);
    const graphEl = h('canvas.cv-graph');
    this.stage.append(this.world, graphEl);

    this.el = h('div.cv', this.stage, this.buildTopbar(), this.buildZoom(), this.buildComposer(), this.buildPager());
    const mm = h('canvas.minimap', { title: 'Minimap: click to move there' });
    this.el.append(mm);
    if (this.store.kind === 'drive' && this.host.state.serverless && !this.host.state.relay) this.el.append(h('div.cv-banner', 'AI isn’t connected. Open the Open Benchroom app on this computer (with LM Studio running) and it will connect when you send a message. Writing and arranging still work.'));
    root.append(this.el);

    this.graph = new GraphView(this, graphEl);
    this.minimap = new Minimap(this, mm);
    this.buildSide();
    this.bindInput();
    this.bindEvents();
    this.renderAll();
    if (!canvas.view || (canvas.view.x === 0 && canvas.view.y === 0 && canvas.nodes.length)) this.fit(false);
    else if (!canvas.nodes.length) this.centerOn(0, 0, 1);
    this.applyView();
    this.selectDefault();
    setTimeout(() => this.input.focus(), 50);
    // Made from the home screen: its first thought is already here; ask the chosen voices now.
    if (sessionStorage.getItem('benchroom.autorun') === this.id) {
      sessionStorage.removeItem('benchroom.autorun');
      const root = canvas.nodes.find(n => n.type === 'prompt');
      if (root && !readOnlyOf(this)) this.ask(root, root.text);
    }
  }

  destroy() {
    for (const off of this.offs) off();
    for (const t of Object.values(this.timers)) clearTimeout(t);
    this.graph.destroy();
    this.panel?.destroy?.();
    this.flushView();
    this.store.detach();
    this.store.flush();
    closeMenu();
  }

  // ---------- chrome ----------
  buildTopbar() {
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
      this.c.title = t; document.title = `${t} — Open Benchroom`;
      await this.ops([{ op: 'patchCanvas', patch: { title: t } }]);
    };
    h1.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } if (e.key === 'Escape') finish(false); });
    h1.addEventListener('blur', () => finish(true));
    this.titleEl = h1;

    const modeName = id => { const m = this.host.modes.find(x => x.id === id); return m?.chip || m?.name || id; };
    this.modeChip = h('button.chip.mode-chip', { title: 'Mode: click to switch' }, modeName(this.c.mode));
    this.modeChip.onclick = () => menu(this.modeChip, [{ head: 'Mode' }, ...this.host.modes.map(m => ({
      label: m.name + (m.id === this.c.mode ? '  ✓' : ''), disabled: this.readOnly || m.id === this.c.mode,
      run: async () => { const from = this.c.mode; this.c.mode = m.id; this.modeChip.textContent = modeName(m.id); await this.ops([{ op: 'patchCanvas', patch: { mode: m.id }, from }]); },
    }))]);

    this.graphBtn = h('button.icon-btn', { title: 'Graph view (G)', html: icon('graph'), on: { click: () => this.toggleGraph() } });
    this.sideBtn = this.host.has('inspector') ? h('button.icon-btn', { title: 'Inspector (I)', html: icon('inspector'), on: { click: () => this.toggleSide() } }) : null;
    return topbar(this.host,
      h('div.tb-left', h1,
        this.readOnly ? h('span.chip.readonly-badge', { title: 'Made by a newer version of Open Benchroom' }, 'read-only') : null,
        this.c.private ? h('span.chip', { title: 'Private canvas', html: icon('lock', 13) + '<span>private</span>' }) : null,
        this.modeChip),
      h('span.grow'),
      h('div.tools',
        h('button.icon-btn', { title: 'Add a frame', html: icon('frame'), on: { click: () => this.addFrame() } }),
        h('button.icon-btn', { title: 'Fit everything (F)', html: icon('fit'), on: { click: () => this.fit() } }),
        this.graphBtn,
        this.host.has('sound') ? h('span#sound-slot') : null,
        this.sideBtn));
  }

  buildZoom() {
    this.zoomLabel = h('button.z', { title: 'Reset to 100%', on: { click: () => this.zoomAt(1 / this.view.z) } }, '100%');
    return h('div.zoomctl',
      h('button.icon-btn', { title: 'Zoom in', html: icon('plus', 16), on: { click: () => this.zoomAt(1.25) } }),
      this.zoomLabel,
      h('button.icon-btn', { title: 'Zoom out', html: icon('minus', 16), on: { click: () => this.zoomAt(0.8) } }));
  }

  // ---------- pages ----------
  // Bottom right: thumbnails of the pages, then ‹ Page 1/2 › and +. The open page lives at the top level of the canvas
  // file; the others keep their content in c.pages[i].data (see canvas-ops.js).
  buildPager() {
    this.pager = h('div.pager');
    this.renderPager();
    return this.pager;
  }

  pageList() { return this.c.pages?.length ? this.c.pages : [{ id: '', title: 'Page 1' }]; }

  renderPager() {
    const pages = this.pageList(), cur = Math.max(0, pages.findIndex(p => p.id === this.c.activePage));
    const ro = this.readOnly;
    const thumbs = pages.map((p, i) => {
      const data = i === cur ? this.c : (p.data || {});
      const b = h(`button.pg-thumb${i === cur ? '.on' : ''}`, { title: p.title || `Page ${i + 1}`, 'aria-label': p.title || `Page ${i + 1}`, on: { click: () => this.goPage(i) } }, this.thumb(data));
      b.addEventListener('dblclick', () => this.pageMenu(b, p, i));
      b.addEventListener('contextmenu', e => { e.preventDefault(); this.pageMenu(b, p, i); });
      return b;
    });
    const step = d => h('button.icon-btn', { title: d < 0 ? 'Previous page (PageUp)' : 'Next page (PageDown)', html: d < 0 ? '‹' : '›', disabled: pages.length < 2, on: { click: () => this.goPage(cur + d) } });
    const label = h('button.pg-label', { title: 'Rename or delete this page', on: { click: e => this.pageMenu(e.currentTarget, pages[cur], cur) } },
      h('span', pages[cur].title || 'Page'), h('b', `${cur + 1}/${pages.length}`));
    this.pager.replaceChildren(
      h('div.pg-thumbs', ...thumbs),
      h('div.pg-row', h('div.pg-nav', step(-1), label, step(1)),
        h('button.pg-add', { title: 'Add a page', 'aria-label': 'Add a page', html: icon('plus', 18), disabled: ro, on: { click: () => this.addPage() } })));
  }

  // A small picture of a page: its nodes as blocks, scaled to fit.
  thumb(data) {
    const c = h('canvas', { width: 80, height: 104 }), g = c.getContext('2d');
    const ns = data.nodes || [];
    if (ns.length) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const n of ns) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + n.w); y1 = Math.max(y1, n.y + (n.h || 120)); }
      const k = Math.min(64 / Math.max(1, x1 - x0), 88 / Math.max(1, y1 - y0)), ox = 8 + (64 - (x1 - x0) * k) / 2, oy = 8 + (88 - (y1 - y0) * k) / 2;
      const ink = getComputedStyle(document.documentElement).getPropertyValue('--line-2') || '#ccc';
      g.fillStyle = ink.trim();
      for (const n of ns) g.fillRect(ox + (n.x - x0) * k, oy + (n.y - y0) * k, Math.max(3, n.w * k), Math.max(3, (n.h || 120) * k));
    }
    return c;
  }

  pageMenu(anchor, p, i) {
    const ro = this.readOnly;
    menu(anchor, [
      { label: 'Rename page', icon: 'edit', disabled: ro, run: () => this.renamePage(p, i) },
      { label: 'Delete page', icon: 'trash', danger: true, disabled: ro || this.pageList().length < 2, run: () => this.deletePage(p, i) },
    ]);
  }

  async renamePage(p, i) {
    const t = prompt('Page name', p.title || `Page ${i + 1}`)?.trim();
    if (!t || t === p.title) return;
    if (!(await this.ops([{ op: 'patchPage', id: p.id, patch: { title: t } }]))) return;
    await this.afterPageChange(false);
  }

  async deletePage(p, i) {
    if (this.pageList().length < 2) return;
    if (!confirm(`Delete "${p.title || `Page ${i + 1}`}" and everything on it?`)) return;
    this.flushView();
    if (!(await this.ops([{ op: 'deletePage', id: p.id }]))) return;
    await this.afterPageChange(true);
    toast('Page deleted');
  }

  async addPage() {
    if (this.readOnly) return;
    this.flushView();
    if (!(await this.ops([{ op: 'addPage' }]))) return;
    await this.afterPageChange(true);
    this.input.focus();
  }

  async goPage(i) {
    const pages = this.pageList();
    if (i < 0 || i >= pages.length || pages[i].id === this.c.activePage || !pages[i].id) return;
    this.flushView();
    if (!(await this.ops([{ op: 'switchPage', id: pages[i].id }]))) return;
    await this.afterPageChange(true);
  }

  // Take the canvas back from the store after a page op; when the open page changed, show its content and view.
  async afterPageChange(opened) {
    const { canvas } = await this.store.load();
    this.c = canvas;
    if (opened) {
      this.view = { x: canvas.view?.x ?? 0, y: canvas.view?.y ?? 0, z: canvas.view?.zoom ?? 1 };
      this.sel = null; this.undo = [];
      this.renderAll();
      if (!canvas.nodes.length) this.centerOn(0, 0, 1);
      else if (canvas.view.x === 0 && canvas.view.y === 0) this.fit(false);
      this.applyView();
      this.selectDefault();
    }
    this.renderPager();
  }

  buildComposer() {
    this.ctxLine = h('div.ctx');
    this.input = h('textarea', { rows: 1, placeholder: this.readOnly ? 'This canvas is read-only.' : 'Write a thought, or reply to the selected node…', disabled: this.readOnly, spellcheck: true });
    this.input.addEventListener('input', () => { autosize(this.input); this.slashMenu(); });
    this.input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.send({ inspect: e.ctrlKey || e.metaKey }); }
      if (e.key === 'Escape') { this.input.blur(); }
    });
    const btn = (label, title, ic, opts) => h('button.btn.ghost.sm', { title, html: icon(ic, 14) + `<span>${label}</span>`, disabled: this.readOnly, on: { click: () => this.send(opts) } });
    this.composer = h('div.composer', this.ctxLine, this.input,
      h('div.foot', h('span.hint', 'Enter send · Shift+Enter new line · Ctrl+Enter send + Inspector'), h('span.grow'),
        btn('Dry run', 'Run stages 1–6 without calling the model', 'dry', { dryRun: true }),
        btn('Step', 'Pause before sending so you can see and edit the request', 'step', { step: true }),
        h('button.btn.primary.sm', { html: icon('send', 14) + '<span>Send</span>', disabled: this.readOnly, on: { click: () => this.send({}) } })));
    return this.composer;
  }

  // "/" in the composer lists commands.
  slashMenu() {
    const v = this.input.value;
    if (!/^\/\w*$/.test(v)) return;
    const q = v.slice(1).toLowerCase();
    const cmds = [
      { id: 'graph', title: 'Graph view', run: () => this.toggleGraph() },
      { id: 'fit', title: 'Fit everything', run: () => this.fit() },
      { id: 'frame', title: 'Add a frame', run: () => this.addFrame() },
      { id: 'note', title: 'Add a note here', run: () => this.addNote() },
      ...this.host.modes.filter(m => m.id !== this.c.mode).map(m => ({ id: `mode-${m.id}`, title: `Switch mode: ${m.name}`, run: () => this.ops([{ op: 'patchCanvas', patch: { mode: m.id }, from: this.c.mode }]).then(() => { this.c.mode = m.id; this.modeChip.textContent = m.name; }) })),
      ...this.host.commands.filter(c => c.canvas && c.run),
    ].filter(c => !q || c.id.includes(q) || c.title.toLowerCase().includes(q));
    if (!cmds.length) return;
    const r = this.input.getBoundingClientRect();
    menu({ getBoundingClientRect: () => ({ left: r.left, top: r.top - 4, bottom: r.top - 4 }) }, [{ head: 'Commands' }, ...cmds.map(c => ({ label: `/${c.id}  ${c.title}`, run: () => { this.input.value = ''; autosize(this.input); c.run(this); } }))]);
  }

  buildSide() {
    const p = this.host.panels.find(x => x.where === 'right');
    if (!p) return;
    this.sideEl = h('aside.side', { hidden: true });
    this.el.append(this.sideEl);
    this.panel = p.render(this.sideEl, { host: this.host, canvasId: this.id, screen: this, close: () => this.toggleSide(false) });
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
  isRoot(n) { return !this.c.edges.some(e => e.to === n.id) && n.type === 'prompt'; }
  // Shape and colour of a node (see ../shapes.js): the same in the cards, the graph and the minimap.
  look(n) { return look(n, this.isRoot(n), this.voices); }
  colorOf(n) { return this.look(n).color; }

  async ops(list) {
    if (this.readOnly) { toast('This canvas is read-only.'); return null; }
    try { return await this.store.applyOps(list, this.host.windowId); }
    catch (e) { toast(`Couldn’t save: ${e.message}`); this.reload(); return null; }
  }

  // Someone else changed the canvas (the pipeline, another window): fetch it again and merge.
  reloadSoon() { clearTimeout(this.timers.reload); this.timers.reload = setTimeout(() => this.reload(), 60); }
  async reload() {
    try {
      const { canvas } = await this.store.load();
      const keepView = this.view;
      const sameView = canvas.activePage === this.c.activePage;
      this.c = canvas; if (sameView) this.view = keepView; else this.view = { x: canvas.view?.x ?? 0, y: canvas.view?.y ?? 0, z: canvas.view?.zoom ?? 1 };
      if (this.titleEl.contentEditable !== 'true') this.titleEl.textContent = canvas.title;
      this.renderAll(); this.renderPager();
    } catch (e) { if (e.status === 404) { toast('This canvas was deleted.'); this.host.navigate('#/'); } }
  }

  bindEvents() {
    const mine = p => p.canvasId === this.id && p.source !== this.host.windowId;
    if (this.store.kind === 'server') {
      for (const ev of ['node.created', 'node.updated', 'node.deleted', 'edge.created', 'edge.deleted', 'frame.changed', 'canvas.updated']) {
        this.offs.push(this.host.on(ev, p => { if (mine(p)) this.reloadSoon(); }));
      }
    } else { this.store.attach(this.host); this.store.onRemote = () => this.reloadSoon(); } // a Drive canvas pulls what the pipeline wrote
    this.offs.push(this.host.on('run.finished', p => {
      const pending = this.pendingSelect;
      if (pending && pending.runId === p.runId) {
        this.pendingSelect = null;
        if (p.nodeId && this.sel === pending.promptId) setTimeout(() => this.select(p.nodeId), 120);
      }
      if (p.status === 'error' && p.error && this.myRuns?.has(p.runId)) {
        toast(p.error.code === 'offline' ? 'LM Studio isn’t running, so nothing was sent.' : p.error.code === 'over-budget' ? p.error.message : `Didn’t finish: ${p.error.message}`,
          this.panel ? { label: 'Inspector', run: () => this.inspect(p.runId) } : null);
      }
    }));
    this.offs.push(this.host.on('server', s => { if (s.up) this.reload(); }));
  }

  // ---------- rendering ----------
  renderAll() {
    this.voices = [...new Set(this.c.nodes.map(n => n.voiceName || n.lensName).filter(Boolean))];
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
    if (el.classList.contains('editing')) { this.place(el, n); return; }
    const status = n.status || 'idle';
    el.className = `node s-${status}` + (this.isRoot(n) ? ' root' : '') + (n.id === this.sel ? ' selected' : '') + (n.collapsed ? ' collapsed' : '');
    el.style.setProperty('--c', this.colorOf(n));
    this.place(el, n);

    const who = n.voiceName || n.lensName || WHO[n.type] || n.type;
    const badges = h('span.badges',
      n.private ? h('span', { title: 'Private', html: icon('lock', 14) }) : null,
      n.pinned ? h('span', { title: 'Pinned', html: icon('pin', 14) }) : null,
      n.starred ? h('span.star', { title: 'Starred', html: icon('star', 14) }) : null);
    const lk = this.look(n);
    const head = h('div.nh', h('span.mark', { html: shapeSvg(lk.shape, lk.color, 15) }), hl(who, lk.color, 'span'), badges);

    let body;
    if ((status === 'queued' || status === 'streaming') && !n.text) {
      body = h('div.nb', h('span.thinking-dots', h('i'), h('i'), h('i')), h('span.placeholder', status === 'queued' ? '  waiting for a slot' : '  the model is writing'));
    } else {
      body = h('div.nb', { html: n.text ? markdown(n.text) : '' });
      if (!n.text && status !== 'error' && status !== 'cancelled') body.append(h('span.placeholder', 'Empty'));
      if (REPLY_TYPES.has(n.type) && n.text.length > 900 && !el.dataset.expanded) body.classList.add('clamped');
    }

    const err = n.status === 'error' && n.error ? h('div.err', n.error) : null;
    const fb = (label, ic, title, run, on) => h(`button.fb${on ? '.on' : ''}`, { title, html: icon(ic) + (label ? `<span>${label}</span>` : ''), on: { click: e => { e.stopPropagation(); run(e); } } });
    const foot = h('div.nf', h('span.status', (STATUS_TEXT[status] || '') + (n.partial ? ' · partial' : '')));
    if (!this.readOnly) {
      if (status === 'queued' || status === 'streaming') foot.append(fb('Stop', 'stop', 'Stop this request', () => this.cancel(n)));
      else if (status === 'error' || status === 'cancelled') foot.append(fb('Retry', 'retry', 'Run it again', () => this.retry(n)));
      else foot.append(fb('Reply', 'reply', 'Reply to this (Enter)', () => { this.select(n.id); this.input.focus(); }));
      for (const a of this.host.nodeActions) if (!a.when || a.when(n)) foot.append(fb(a.label, a.icon || 'ask', a.title || a.label, e => a.run(n, this, e)));
      foot.append(fb('', 'pin', n.pinned ? 'Unpin' : 'Pin', () => this.patch(n, { pinned: !n.pinned }), n.pinned));
      foot.append(fb('', 'star', n.starred ? 'Unstar' : 'Star', () => this.patch(n, { starred: !n.starred }), n.starred));
    }
    foot.append(fb('', 'more', 'More', e => this.moreMenu(n, e.currentTarget)));
    const more = body.classList.contains('clamped') ? h('button.fb', { on: { click: e => { e.stopPropagation(); el.dataset.expanded = '1'; this.renderNode(n); this.measureSoon(); } } }, 'Show more') : null;
    el.replaceChildren(...[head, body, err, more, foot].filter(Boolean));
  }

  place(el, n) { el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; el.style.width = n.w + 'px'; }

  // Node heights come from the page; the canvas file keeps them so edges and layouts are right.
  measureSoon() { cancelAnimationFrame(this.timers.measure); this.timers.measure = requestAnimationFrame(() => this.measure()); }
  measure() {
    const changed = [];
    for (const n of this.c.nodes) {
      const el = this.els.get(n.id); if (!el) continue;
      const hgt = Math.round(el.offsetHeight);
      if (hgt && Math.abs(hgt - (n.h || 0)) > 3) { n.h = hgt; changed.push(n); }
    }
    if (changed.length) {
      this.renderEdges(); this.drawMinimapSoon();
      clearTimeout(this.timers.heights);
      this.timers.heights = setTimeout(() => {
        const live = changed.filter(n => this.node(n.id));
        if (live.length && !this.readOnly) this.ops(live.map(n => ({ op: 'patchNode', id: n.id, patch: { h: n.h }, noHistory: true })));
      }, 600);
    }
  }

  renderEdges() {
    const ns = 'http://www.w3.org/2000/svg';
    this.edgesEl.replaceChildren();
    for (const e of this.c.edges) {
      const a = this.node(e.from), b = this.node(e.to);
      if (!a || !b) continue;
      // From the parent's bottom to the child's top; when the child sits above, from top to bottom instead.
      const up = b.y + (b.h || 120) < a.y;
      const x1 = a.x + a.w / 2, y1 = up ? a.y : a.y + (a.h || 120), x2 = b.x + b.w / 2, y2 = up ? b.y + (b.h || 120) : b.y;
      // A circuit-like trace: down, 45°, down.
      const d = trace(x1, y1, x2, y2, true).map(([x, y], i) => `${i ? 'L' : 'M'}${Math.round(x)},${Math.round(y)}`).join(' ');
      const path = document.createElementNS(ns, 'path'); path.setAttribute('d', d); path.setAttribute('class', `e k-${e.kind}`);
      const hit = document.createElementNS(ns, 'path'); hit.setAttribute('d', d); hit.setAttribute('class', 'hit');
      const label = e.label || ({ reply: 'reply', lens: 'lens', voice: 'voice' }[e.kind] || e.kind);
      hit.addEventListener('pointerenter', ev => this.showEdgeLabel(label, ev));
      hit.addEventListener('pointermove', ev => this.showEdgeLabel(label, ev));
      hit.addEventListener('pointerleave', () => this.edgeTip?.remove());
      this.edgesEl.append(path, hit);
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
    this.framesEl.replaceChildren();
    for (const f of this.c.frames) {
      const title = h('span.ftitle', { title: 'Double-click to rename' }, f.title || 'Frame');
      const el = h('div.frame', { 'data-frame': f.id, style: { left: f.x + 'px', top: f.y + 'px', width: f.w + 'px', height: f.h + 'px' } },
        h('div.fbar', title, this.readOnly ? null : h('button.fx', { title: 'Delete frame (keeps its nodes)', html: icon('x', 14), on: { click: e => { e.stopPropagation(); this.deleteFrame(f); } } })),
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

  drawMinimapSoon() { if (this.timers.mm) return; this.timers.mm = requestAnimationFrame(() => { this.timers.mm = 0; this.minimap.draw(); }); }

  // ---------- view ----------
  applyView() {
    const v = this.view;
    this.world.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.z})`;
    this.stage.style.backgroundSize = `${20 * v.z}px ${20 * v.z}px`;
    this.stage.style.backgroundPosition = `${v.x}px ${v.y}px`;
    const graph = v.z < GRAPH_Z;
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
    const W = this.visW() - 120, H = this.stage.clientHeight - 260;
    const z = Math.min(1, Math.max(ZMIN, Math.min(W / (x1 - x0), H / (y1 - y0))));
    this.view.z = z;
    this.view.x = 60 + (W - (x1 - x0) * z) / 2 - x0 * z;
    this.view.y = 80 + (H - (y1 - y0) * z) / 2 - y0 * z;
    this.applyView();
    if (save) this.saveViewSoon();
  }

  toggleGraph() {
    if (this.view.z < GRAPH_Z) {
      const n = this.node(this.sel) || this.c.nodes[0];
      if (n) this.centerOn(n.x + n.w / 2, n.y + (n.h || 120) / 2, 1); else this.centerOn(0, 0, 1);
    } else {
      const cx = (this.visW() / 2 - this.view.x) / this.view.z, cy = (this.stage.clientHeight / 2 - this.view.y) / this.view.z;
      this.centerOn(cx, cy, 0.3);
    }
    this.saveViewSoon();
  }

  diveTo(n) { this.select(n.id); this.centerOn(n.x + n.w / 2, n.y + (n.h || 120) / 2, 1); this.saveViewSoon(); }

  toWorld(cx, cy) { const r = this.stage.getBoundingClientRect(); return { x: (cx - r.left - this.view.x) / this.view.z, y: (cy - r.top - this.view.y) / this.view.z }; }

  // ---------- selection & composer context ----------
  select(id) {
    const prev = this.sel;
    this.sel = id;
    if (prev) this.els.get(prev)?.classList.remove('selected');
    if (id) this.els.get(id)?.classList.add('selected');
    this.updateCtx();
    this.drawMinimapSoon();
  }

  selectDefault() {
    // Continue where the thread ends: the newest node with no children.
    const leaves = this.c.nodes.filter(n => !this.c.edges.some(e => e.from === n.id));
    leaves.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    if (leaves[0]) this.select(leaves[0].id);
  }

  updateCtx() {
    const n = this.node(this.sel);
    if (!this.ctxLine) return;
    if (n) {
      const t = String(n.text || '').replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').slice(0, 90);
      this.ctxLine.replaceChildren(h('span', 'Replying to'), h('b', `${n.voiceName || n.lensName || WHO[n.type] || ''}: ${t || '…'}`),
        h('button', { title: 'Start a new thought instead', on: { click: () => { this.select(null); this.input.focus(); } } }, 'New thought'));
    } else this.ctxLine.replaceChildren(h('span', this.c.nodes.length ? 'New thought on this canvas' : 'Start with one thought'));
  }

  // ---------- actions ----------
  placeChild(parent, w) {
    const kids = this.c.edges.filter(e => e.from === parent.id).length;
    const side = kids % 2 ? 1 : -1, step = Math.ceil(kids / 2);
    const ph = this.els.get(parent.id)?.offsetHeight || parent.h || 120;
    return this.freeSpot({ x: parent.x + (parent.w - w) / 2 + side * step * (w + 40), y: parent.y + ph + 80 }, w, 160, side);
  }

  // Moves a new box sideways (dir 1 = right, -1 = left) until it overlaps no node. Uses drawn heights.
  freeSpot(pos, w, hgt, dir = 1) {
    const gap = 24;
    const boxes = this.c.nodes.map(n => ({ x: n.x, y: n.y, w: n.w || 320, h: this.els.get(n.id)?.offsetHeight || n.h || 120 }));
    const hits = p => boxes.find(b => p.x < b.x + b.w + gap && p.x + w + gap > b.x && p.y < b.y + b.h + gap && p.y + hgt + gap > b.y);
    const p = { ...pos };
    for (let i = 0; i < 40; i++) {
      const b = hits(p);
      if (!b) return p;
      p.x = dir > 0 ? b.x + b.w + gap : b.x - w - gap;
    }
    return pos;
  }

  async send({ dryRun = false, step = false, inspect = false } = {}) {
    const text = this.input.value.trim();
    if (!text || this.readOnly) return;
    const parent = this.node(this.sel);
    const w = parent ? 380 : 460;
    let pos;
    if (parent) pos = this.placeChild(parent, w);
    else {
      const c = this.toWorld(this.stage.getBoundingClientRect().left + this.visW() / 2, this.stage.getBoundingClientRect().top + this.stage.clientHeight / 2 - 80);
      pos = this.freeSpot({ x: c.x - w / 2, y: c.y - 60 }, w, 120);
    }
    const node = { id: newId('n'), type: 'prompt', text, x: Math.round(pos.x), y: Math.round(pos.y), w, h: 90, status: 'done' };
    const ops = [{ op: 'addNode', node }];
    if (parent) ops.push({ op: 'addEdge', edge: { id: newId('e'), from: parent.id, to: node.id, label: '', kind: 'reply' } });
    // The first thought names an untitled canvas (the user can still rename it).
    if (!parent && !this.c.nodes.length && this.c.title === 'Untitled') {
      const t = text.replace(/\s+/g, ' ').slice(0, 60).trim();
      ops.push({ op: 'patchCanvas', patch: { title: t } });
      this.c.title = t; this.titleEl.textContent = t; document.title = `${t} — Open Benchroom`;
    }
    this.c.nodes.push({ ...node, createdAt: new Date().toISOString(), tags: [], history: [] });
    if (parent) this.c.edges.push(ops[1].edge);
    this.input.value = ''; autosize(this.input);
    this.renderAll();
    this.select(node.id);
    if (!(await this.ops(ops))) return;
    await this.ask(node, text, { dryRun, step, inspect });
  }

  // Ask the model about a prompt node: once as itself, or once per voice the canvas has (see the home screen).
  async ask(node, text, { dryRun = false, step = false, inspect = false } = {}) {
    if (!(await this.aiReady())) return;
    const voices = this.c.voices?.length ? this.c.voices : [null];
    try {
      for (const v of voices) {
        const request = { canvasId: this.c.id, parentId: node.id, text };
        if (v) request.voiceDef = v;
        const r = await api('/api/run', { method: 'POST', body: { request, dryRun, step } });
        if (!r.runId) continue;
        (this.myRuns ||= new Set()).add(r.runId);
        if (!dryRun && !step && !this.pendingSelect) this.pendingSelect = { runId: r.runId, promptId: node.id };
        if (voices.length === 1 && inspect) this.inspect(r.runId, 'send');
        else if (voices.length === 1 && (dryRun || step)) this.inspect(r.runId, step ? 'budget' : null);
      }
      if (dryRun) toast('Dry run: stages 1–6 recorded, nothing sent.');
    } catch (e) { toast(`Couldn’t start: ${e.message}`); }
  }

  async addNote(at) {
    const p = at || this.toWorld(this.stage.getBoundingClientRect().left + this.visW() / 2, this.stage.getBoundingClientRect().top + this.stage.clientHeight / 2);
    const node = { id: newId('n'), type: 'note', text: '', x: Math.round(p.x - 160), y: Math.round(p.y - 40), w: 320, h: 100, status: 'done' };
    this.c.nodes.push({ ...node, tags: [], history: [] });
    this.renderAll();
    await this.ops([{ op: 'addNode', node }]);
    this.select(node.id);
    this.edit(this.node(node.id));
  }

  async patch(n, patch) {
    Object.assign(n, patch);
    this.renderNode(n); this.measureSoon();
    await this.ops([{ op: 'patchNode', id: n.id, patch, noHistory: !('text' in patch) }]);
  }

  edit(n) {
    if (this.readOnly || !n) return;
    const el = this.els.get(n.id); if (!el) return;
    const ta = h('textarea.edit', { value: n.text });
    el.classList.add('editing');
    el.querySelector('.nb')?.replaceWith(ta);
    autosize(ta, 2000); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.addEventListener('input', () => { autosize(ta, 2000); this.measureSoon(); });
    const done = async save => {
      el.classList.remove('editing');
      const t = ta.value;
      if (save && t !== n.text) await this.patch(n, { text: t });
      else { this.renderNode(n); this.measureSoon(); }
    };
    ta.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); done(false); } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ta.blur(); } e.stopPropagation(); });
    ta.addEventListener('blur', () => done(true), { once: true });
  }

  async remove(ids) {
    const set = new Set(ids);
    const nodes = this.c.nodes.filter(n => set.has(n.id));
    const edges = this.c.edges.filter(e => set.has(e.from) || set.has(e.to));
    if (!nodes.length) return;
    this.undo.push({ nodes, edges });
    this.c.nodes = this.c.nodes.filter(n => !set.has(n.id));
    this.c.edges = this.c.edges.filter(e => !set.has(e.from) && !set.has(e.to));
    this.renderAll();
    await this.ops(ids.map(id => ({ op: 'deleteNode', id })));
    toast(nodes.length === 1 ? 'Node deleted' : `${nodes.length} nodes deleted`, { label: 'Undo', run: () => this.undoDelete() });
  }

  async undoDelete() {
    const u = this.undo.pop(); if (!u) return;
    this.c.nodes.push(...u.nodes); this.c.edges.push(...u.edges.filter(e => !this.c.edges.some(x => x.id === e.id)));
    this.renderAll();
    await this.ops([...u.nodes.map(n => ({ op: 'addNode', node: n })), ...u.edges.map(e => ({ op: 'addEdge', edge: e }))]);
  }

  // AI needs the local server. A Drive canvas is lent to it first; with no server, say so and carry on.
  async aiReady() {
    if (this.host.state.serverless && !(await this.host.connectRelay())) { toast('Couldn’t reach the Open Benchroom app on this computer. Start it (with LM Studio) and try again.'); return false; }
    this.el.querySelector('.cv-banner')?.remove();
    try { await this.store.lend(); return true; }
    catch (e) { toast(`Couldn’t reach the AI relay: ${e.message}`); return false; }
  }

  async cancel(n) {
    const runId = n.generation?.runId;
    if (!runId) return toast('Can’t find the request for this node.');
    await api(`/api/runs/${runId}/cancel`, { method: 'POST' }).catch(e => toast(e.message));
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
    const r = await api('/api/run', { method: 'POST', body: { request: { canvasId: this.c.id, parentId: parent.id, text: parent.text } } }).catch(e => { toast(e.message); return null; });
    if (r?.runId) { (this.myRuns ||= new Set()).add(r.runId); this.pendingSelect = { runId: r.runId, promptId: parent.id }; }
  }

  moreMenu(n, anchor) {
    const ro = this.readOnly;
    menu(anchor, [
      { label: 'Edit text', icon: 'edit', disabled: ro, run: () => this.edit(n) },
      { label: 'Copy text', icon: 'copy', run: () => navigator.clipboard.writeText(n.text || '').then(() => toast('Copied')) },
      { label: n.collapsed ? 'Expand' : 'Collapse', icon: n.collapsed ? 'expand' : 'collapse', disabled: ro, run: () => this.patch(n, { collapsed: !n.collapsed }) },
      n.generation?.runId && this.panel ? { label: 'Show in Inspector', icon: 'inspector', run: () => this.inspect(n.generation.runId) } : null,
      n.history?.length ? { label: `Earlier versions (${n.history.length})`, icon: 'retry', run: () => this.historyMenu(n, anchor) } : null,
      '-',
      { label: 'Delete', icon: 'trash', danger: true, disabled: ro, run: () => this.remove([n.id]) },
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
    this.renderFrames();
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
    st.addEventListener('wheel', e => {
      e.preventDefault();
      const r = st.getBoundingClientRect();
      const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      this.zoomAt(k, e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });

    st.addEventListener('pointerdown', e => this.pointerDown(e));
    st.addEventListener('pointermove', e => this.pointerMove(e));
    st.addEventListener('pointerup', e => this.pointerUp(e));
    st.addEventListener('pointercancel', e => this.pointerUp(e));
    st.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
    st.addEventListener('dblclick', e => {
      if (this.readOnly) return;
      const nodeEl = e.target.closest('.node');
      if (nodeEl) { if (!e.target.closest('.nf, textarea')) this.edit(this.node(nodeEl.dataset.id)); return; }
      if (e.target.closest('.frame .fbar')) return;
      this.addNote(this.toWorld(e.clientX, e.clientY));
    });

    const key = e => {
      const typing = e.target.closest?.('textarea, input, [contenteditable="true"]');
      if (e.type === 'keyup') { if (e.code === 'Space') { this.space = false; st.classList.remove('space'); } return; }
      if (typing) return;
      if (e.code === 'Space') { this.space = true; st.classList.add('space'); e.preventDefault(); return; }
      if (e.ctrlKey || e.metaKey) {
        if (e.key === 'z') { e.preventDefault(); this.undoDelete(); }
        if (e.key === '0') { e.preventDefault(); this.zoomAt(1 / this.view.z); }
        if (e.key === '=' || e.key === '+') { e.preventDefault(); this.zoomAt(1.25); }
        if (e.key === '-') { e.preventDefault(); this.zoomAt(0.8); }
        return;
      }
      if (e.key === 'PageDown') { e.preventDefault(); this.goPage(this.pageList().findIndex(p => p.id === this.c.activePage) + 1); }
      else if (e.key === 'PageUp') { e.preventDefault(); this.goPage(this.pageList().findIndex(p => p.id === this.c.activePage) - 1); }
      else if (e.key === 'g' || e.key === 'G') this.toggleGraph();
      else if (e.key === 'i' || e.key === 'I') this.toggleSide();
      else if (e.key === 'f' || e.key === 'F') this.fit();
      else if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel && !this.readOnly) this.remove([this.sel]);
      else if (e.key === 'Enter' && this.sel) { e.preventDefault(); this.input.focus(); }
      else if (e.key === 'Escape') this.select(null);
    };
    addEventListener('keydown', key); addEventListener('keyup', key);
    this.offs.push(() => { removeEventListener('keydown', key); removeEventListener('keyup', key); });
    const onResize = () => { this.applyView(); };
    addEventListener('resize', onResize); this.offs.push(() => removeEventListener('resize', onResize));
  }

  pointerDown(e) {
    if (e.target.closest('.minimap, .composer, .topbar, .zoomctl, .side, .menu')) return;
    // Pan calls preventDefault, which keeps focus where it was: leave the composer by hand so G, I, F work.
    if (document.activeElement === this.input && !e.target.closest('textarea, input, [contenteditable="true"]')) this.input.blur();
    const nodeEl = e.target.closest('.node'), frameBar = e.target.closest('.fbar'), resize = e.target.closest('.fresize');
    const pan = e.button === 1 || (e.button === 0 && (this.space || (!nodeEl && !frameBar && !resize)));
    if (pan) {
      e.preventDefault();
      this.gesture = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: this.view.x, vy: this.view.y, moved: false };
      this.stage.classList.add('panning');
      this.stage.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0 || this.readOnly) { if (nodeEl) this.select(nodeEl.dataset.id); return; }
    if (nodeEl) {
      const n = this.node(nodeEl.dataset.id);
      this.select(n.id);
      if (!e.target.closest('.nh')) return; // drag by the header; the body is for selecting text
      this.gesture = { kind: 'node', n, el: nodeEl, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y, moved: false };
    } else if (frameBar && !e.target.closest('.fx, [contenteditable="true"]')) {
      const f = this.c.frames.find(x => x.id === frameBar.parentElement.dataset.frame);
      const members = this.c.nodes.filter(n => n.frameId === f.id).map(n => ({ n, ox: n.x, oy: n.y }));
      this.gesture = { kind: 'frame', f, el: frameBar.parentElement, sx: e.clientX, sy: e.clientY, ox: f.x, oy: f.y, members, moved: false };
    } else if (resize) {
      const f = this.c.frames.find(x => x.id === resize.parentElement.dataset.frame);
      this.gesture = { kind: 'resize', f, el: resize.parentElement, sx: e.clientX, sy: e.clientY, ow: f.w, oh: f.h, moved: false };
    } else return;
    e.preventDefault();
    this.stage.setPointerCapture(e.pointerId);
  }

  pointerMove(e) {
    const g = this.gesture; if (!g) return;
    const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
    if (!g.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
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
    const g = this.gesture; this.gesture = null;
    this.stage.classList.remove('panning');
    if (!g) return;
    if (g.kind === 'pan') { if (g.moved) this.saveViewSoon(); else if (!e.target.closest('.node, .frame')) this.select(null); return; }
    if (!g.moved) return;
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
