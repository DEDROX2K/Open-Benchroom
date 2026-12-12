import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Vault } from '../server/core/vault.js';
import { EventBus } from '../server/core/events.js';
import { CanvasStore, validateCanvas, newNode, HISTORY_MAX, CANVAS_FORMAT } from '../server/core/canvasStore.js';
import { tmpDir, rm } from './helpers/util.js';

async function setup() {
  const root = tmpDir();
  const vault = await new Vault(root).init();
  const events = new EventBus();
  return { root, vault, events, store: new CanvasStore(vault, events) };
}

test('creating a canvas writes a valid .canvas file', async () => {
  const { root, store } = await setup();
  try {
    const c = await store.create({ title: 'Should I move cities', mode: 'free' });
    const files = fs.readdirSync(path.join(root, 'canvas'));
    assert.equal(files.length, 1);
    assert.match(files[0], /^should-i-move-cities-[\w-]+\.canvas$/);
    const text = fs.readFileSync(path.join(root, 'canvas', files[0]), 'utf8');
    assert.ok(text.includes('\n  "format"'), 'pretty-printed with 2 spaces');
    const json = JSON.parse(text);
    assert.deepEqual(validateCanvas(json), []);
    assert.equal(json.format, CANVAS_FORMAT);
    assert.equal(json.version, 1);
    assert.match(json.id, /^c_[0-9a-f-]{36}$/);
    assert.equal(json.id, c.id);
    assert.deepEqual(json.view, { x: 0, y: 0, zoom: 1 });
  } finally { rm(root); }
});

test('ops add nodes and edges, and the file stays valid', async () => {
  const { root, store, events } = await setup();
  try {
    const seen = [];
    events.on('node.created', p => seen.push(p.node.id));
    const c = await store.create({ title: 'T' });
    const a = newNode({ type: 'prompt', text: 'root' });
    const out = await store.applyOps(c.id, [{ op: 'addNode', node: a }, { op: 'addNode', node: { type: 'reply', text: 'r' } }]);
    const bId = out.results[1].id;
    await store.applyOps(c.id, [{ op: 'addEdge', edge: { from: a.id, to: bId, label: 'Against', kind: 'lens' } }]);
    const { canvas } = await store.load(c.id);
    assert.deepEqual(validateCanvas(canvas), []);
    assert.equal(canvas.nodes.length, 2);
    assert.equal(canvas.edges[0].label, 'Against');
    assert.match(canvas.edges[0].id, /^e_/);
    assert.deepEqual(seen, [a.id, bId]);
    await assert.rejects(store.applyOps(c.id, [{ op: 'addEdge', edge: { from: a.id, to: 'n_missing' } }]), /from and to/);
  } finally { rm(root); }
});

test('unknown fields are kept when saving', async () => {
  const { root, store } = await setup();
  try {
    const c = await store.create({ title: 'T' });
    const file = await store.fileOf(c.id);
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    json.futureField = { keep: true };
    json.nodes.push({ ...newNode({ type: 'note', text: 'x' }), someNewThing: 42 });
    fs.writeFileSync(file, JSON.stringify(json));
    await store.applyOps(c.id, [{ op: 'patchCanvas', patch: { title: 'Renamed' } }, { op: 'patchNode', id: json.nodes[0].id, patch: { x: 10 } }]);
    const after = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual(after.futureField, { keep: true });
    assert.equal(after.nodes[0].someNewThing, 42);
    assert.equal(after.nodes[0].x, 10);
    assert.equal(after.title, 'Renamed');
  } finally { rm(root); }
});

test('a canvas from a newer version opens read-only', async () => {
  const { root, store } = await setup();
  try {
    const c = await store.create({ title: 'T' });
    const file = await store.fileOf(c.id);
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    json.version = 2;
    fs.writeFileSync(file, JSON.stringify(json));
    const { readOnly } = await store.load(c.id);
    assert.equal(readOnly, true);
    await assert.rejects(store.applyOps(c.id, [{ op: 'patchCanvas', patch: { title: 'x' } }]), e => e.code === 'read-only');
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).title, 'T');
  } finally { rm(root); }
});

