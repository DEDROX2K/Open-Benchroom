// Canvas data rules shared by the server (vault canvases) and the browser (Drive canvases): ids, new nodes,
// validation, and applyOp, which turns one edit (an "op") into a change on a canvas. No Node or browser APIs here.
export const CANVAS_FORMAT = 'benchroom-canvas';
export const CANVAS_VERSION = 1;
export const NODE_TYPES = ['prompt', 'reply', 'note', 'text', 'voiceReply', 'lensReply', 'summary', 'scene', 'argument', 'rebuttal',
  'choice', 'outcome', 'claim', 'evidence', 'counter', 'judgeSummary', 'matrixCell'];
export const STATUSES = ['idle', 'queued', 'streaming', 'done', 'error', 'cancelled'];
export const HISTORY_MAX = 50;

export const newId = prefix => `${prefix}_${globalThis.crypto.randomUUID()}`;
export const now = () => new Date().toISOString();

export class CanvasError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// createdAt/updatedAt/view may be given (e.g. by an import, to keep the original dates); otherwise now.
export function newCanvas({ title = 'Untitled', mode = 'free', private: isPrivate = false, createdAt, updatedAt, view } = {}) {
  const t = now();
  const when = v => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
  const created = when(createdAt) || when(updatedAt) || t;
  return {
    format: CANVAS_FORMAT, version: CANVAS_VERSION, id: newId('c'),
    title: String(title).slice(0, 200) || 'Untitled', mode, private: !!isPrivate,
    createdAt: created, updatedAt: when(updatedAt) || created,
    view: { x: Number(view?.x) || 0, y: Number(view?.y) || 0, zoom: Number(view?.zoom) || 1 }, nodes: [], edges: [], frames: [],
  };
}

export function newNode(partial = {}) {
  const t = now();
  return {
    id: newId('n'), type: 'note', x: 0, y: 0, w: 320, h: 120, text: '', voice: null, lens: null, tags: [], color: null,
    pinned: false, starred: false, collapsed: false, frameId: null, status: 'idle', history: [],
    createdAt: t, updatedAt: t,
    generation: { requestId: null, model: null, settings: {}, contextScope: { ancestors: true, linkedNodes: false, voices: [] }, contextPacketPath: null },
    ...partial,
  };
}

export const newEdge = (from, to, { label = '', kind = 'reply' } = {}) => ({ id: newId('e'), from, to, label, kind });
export const newFrame = (partial = {}) => ({ id: newId('f'), title: 'Frame', x: 0, y: 0, w: 600, h: 400, color: null, ...partial });

// ---------- validation ----------
const num = v => typeof v === 'number' && Number.isFinite(v);
const str = v => typeof v === 'string';
const iso = v => str(v) && !Number.isNaN(Date.parse(v));

export function validateCanvas(c) {
  const errs = [];
  const need = (ok, msg) => { if (!ok) errs.push(msg); };
  if (!c || typeof c !== 'object') return ['not an object'];
  need(c.format === CANVAS_FORMAT, `format must be "${CANVAS_FORMAT}"`);
  need(Number.isInteger(c.version) && c.version >= 1, 'version must be a positive integer');
  need(str(c.id) && c.id.startsWith('c_'), 'id must start with c_');
  need(str(c.title), 'title must be a string');
  need(str(c.mode), 'mode must be a string');
  need(typeof c.private === 'boolean', 'private must be true or false');
  need(iso(c.createdAt) && iso(c.updatedAt), 'createdAt and updatedAt must be ISO dates');
  need(c.view && num(c.view.x) && num(c.view.y) && num(c.view.zoom), 'view needs x, y and zoom');
  need(Array.isArray(c.nodes) && Array.isArray(c.edges) && Array.isArray(c.frames), 'nodes, edges and frames must be arrays');
  if (c.pages !== undefined) {
    need(Array.isArray(c.pages) && c.pages.length >= 1 && c.pages.every(p => p && str(p.id) && p.id.startsWith('p_')), 'pages must be a list of pages with ids starting p_');
    need(Array.isArray(c.pages) && c.pages.some(p => p.id === c.activePage), 'activePage must be one of the pages');
  }
  if (errs.length) return errs;
  const ids = new Set();
  for (const n of c.nodes) {
    const at = `node ${n?.id}`;
    need(str(n.id) && n.id.startsWith('n_'), `${at}: id must start with n_`);
    need(!ids.has(n.id), `${at}: duplicate id`); ids.add(n.id);
    need(NODE_TYPES.includes(n.type), `${at}: unknown type "${n.type}"`);
    need(STATUSES.includes(n.status), `${at}: unknown status "${n.status}"`);
    need(num(n.x) && num(n.y) && num(n.w) && num(n.h), `${at}: x, y, w, h must be numbers`);
    need(str(n.text), `${at}: text must be a string`);
    need(Array.isArray(n.tags), `${at}: tags must be an array`);
    need(Array.isArray(n.history) && n.history.length <= HISTORY_MAX, `${at}: history must be an array of at most ${HISTORY_MAX}`);
    need(n.frameId === null || str(n.frameId), `${at}: frameId must be null or a frame id`);
  }
  const eids = new Set();
  for (const e of c.edges) {
    const at = `edge ${e?.id}`;
    need(str(e.id) && e.id.startsWith('e_') && !eids.has(e.id), `${at}: id must start with e_ and be unique`); eids.add(e.id);
    need(ids.has(e.from) && ids.has(e.to), `${at}: from and to must be nodes on this board`);
    need(str(e.kind), `${at}: kind must be a string`);
  }
  for (const f of c.frames) {
    need(str(f.id) && f.id.startsWith('f_'), `frame ${f?.id}: id must start with f_`);
    need(num(f.x) && num(f.y) && num(f.w) && num(f.h), `frame ${f?.id}: x, y, w, h must be numbers`);
  }
  return errs;
}

