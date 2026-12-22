import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSaver, readDraft } from '../web/page-store.js';

function fake() {
  const files = { p: { text: 'one', name: 'Plan.md' } }, made = [];
  const storage = new Map();
  const io = {
    fail: 0,
    contentHash: async id => `h:${files[id].text}`,
    readText: async id => files[id].text,
    writeText: async (id, text) => { if (io.fail) { io.fail--; throw new Error('500'); } files[id].text = text; return { md5Checksum: `h:${text}` }; },
    createText: async (name, text) => { made.push({ name, text }); },
    renameFile: async (id, name) => { files[id].name = name; },
  };
  const store = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) };
  const states = [];
  const saver = createSaver({ io, fileId: 'p', text: 'one', title: 'Plan', hash: 'h:one', storage: store, delay: 1e6, onState: s => states.push(s) });
  return { files, made, io, store, saver, states };
}

test('a change is kept as a draft until Drive has it', async () => {
  const f = fake();
  f.saver.change({ text: 'two' });
  assert.equal(readDraft(f.store, 'p').text, 'two');
  await f.saver.flush();
  assert.equal(f.files.p.text, 'two'); assert.equal(readDraft(f.store, 'p'), null); assert.equal(f.saver.pending(), false);
  await f.saver.discard();
});

test('a failed save keeps the draft and can be run again', async () => {
  const f = fake(); f.io.fail = 1;
  f.saver.change({ text: 'two' });
  await f.saver.flush();
  assert.equal(f.states.at(-1), 'error'); assert.equal(f.saver.pending(), true); assert.equal(readDraft(f.store, 'p').text, 'two');
  await f.saver.flush();
  assert.equal(f.files.p.text, 'two'); assert.equal(f.states.at(-1), 'saved');
  await f.saver.discard();
});

test('a change made elsewhere is kept as a second file, not overwritten', async () => {
  const f = fake();
  f.files.p.text = 'from the laptop';
  assert.equal(await f.saver.changedElsewhere(), true);
  f.saver.change({ text: 'from here' });
  await f.saver.flush();
  assert.equal(f.files.p.text, 'from here');
  assert.deepEqual(f.made, [{ name: 'Plan (other version).md', text: 'from the laptop' }]);
  await f.saver.discard();
});

test('clearing the title saves as Untitled and settles', async () => {
  const f = fake();
  f.saver.change({ title: '' });
  await f.saver.flush();
  assert.equal(f.files.p.name, 'Untitled.md'); assert.equal(f.saver.pending(), false); assert.equal(f.states.at(-1), 'saved');
  await f.saver.discard();
});
