// Canvas files (*.canvas): create, load, validate, and change them through ops.
// Every change goes through applyOps, one at a time per canvas, and is saved atomically.
// Fields the app doesn't know are kept as they are (forward compatibility).
import fsp from 'node:fs/promises';
import path from 'node:path';
import { atomicWriteJson } from './vault.js';
import { CanvasError, CANVAS_VERSION, newCanvas, newNode, validateCanvas, applyOp, now } from '../../web/canvas/canvas-ops.js';

export * from '../../web/canvas/canvas-ops.js'; // so the rest of the server keeps importing these from here

// ---------- the store ----------
const slug = s => String(s || 'untitled').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim()
  .replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 48) || 'untitled';

export class CanvasStore {
  constructor(vault, events) {
    this.vault = vault; this.events = events;
    this.files = new Map(); // id → file
    this.locks = new Map();
    this.mem = new Map();   // id → canvas that lives only in memory: a Drive canvas lent to the pipeline for AI runs
  }

  /** Lend a canvas (from the browser, stored on Drive) to the server for this session. It is never written to the vault. */
  putMemory(canvas) {
    const errs = validateCanvas(canvas);
    if (errs.length) throw new CanvasError('invalid', errs.join('; '));
    if (this.files.has(canvas.id)) throw new CanvasError('conflict', 'A vault canvas already has this id');
    this.mem.set(canvas.id, structuredClone(canvas));
    return { id: canvas.id };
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
    if (this.mem.has(id)) { const c = structuredClone(this.mem.get(id)); return { canvas: c, readOnly: c.version > CANVAS_VERSION, file: null }; }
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
      if (file) await atomicWriteJson(file, c); else this.mem.set(id, c);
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