test('history keeps earlier text, newest last, at most 50', async () => {
  const { root, store } = await setup();
  try {
    const c = await store.create({ title: 'T' });
    const n = newNode({ type: 'note', text: 'v0' });
    await store.applyOps(c.id, [{ op: 'addNode', node: n }]);
    for (let i = 1; i <= 55; i++) await store.applyOps(c.id, [{ op: 'patchNode', id: n.id, patch: { text: `v${i}` } }]);
    const { canvas } = await store.load(c.id);
    const node = canvas.nodes[0];
    assert.equal(node.text, 'v55');
    assert.equal(node.history.length, HISTORY_MAX);
    assert.equal(node.history.at(-1), 'v54');
    assert.equal(node.history[0], 'v5');
  } finally { rm(root); }
});

test('private canvases are stored under private/canvas', async () => {
  const { root, store } = await setup();
  try {
    await store.create({ title: 'Secret', private: true });
    assert.equal(fs.readdirSync(path.join(root, 'private', 'canvas')).length, 1);
    assert.equal(fs.readdirSync(path.join(root, 'canvas')).length, 0);
  } finally { rm(root); }
});

test('validation catches bad node types and statuses', () => {
  const bad = { format: CANVAS_FORMAT, version: 1, id: 'c_x', title: '', mode: 'free', private: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    view: { x: 0, y: 0, zoom: 1 }, nodes: [{ ...newNode(), type: 'banana', status: 'weird' }], edges: [], frames: [] };
  const errs = validateCanvas(bad);
  assert.ok(errs.some(e => /unknown type/.test(e)));
  assert.ok(errs.some(e => /unknown status/.test(e)));
});

test('old pages keep their last-edited date and view when imported', async () => {
  const { convertSheet } = await import('../modules/legacy-import/index.js');
  const { newCanvas } = await import('../server/core/canvasStore.js');
  const page = { title: 'Old idea', updated: Date.UTC(2026, 11, 6, 17, 5) };
  const conv = convertSheet(page, { nodes: [{ id: 'a', kind: 'user', text: 'hi' }], view: { x: 5, y: 6, z: 0.5 } }, 0, 1);
  const c = newCanvas({ title: conv.title, view: conv.view, updatedAt: conv.updatedAt });
  assert.equal(c.updatedAt, '2026-12-06T17:05:00.000Z');
  assert.equal(c.createdAt, c.updatedAt);
  assert.deepEqual(c.view, { x: 5, y: 6, zoom: 0.5 });
  assert.ok(Date.now() - Date.parse(newCanvas({ updatedAt: 'nonsense' }).updatedAt) < 5000);
});

test('a reply is moved aside instead of landing on another node', async () => {
  const { freeSpot } = await import('../server/core/canvasSink.js');
  const nodes = [{ x: 0, y: 200, w: 360, h: 160 }, { x: 384, y: 200, w: 360, h: 160 }];
  assert.deepEqual(freeSpot(nodes, { x: 0, y: 200 }, 360, 160, 1), { x: 768, y: 200 });
  assert.deepEqual(freeSpot(nodes, { x: 0, y: 200 }, 360, 160, -1), { x: -384, y: 200 });
  assert.deepEqual(freeSpot(nodes, { x: 0, y: 600 }, 360, 160, 1), { x: 0, y: 600 });
});

test('a canvas lent from Drive lives in memory: ops apply, nothing is written to the vault', async () => {
  const { root, store } = await setup();
  try {
    const { newCanvas } = await import('../server/core/canvasStore.js');
    const c = newCanvas({ title: 'From Drive' });
    store.putMemory(c);
    const out = await store.applyOps(c.id, [{ op: 'addNode', node: { type: 'prompt', text: 'hi' } }], { source: 'pipeline' });
    assert.equal(out.canvas.nodes.length, 1);
    assert.equal((await store.load(c.id)).canvas.nodes[0].text, 'hi');
    assert.equal((await store.list()).length, 0);
    assert.throws(() => store.putMemory({ ...c, nodes: [{ id: 'bad' }] }), /id must|invalid/);
  } finally { rm(root); }
});
