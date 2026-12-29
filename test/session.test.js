// Staying signed in (functions/api/session): the refresh token only ever leaves in an encrypted cookie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequest, seal, unseal } from '../functions/api/session/[[path]].js';

const ask = (path, { env = { GOOGLE_CLIENT_SECRET: 's3' }, ...init } = {}) => onRequest({ request: new Request(`https://app.example${path}`, init), env });
const withGoogle = async (answer, fn) => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify(answer), { status: 200 });
  try { return await fn(); } finally { globalThis.fetch = real; }
};

test('not set up: says so, and nothing else happens', async () => {
  assert.deepEqual(await (await ask('/api/session', { env: {} })).json(), { on: false });
});

test('the sealed token only opens with the same secret', async () => {
  const sealed = await seal('refresh-token', 'a');
  assert.doesNotMatch(sealed, /refresh-token/);
  assert.equal(await unseal(sealed, 'a'), 'refresh-token');
  assert.equal(await unseal(sealed, 'b'), null);
});

test('sign in: off to Google, back with a cookie the page cannot read, then hourly tokens', async () => {
  const start = await ask('/api/session/start?next=/%23/settings');
  const to = new URL(start.headers.get('location'));
  assert.equal(to.searchParams.get('access_type'), 'offline');
  assert.equal(to.searchParams.get('scope'), 'https://www.googleapis.com/auth/drive.appdata');
  const state = start.headers.get('set-cookie').split(';')[0];
  const back = await withGoogle({ refresh_token: 'RT', scope: to.searchParams.get('scope') },
    () => ask(`/api/session/callback?code=c&state=${to.searchParams.get('state')}`, { headers: { cookie: state } }));
  assert.equal(back.headers.get('location'), '/#/settings');
  const kept = back.headers.getSetCookie().find(c => c.startsWith('br_session='));
  assert.match(kept, /HttpOnly; Secure; SameSite=Strict/);
  assert.doesNotMatch(kept, /=RT;/);
  const token = await withGoogle({ access_token: 'AT', expires_in: 3599 }, () => ask('/api/session', { headers: { cookie: kept.split(';')[0] } }));
  assert.deepEqual(await token.json(), { on: true, token: 'AT', expiresIn: 3599 });
});

test('a made-up return from Google is refused, and only this app may sign you out', async () => {
  assert.equal((await ask('/api/session/callback?code=c&state=x')).headers.get('location'), '/?signin=failed');
  assert.equal((await ask('/api/session/end', { method: 'POST', headers: { origin: 'https://elsewhere.example' } })).status, 403);
});
