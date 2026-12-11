// Canvas files (*.canvas): create, load, validate, and change them through ops.
// Every change goes through applyOps, one at a time per canvas, and is saved atomically.
// Fields the app doesn't know are kept as they are (forward compatibility).
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { atomicWriteJson } from './vault.js';

export const CANVAS_FORMAT = 'benchroom-canvas';
export const CANVAS_VERSION = 1;
export const NODE_TYPES = ['prompt', 'reply', 'note', 'voiceReply', 'lensReply', 'summary', 'scene', 'argument', 'rebuttal',
  'choice', 'outcome', 'claim', 'evidence', 'counter', 'judgeSummary', 'matrixCell'];
export const STATUSES = ['idle', 'queued', 'streaming', 'done', 'error', 'cancelled'];
export const HISTORY_MAX = 50;

export const newId = prefix => `${prefix}_${crypto.randomUUID()}`;
const now = () => new Date().toISOString();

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
    need(ids.has(e.from) && ids.has(e.to), `${at}: from and to must be nodes on this canvas`);
    need(str(e.kind), `${at}: kind must be a string`);
  }
  for (const f of c.frames) {
    need(str(f.id) && f.id.startsWith('f_'), `frame ${f?.id}: id must start with f_`);
    need(num(f.x) && num(f.y) && num(f.w) && num(f.h), `frame ${f?.id}: x, y, w, h must be numbers`);
  }
  return errs;
}

// ---------- the store ----------
const slug = s => String(s || 'untitled').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim()
  .replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 48) || 'untitled';

export class CanvasStore {
  constructor(vault, events) {
    this.vault = vault; this.events = events;
    this.files = new Map(); // id → file
    this.locks = new Map();
  }

  dirs() { return [this.vault.path('canvas'), this.vault.path('private', 'canvas')]; }

  async scan() {
    const found = [];
    for (const dir of this.dirs()) {
      let names = [];
      try { names = await fsp.readdir(dir); } catch { continue; }
      for (const n of names.filter(n => n.endsWith('.canvas'))) {
        const file = path.join(dir, n);
        try {
          const c = JSON.parse(await fsp.readFile(file, 'utf8'));
          if (c?.id) { this.files.set(c.id, file); found.push({ c, file }); }
        } catch { found.push({ c: null, file }); }
      }
    }
    return found;
  }

  async list() {
    const out = [];
    for (const { c, file } of await this.scan()) {
      if (!c) { out.push({ id: null, file, broken: true, title: path.basename(file) }); continue; }
      const root = (c.nodes || []).find(n => !(c.edges || []).some(e => e.to === n.id)) || c.nodes?.[0];
      out.push({
        id: c.id, title: c.title, mode: c.mode, private: !!c.private, createdAt: c.createdAt, updatedAt: c.updatedAt,
        nodeCount: (c.nodes || []).length, preview: root ? String(root.text).slice(0, 240) : '',
        readOnly: c.version > CANVAS_VERSION, file,
      });
    }
    return out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  }

  async fileOf(id) {
    if (!/^c_[\w-]+$/.test(String(id))) throw new CanvasError('bad-id', 'Not a canvas id');
    if (!this.files.has(id)) await this.scan();
    const f = this.files.get(id);
    if (!f) throw new CanvasError('not-found', 'Canvas not found');
    return f;
  }

  async create(opts = {}) {
    const c = newCanvas(opts);
    if (Array.isArray(opts.nodes)) c.nodes = opts.nodes.map(n => newNode(n));
    if (Array.isArray(opts.edges)) c.edges = opts.edges;
    const dir = c.private ? this.vault.path('private', 'canvas') : this.vault.path('canvas');
    const file = path.join(dir, `${slug(c.title)}-${c.id.slice(2, 8)}.canvas`);
    const errs = validateCanvas(c);
    if (errs.length) throw new CanvasError('invalid', errs.join('; '));
    await atomicWriteJson(file, c);
    this.files.set(c.id, file);
    this.events?.emit('canvas.created', { canvasId: c.id });
    return c;
  }

  async load(id) {
    const file = await this.fileOf(id);
    const c = JSON.parse(await fsp.readFile(file, 'utf8'));
    return { canvas: c, readOnly: c.version > CANVAS_VERSION, file };
  }

  // Runs fn while holding this canvas's lock, so changes never interleave.
  async withLock(id, fn) {
    const prev = this.locks.get(id) || Promise.resolve();
    let release;
    const mine = new Promise(r => { release = r; });
    const chain = prev.then(() => mine);
    this.locks.set(id, chain);
    await prev;
    try { return await fn(); }
    finally { release(); if (this.locks.get(id) === chain) this.locks.delete(id); }
  }

  async applyOps(id, ops, { source = 'ui' } = {}) {
    return this.withLock(id, async () => {
      const { canvas: c, readOnly, file } = await this.load(id);
      if (readOnly) throw new CanvasError('read-only', `This canvas was made by a newer version (format ${c.version}) and opens read-only.`);
      const emitted = [];
      const results = [];
      for (const op of Array.isArray(ops) ? ops : [ops]) results.push(applyOp(c, op, emitted));
      c.updatedAt = now();
      const errs = validateCanvas(c);
      if (errs.length) throw new CanvasError('invalid', errs.join('; '));
      await atomicWriteJson(file, c);
      for (const [name, payload] of emitted) this.events?.emit(name, { canvasId: id, source, ...payload });
      return { canvas: c, results, updatedAt: c.updatedAt };
    });
  }

  async remove(id) {
    const file = await this.fileOf(id);
    const trash = this.vault.path('trash');
    await fsp.mkdir(trash, { recursive: true });
    await fsp.rename(file, path.join(trash, `${Date.now()}-${path.basename(file)}`));
    this.files.delete(id);
    this.events?.emit('canvas.deleted', { canvasId: id });
  }
}

const PATCHABLE_CANVAS = ['title', 'view', 'mode'];
const LOCKED_NODE = ['id', 'createdAt', 'history'];

function applyOp(c, op, emitted) {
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
