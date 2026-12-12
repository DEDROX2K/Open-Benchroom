// The hosted web app may use the AI routes on this machine, and nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, listen, stopApp } from '../server/index.js';
import { tmpDir, rm } from './helpers/util.js';

test('web origin: AI routes allowed with CORS, other routes and other origins refused', async () => {
  const vault = tmpDir(), mods = tmpDir('mods');
  const app = await createApp({ vaultPath: vault, modulesDir: mods, desktop: false, quiet: true });
  try {
    await listen(app, 0);
    const B = `http://127.0.0.1:${app.port}`, WEB = 'https://open-benchroom.pages.dev';
    const get = (p, origin, o = {}) => fetch(B + p, { ...o, headers: { ...(origin ? { Origin: origin } : {}), ...(o.headers || {}) } });

    let r = await get('/api/status', WEB);
    assert.equal(r.status, 200); assert.equal(r.headers.get('access-control-allow-origin'), WEB);
    assert.ok((await r.json()).version);

    r = await get('/api/scratch', WEB, { method: 'OPTIONS', headers: { 'Access-Control-Request-Method': 'POST' } });
    assert.equal(r.status, 204); assert.equal(r.headers.get('access-control-allow-private-network'), 'true');

    for (const p of ['/api/settings', '/api/open-folder', '/api/backup', '/api/auth/handoff?nonce=x']) {
      assert.equal((await get(p, WEB)).status, 403, p);
    }
    r = await get('/api/status', 'https://evil.example');
    assert.equal(r.headers.get('access-control-allow-origin'), null);
    r = await get('/api/run', 'https://evil.example', { method: 'POST', body: '{}' });
    assert.equal(r.status, 403);
  } finally { await stopApp(app); rm(vault); rm(mods); }
});
