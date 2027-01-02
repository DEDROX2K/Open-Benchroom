import test from 'node:test';
import assert from 'node:assert/strict';
import { createOffline } from '../web/offline.js';
import { offlineStore } from '../web/offline-db.js';

function world() {
  const files = new Map([['a', { id: 'a', name: 'Notes.md', md5Checksum: 'v1', appProperties: {}, body: 'one' }]]);
  let up = true, n = 1, ids = 0;
  const need = () => { if (!up) throw new TypeError('Failed to fetch'); };
  const meta = ({ body, ...f }) => ({ ...f });
  const net = {
    list: async () => { need(); return [...files.values()].map(meta); },
    get: async id => { need(); return meta(files.get(id)); },
    read: async id => { need(); return files.get(id).body; },
    write: async (id, type, value) => { need(); const f = files.get(id); f.body = value; f.md5Checksum = `v${++n}`; return meta(f); },
    create: async (m, type, value) => { need(); const f = { ...m, id: m.id || `new${++n}`, body: value, md5Checksum: `v${++n}` }; files.set(f.id, f); return meta(f); },
    patch: async (id, body) => { need(); const f = files.get(id); Object.assign(f.appProperties, body.appProperties); return meta(f); },
    remove: async id => { need(); files.delete(id); },
    ids: async count => { need(); return Array.from({ length: count }, () => `id${++ids}`); },
  };
  const off = createOffline({ net, store: offlineStore(), online: () => up });
  return { files, off, go: v => { up = v; } };
}

test('what was fetched can be read with no connection', async () => {
  const w = world();
  await w.off.listAll(); await w.off.fill();
  w.go(false);
  assert.equal((await w.off.listAll())[0].name, 'Notes.md');
  assert.equal(await w.off.read('a', 'text'), 'one');
});

test('changes made offline are sent, in order, when the connection is back', async () => {
  const w = world();
  await w.off.listAll(); await w.off.fill();
  w.go(false);
  await w.off.write('a', 'text', 'two');
  await w.off.write('a', 'text', 'three');
  const made = await w.off.create({ name: 'New.md', appProperties: {} }, 'text', 'hello');
  await w.off.write(made.id, 'text', 'hello again');
  await w.off.patch('a', { appProperties: { fav: '1' } });
  assert.equal(await w.off.read('a', 'text'), 'three');
  assert.equal((await w.off.listAll()).length, 2);
  assert.equal(w.off.pending(), 3, 'the two saves of one file go as one');
  w.go(true);
  await w.off.flush();
  assert.equal(w.off.pending(), 0);
  assert.equal(w.files.get('a').body, 'three');
  assert.equal(w.files.get('a').appProperties.fav, '1');
  assert.equal(w.files.get(made.id).body, 'hello again');
});

test('a file changed elsewhere keeps both versions', async () => {
  const w = world();
  await w.off.listAll(); await w.off.fill();
  w.go(false);
  await w.off.write('a', 'text', 'mine');
  Object.assign(w.files.get('a'), { body: 'theirs', md5Checksum: 'x9' });
  w.go(true);
  await w.off.flush();
  assert.equal(w.files.get('a').body, 'theirs');
  assert.ok([...w.files.values()].some(f => f.name === 'Notes (offline copy).md' && f.body === 'mine'));
});

test('signing out takes the copy away but keeps what was never sent', async () => {
  const w = world();
  await w.off.listAll(); await w.off.fill();
  w.go(false);
  await w.off.write('a', 'text', 'unsent');
  await w.off.forget();
  assert.equal(w.off.pending(), 1);
  await assert.rejects(w.off.read('a', 'text'));
});