/** Apply a list of ops to a canvas in place; returns the result of each and the events they raise. */
export function applyOps(c, ops) {
  const emitted = [];
  const results = [];
  for (const op of Array.isArray(ops) ? ops : [ops]) results.push(applyOp(c, op, emitted));
  c.updatedAt = now();
  const errs = validateCanvas(c);
  if (errs.length) throw new CanvasError('invalid', errs.join('; '));
  return { results, emitted };
}

const PATCHABLE_CANVAS = ['title', 'view', 'mode', 'voices'];

// ---------- pages ----------
// A canvas may hold several pages. The open page's nodes, edges, frames and view stay at the top level of the file
// (so the pipeline, the graph and every other op keep working on "the board"); `pages` lists them all in order, and
// each page that isn't open keeps its content in `data`. A file with no `pages` is a single page.
export const MAX_PAGES = 4;
export function ensurePages(c) {
  if (Array.isArray(c.pages) && c.pages.length) return;
  const id = 'p_1'; // the same here and in the copy lent to the relay
  c.pages = [{ id, title: 'Page 1' }]; c.activePage = id;
}
const stash = c => {
  const cur = c.pages.find(p => p.id === c.activePage);
  if (cur) cur.data = { nodes: c.nodes, edges: c.edges, frames: c.frames, view: c.view };
};
const openPage = (c, page) => {
  const d = page.data || {};
  c.nodes = d.nodes || []; c.edges = d.edges || []; c.frames = d.frames || [];
  c.view = d.view || { x: 0, y: 0, zoom: 1 };
  c.activePage = page.id; delete page.data;
};
const LOCKED_NODE = ['id', 'createdAt', 'history'];

