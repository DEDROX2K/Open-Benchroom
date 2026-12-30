// Where a canvas is kept. The canvas screen only talks to a store: load() and applyOps().
//   ServerStore: a canvas in the local vault, over the local server (the old way; still used by the desktop app's own canvases).
//   DriveStore:  a canvas file in the user's Drive. Ops are applied here, in the browser, with the same rules the
//                server uses (canvas-ops.js), and the file is saved 500 ms after the last change.
// AI runs need the local server. A Drive canvas is lent to it first (POST /api/scratch, memory only) and, while lent,
// every edit is forwarded too, so what the pipeline writes into it can be pulled back into the Drive copy.
import * as drive from '../drive.js';
import { keep, sent, recover } from '../unsent.js';
import * as auth from '../auth.js';
import { api, toast } from '../ui.js';
import { cleanTitle } from '../files.js';
import { applyOps, validateCanvas, CanvasError, CANVAS_FORMAT, CANVAS_VERSION, newId, now } from './canvas-ops.js';

export class ServerStore {
  kind = 'server';
  constructor(id) { this.id = id; }
  async load() { const { canvas, readOnly } = await api(`/api/canvases/${this.id}`); return { canvas, readOnly }; }
  applyOps(ops, client) { return api(`/api/canvases/${this.id}/ops`, { method: 'POST', body: { ops, client } }); }
  async lend() {}
  attach() {}
  async flush() {}
  detach() {}
}

/** Fill in what a Drive file may lack, then check it. Unknown fields are kept. */
export function repairCanvas(raw, name = 'Untitled') {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new CanvasError('invalid', 'This file isn’t a board.');
  const t = now();
  const c = {
    format: CANVAS_FORMAT, version: 1, id: newId('c'), title: name, mode: 'free', private: false, createdAt: t, updatedAt: t,
    view: { x: 0, y: 0, zoom: 1 }, nodes: [], edges: [], frames: [], ...raw,
  };
  if (typeof c.id !== 'string' || !c.id.startsWith('c_')) c.id = newId('c');
  const errs = validateCanvas(c);
  if (errs.length) throw new CanvasError('invalid', `This board file is damaged: ${errs[0]}`);
  return c;
}

export class DriveStore {
  kind = 'drive';
  constructor(fileId) { this.fileId = fileId; this.doc = null; this.dirty = false; this.timer = 0; this.writing = Promise.resolve(); this.lent = false; this.onRemote = null; this.offs = []; }

  async load() {
    if (!this.doc) {
      const [meta, raw] = await Promise.all([drive.getFile(this.fileId), drive.readFile(this.fileId)]);
      this.fileTitle = drive.titleOf(meta.name);
      this.hash = meta.md5Checksum || '';
      const got = await recover(drive, this.fileId, meta, raw).catch(() => ({ json: raw }));
      this.doc = repairCanvas(got.json, this.fileTitle);
      if (got.mine) { this.schedule(); toast('Your unsaved changes are back.'); }
      else if (got.copied) toast(`This board changed somewhere else. Your unsaved version is kept as “${got.copied}”.`);
    }
    return { canvas: structuredClone(this.doc), readOnly: this.doc.version > CANVAS_VERSION };
  }

  // Apply on a copy and keep it only if the result is valid, so a bad op can't corrupt the open canvas.
  async applyOps(ops, client) {
    const next = structuredClone(this.doc);
    const { results } = applyOps(next, ops);
    this.doc = next;
    this.schedule();
    if (this.lent) api(`/api/canvases/${next.id}/ops`, { method: 'POST', body: { ops, client } }).catch(() => { this.lent = false; });
    return { results, updatedAt: next.updatedAt };
  }

  /** The file is being deleted: nothing more is written. */
  stop() { this.gone = true; clearTimeout(this.timer); return this.writing; }
  resume() { this.gone = false; if (this.dirty) this.schedule(); }

  schedule() { this.dirty = true; clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 500); }

  flush() {
    clearTimeout(this.timer);
    if (!this.dirty || !this.doc || this.gone) return this.writing;
    this.dirty = false;
    const snapshot = structuredClone(this.doc);
    const title = cleanTitle(snapshot.title);
    this.sending = (this.sending || 0) + 1;
    keep(this.fileId, snapshot, this.hash);
    this.writing = this.writing.then(async () => {
      try {
        this.hash = (await drive.writeFile(this.fileId, snapshot))?.md5Checksum || '';
        sent(this.fileId, snapshot, this.hash);
        if (title !== this.fileTitle) { await drive.renameFile(this.fileId, `${title}.canvas`); this.fileTitle = title; }
      } catch (e) { this.dirty = true; if (!(e instanceof auth.AuthError)) toast(`Couldn’t save the board: ${e.message}`); }
      finally { this.sending--; }
    });
    return this.writing;
  }

  /** Was the file changed somewhere else? If so it is read in; true means the screen should draw it again. */
  async changed() {
    const busy = () => this.dirty || this.sending || this.gone || !this.doc;
    if (busy()) return false;
    const meta = await drive.getFile(this.fileId), name = drive.titleOf(meta.name);
    if ((!this.hash || meta.md5Checksum === this.hash) && name === this.fileTitle) return false;
    const next = repairCanvas(await drive.readFile(this.fileId), name);
    if (busy()) return false;
    this.hash = meta.md5Checksum || ''; this.fileTitle = name;
    this.doc = { ...next, title: name };
    return true;
  }

  // ----- AI through the local server -----
  /** Give the server the current canvas (replacing any older lent copy) so the pipeline can read and extend it. */
  async lend() {
    await this.flush();
    await api('/api/scratch', { method: 'POST', body: { canvas: this.doc } });
    this.lent = true;
  }

  /** Listen for the pipeline writing into the lent copy and pull its changes back. */
  attach(host) {
    const names = ['node.created', 'node.updated', 'node.deleted', 'edge.created', 'edge.deleted', 'frame.changed', 'canvas.updated'];
    const mine = p => this.lent && this.doc && p.canvasId === this.doc.id && p.source !== host.windowId;
    for (const n of names) this.offs.push(host.on(n, p => { if (mine(p)) this.pullSoon(); }));
    this.offs.push(host.on('run.finished', p => { if (this.lent && p?.canvasId === this.doc?.id) this.pullSoon(); }));
  }
  detach() { this.offs.forEach(f => f()); this.offs = []; clearTimeout(this.pullT); }

  pullSoon() { clearTimeout(this.pullT); this.pullT = setTimeout(() => this.pull(), 120); }
  async pull() {
    try {
      const { canvas } = await api(`/api/canvases/${this.doc.id}`);
      this.doc = { ...canvas, view: this.doc.view }; // the screen owns the view
      this.schedule();
      this.onRemote?.();
    } catch { /* the server went away: keep the Drive copy */ }
  }
}
