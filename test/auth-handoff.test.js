// The desktop sign-in hand-off: the app opens the browser, the browser page posts the token, the app picks it up once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, listen, stopApp } from '../server/index.js';
import { tmpDir, rm } from './helpers/util.js';

test('hand-off: open-browser, post the token, collect it once', async () => {
  const vault = tmpDir(), mods = tmpDir('mods');
  const opened = [];
  const desktop = () => ({ openExternal: url => opened.push(url), stopHotkey() {}, startHotkey() {}, openWindow() {} });
  const app = await createApp({ vaultPath: vault, modulesDir: mods, desktop, quiet: true });
  try {
    await listen(app, 0);
    const B = `http://127.0.0.1:${app.port}`;
    const post = (p, b) => fetch(B + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    const nonce = crypto.randomUUID();

    assert.equal((await post('/api/auth/open-browser', { nonce: 'nope' })).status, 400);
    assert.equal((await post('/api/auth/open-browser', { nonce })).status, 200);
    assert.deepEqual(opened, [`http://localhost:${app.port}/?handoff=${nonce}`]);

    assert.deepEqual(await (await fetch(`${B}/api/auth/handoff?nonce=${nonce}`)).json(), { pending: true });
    assert.equal((await post('/api/auth/handoff', { nonce: crypto.randomUUID(), token: 'x'.repeat(40) })).status, 400); // never opened
    assert.equal((await post('/api/auth/handoff', { nonce, token: 'short' })).status, 400);
    const exp = Date.now() + 3600e3;
    assert.equal((await post('/api/auth/handoff', { nonce, token: 't'.repeat(40), expiresAt: exp, profile: { name: 'Ann', email: 'a@b.c', picture: '', extra: 1 } })).status, 200);
    assert.equal((await post('/api/auth/handoff', { nonce, token: 'u'.repeat(40) })).status, 400); // a second post can't replace it

    const got = await (await fetch(`${B}/api/auth/handoff?nonce=${nonce}`)).json();
    assert.equal(got.token, 't'.repeat(40)); assert.equal(got.expiresAt, exp); assert.deepEqual(got.profile, { name: 'Ann', email: 'a@b.c', picture: '' });
    assert.equal((await fetch(`${B}/api/auth/handoff?nonce=${nonce}`)).status, 404); // handed over once
  } finally { await stopApp(app); rm(vault); rm(mods); }
});
