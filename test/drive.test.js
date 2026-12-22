// drive.js against a fake Drive: request shapes, paging, write ordering, and 401 handling.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.sessionStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
const local = new Map();
globalThis.localStorage = { getItem: k => local.get(k) ?? null, setItem: (k, v) => local.set(k, String(v)), removeItem: k => local.delete(k) };

const auth = await import('../web/auth.js');
const drive = await import('../web/drive.js');

const signIn = (token = 'tok') => sessionStorage.setItem('benchroom.auth', JSON.stringify({ token, expiresAt: Date.now() + 3600e3 }));
const reply = (body, status = 200) => ({ ok: status < 400, status, statusText: String(status), json: async () => body });

test('listFiles asks for the appDataFolder, follows pages, and sends the token', async () => {
  signIn();
  const urls = [];
  globalThis.fetch = async (u, init) => {
    urls.push([String(u), init.headers.Authorization]);
    return String(u).includes('pageToken=p2') ? reply({ files: [{ id: 'b', name: 'B.page' }] }) : reply({ files: [{ id: 'a', name: 'A.canvas' }], nextPageToken: 'p2' });
  };
  const files = await drive.listFiles();
  assert.deepEqual(files.map(f => f.id), ['a', 'b']);
  assert.equal(urls.length, 2);
  assert.match(urls[0][0], /spaces=appDataFolder/);
  assert.equal(urls[0][1], 'Bearer tok');
});

test('createFile sends multipart with the appDataFolder parent and the JSON body', async () => {
  signIn();
  let seen;
  globalThis.fetch = async (u, init) => { seen = { u: String(u), init }; return reply({ id: 'n1', name: 'X.page' }); };
  const f = await drive.createFile('X.page', { hello: 'wörld' });
  assert.equal(f.id, 'n1');
  assert.equal(seen.init.method, 'POST');
  assert.match(seen.u, /uploadType=multipart/);
  assert.match(seen.init.headers['Content-Type'], /^multipart\/related; boundary=/);
  assert.match(seen.init.body, /"parents":\["appDataFolder"\]/);
  assert.match(seen.init.body, /\{"hello":"wörld"\}/);
});

test('writeFile PATCHes media, and writes to one file stay in order', async () => {
  signIn();
  const order = [];
  globalThis.fetch = async (u, init) => {
    const n = JSON.parse(init.body).n;
    assert.equal(init.method, 'PATCH');
    assert.match(String(u), /uploadType=media/);
    if (n === 1) await new Promise(r => setTimeout(r, 30)); // the first save is slow
    order.push(n);
    return reply({ id: 'f' });
  };
  await Promise.all([drive.writeFile('f', { n: 1 }), drive.writeFile('f', { n: 2 })]);
  assert.deepEqual(order, [1, 2]);
});

test('readFile and deleteFile use the right verbs', async () => {
  signIn();
  const calls = [];
  globalThis.fetch = async (u, init) => { calls.push([init.method || 'GET', String(u)]); return reply({ ok: 1 }); };
  assert.deepEqual(await drive.readFile('a b'), { ok: 1 });
  await drive.deleteFile('z');
  assert.match(calls[0][1], /files\/a%20b\?alt=media/);
  assert.deepEqual(calls[1], ['DELETE', 'https://www.googleapis.com/drive/v3/files/z']);
});

test('a non-401 error becomes a DriveError with Google’s message', async () => {
  signIn();
  globalThis.fetch = async () => reply({ error: { message: 'File not found: x' } }, 404);
  await assert.rejects(drive.readFile('x'), e => e instanceof drive.DriveError && e.status === 404 && /File not found/.test(e.message));
});

test('a 401 that cannot be renewed signs the user out', async () => {
  signIn();
  let expired = false;
  const off = auth.onChange(w => { if (w === 'expired') expired = true; });
  globalThis.fetch = async () => reply({}, 401);
  globalThis.window = {}; // no Google script: refresh() fails, as when Google needs a click
  globalThis.document = { head: { append: el => queueMicrotask(() => el.onerror()) }, createElement: () => ({ remove() {} }) }; // Google's script fails to load
  await assert.rejects(drive.listFiles());
  off();
  assert.equal(expired, true);
  assert.equal(auth.isSignedIn(), false);
});

test('kindOf and titleOf', () => {
  assert.equal(drive.kindOf('Plan.workbench'), 'workbench');
  assert.equal(drive.kindOf('settings.json'), null);
  assert.equal(drive.titleOf('My notes.canvas'), 'My notes');
});

test('createBlob sends the bytes between the metadata and the closing boundary', async () => {
  signIn();
  let seen;
  globalThis.fetch = async (u, init) => { seen = init; return reply({ id: 'img1' }); };
  const f = await drive.createBlob('image-1.png', new Blob([new Uint8Array([1, 2, 3, 255])], { type: 'image/png' }));
  assert.equal(f.id, 'img1');
  const text = await seen.body.text();
  assert.match(text, /"parents":\["appDataFolder"\]/);
  assert.match(text, /Content-Type: image\/png/);
  assert.equal(seen.body.size > 4, true);
});

test('a sign-in without Drive access is dropped, and Google is asked again', async () => {
  signIn();
  globalThis.fetch = async () => reply({ error: { message: 'Request had insufficient authentication scopes.' } }, 403);
  await assert.rejects(drive.listFiles(), e => e.name === 'AuthError' && e.code === 'scope');
  assert.equal(auth.getToken(), null);
  assert.equal(auth.askingForDrive(), true);
});