export function applyOp(c, op, emitted) {
  const node = id => {
    const n = c.nodes.find(x => x.id === id);
    if (!n) throw new CanvasError('not-found', `No node ${id}`);
    return n;
  };
  switch (op?.op) {
    case 'addNode': {
      const n = newNode(op.node || {});
      if (c.nodes.some(x => x.id === n.id)) throw new CanvasError('conflict', `Node ${n.id} already exists`);
      c.nodes.push(n);
      emitted.push(['node.created', { node: n }]);
      return { id: n.id };
    }
    case 'patchNode': {
      const n = node(op.id);
      const patch = { ...(op.patch || {}) };
      for (const k of LOCKED_NODE) delete patch[k];
      if ('text' in patch && patch.text !== n.text && !op.noHistory && n.text) {
        n.history = [...(n.history || []), n.text].slice(-HISTORY_MAX);
      }
      Object.assign(n, patch, { updatedAt: now() });
      emitted.push(['node.updated', { nodeId: n.id, patch }]);
      return { id: n.id };
    }
    case 'deleteNode': {
      node(op.id);
      c.nodes = c.nodes.filter(x => x.id !== op.id);
      c.edges = c.edges.filter(e => e.from !== op.id && e.to !== op.id);
      emitted.push(['node.deleted', { nodeId: op.id }]);
      return { id: op.id };
    }
    case 'addEdge': {
      const e = { ...newEdge(op.edge?.from, op.edge?.to), ...op.edge };
      if (!e.id?.startsWith('e_')) e.id = newId('e');
      c.edges.push(e);
      emitted.push(['edge.created', { edge: e }]);
      return { id: e.id };
    }
    case 'deleteEdge': c.edges = c.edges.filter(e => e.id !== op.id); emitted.push(['edge.deleted', { edgeId: op.id }]); return { id: op.id };
    case 'patchCanvas': {
      for (const k of PATCHABLE_CANVAS) if (op.patch && k in op.patch) c[k] = op.patch[k];
      emitted.push(['canvas.updated', { patch: op.patch }]);
      if (op.patch?.mode !== undefined) emitted.push(['mode.changed', { from: op.from ?? null, to: c.mode }]);
      return {};
    }
    case 'addPage': {
      ensurePages(c); stash(c);
      if (c.pages.length >= MAX_PAGES) throw new CanvasError('invalid', `A board holds at most ${MAX_PAGES} pages.`);
      // id, data and at bring a deleted page back where it was
      const p = { id: op.id?.startsWith('p_') && !c.pages.some(x => x.id === op.id) ? op.id : newId('p'), title: String(op.title || `Page ${c.pages.length + 1}`).slice(0, 80), ...(op.data ? { data: op.data } : {}) };
      c.pages.splice(Number.isInteger(op.at) ? op.at : c.pages.length, 0, p); openPage(c, p);
      emitted.push(['canvas.updated', { patch: { activePage: p.id } }]);
      return { id: p.id };
    }
    case 'switchPage': {
      ensurePages(c);
      const p = c.pages.find(x => x.id === (op.id || c.activePage));
      if (!p) throw new CanvasError('not-found', `No page ${op.id}`);
      if (p.id !== c.activePage) { stash(c); openPage(c, p); emitted.push(['canvas.updated', { patch: { activePage: p.id } }]); }
      return { id: p.id };
    }
    case 'patchPage': {
      ensurePages(c);
      const p = c.pages.find(x => x.id === (op.id || c.activePage));
      if (!p) throw new CanvasError('not-found', `No page ${op.id}`);
      if (typeof op.patch?.title === 'string') p.title = op.patch.title.slice(0, 80) || p.title;
      return { id: p.id };
    }
    case 'deletePage': {
      ensurePages(c);
      if (c.pages.length < 2) throw new CanvasError('invalid', 'A board needs at least one page.');
      const i = c.pages.findIndex(x => x.id === op.id);
      if (i < 0) throw new CanvasError('not-found', `No page ${op.id}`);
      const wasOpen = c.pages[i].id === c.activePage;
      c.pages.splice(i, 1);
      if (wasOpen) openPage(c, c.pages[Math.min(i, c.pages.length - 1)]);
      emitted.push(['canvas.updated', { patch: { activePage: c.activePage } }]);
      return { id: op.id };
    }
    case 'addFrame': { const f = newFrame(op.frame); c.frames.push(f); emitted.push(['frame.changed', { frameId: f.id }]); return { id: f.id }; }
    case 'patchFrame': {
      const f = c.frames.find(x => x.id === op.id);
      if (!f) throw new CanvasError('not-found', `No frame ${op.id}`);
      Object.assign(f, op.patch, { id: f.id });
      emitted.push(['frame.changed', { frameId: f.id }]);
      return { id: f.id };
    }
    case 'deleteFrame': {
      c.frames = c.frames.filter(f => f.id !== op.id);
      for (const n of c.nodes) if (n.frameId === op.id) n.frameId = null;
      emitted.push(['frame.changed', { frameId: op.id }]);
      return { id: op.id };
    }
    default: throw new CanvasError('bad-op', `Unknown op "${op?.op}"`);
  }
}

// ---------- tree helpers ----------
export const parentOf = (c, id) => c.edges.find(e => e.to === id)?.from ?? null;

export function ancestorsOf(c, id) {
  const out = [];
  const seen = new Set([id]);
  let p = parentOf(c, id);
  while (p && !seen.has(p)) { seen.add(p); const n = c.nodes.find(x => x.id === p); if (!n) break; out.unshift(n); p = parentOf(c, p); }
  return out; // root first
}
