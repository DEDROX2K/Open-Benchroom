// DriveStore: loads and repairs a Drive canvas, applies ops with the server's rules, and saves it back.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.sessionStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.addEventListener = () => {}; globalThis.document = { addEventListener() {}, getElementById: () => null };
sessionStorage.setItem('benchroom.auth', JSON.stringify({ token: 't', expiresAt: Date.now() + 3600e3 }));

const { DriveStore, repairCanvas } = await import('../web/canvas/stores.js');
const { CanvasError } = await import('../web/canvas/canvas-ops.js');

let file, writes;
const reply = (b, status = 200) => ({ ok: status < 400, status, statusText: '', json: async () => b });
function fakeDrive(content) {
  file = content; writes = [];
  globalThis.fetch = async (u, init = {}) => {
    u = String(u);
    if (init.method === 'PATCH' && u.includes('uploadType=media')) { file = JSON.parse(init.body); writes.push(file); return reply({ id: 'f' }); }
    if (init.method === 'PATCH') return reply({ id: 'f', name: JSON.parse(init.body).name });
    if (u.includes('alt=media')) return reply(file);
    return reply({ id: 'f', name: 'Trip.canvas', modifiedTime: new Date().toISOString() });
  };
}

test('repairCanvas fills a bare scaffold and rejects junk', () => {
  const c = repairCanvas({ title: 'X' }, 'X');
  assert.match(c.id, /^c_/); assert.deepEqual(c.nodes, []); assert.equal(c.view.zoom, 1);
  assert.throws(() => repairCanvas(null), CanvasError);
  assert.throws(() => repairCanvas({ nodes: [{ id: 'nope' }] }), /damaged/);
});

test('ops apply, a bad op leaves the canvas as it was, and the file is saved once after the last change', async () => {
  fakeDrive({ title: 'Trip' });
  const s = new DriveStore('f');
  const { canvas } = await s.load();
  assert.equal(canvas.title, 'Trip');
  const r = await s.applyOps([{ op: 'addNode', node: { type: 'prompt', text: 'hello' } }]);
  assert.match(r.results[0].id, /^n_/);
  await assert.rejects(s.applyOps([{ op: 'patchNode', id: 'n_missing', patch: {} }]), CanvasError);
  assert.equal((await s.load()).canvas.nodes.length, 1);
  await s.applyOps([{ op: 'patchCanvas', patch: { title: 'Trip 2' } }]);
  assert.equal(writes.length, 0);          // debounced
  await s.flush();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].nodes[0].text, 'hello'); assert.equal(writes[0].title, 'Trip 2');
  await s.flush();
  assert.equal(writes.length, 1);          // nothing new to save
});

test('a lent canvas pulls the pipeline’s changes back but keeps the screen’s view', async () => {
  fakeDrive({ title: 'T' });
  const s = new DriveStore('f');
  await s.load();
  s.doc.view = { x: 5, y: 6, zoom: 2 };
  let called = 0; s.onRemote = () => called++;
  const server = { ...s.doc, nodes: [], title: 'from server', view: { x: 0, y: 0, zoom: 1 } };
  const real = globalThis.fetch;
  globalThis.fetch = async (u, init) => (String(u).includes('/api/canvases/') ? reply({ canvas: server }) : real(u, init));
  await s.pull();
  assert.equal(s.doc.title, 'from server'); assert.deepEqual(s.doc.view, { x: 5, y: 6, zoom: 2 }); assert.equal(called, 1);
  clearTimeout(s.timer);
});
