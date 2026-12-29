// Staying signed in on the web app (user, 2026-12-29). A browser alone only gets a Google token that lasts an hour, so
// this Cloudflare Pages Function keeps Google's long-lived refresh token for you, encrypted, in a cookie that only it can
// read, and hands the page a fresh hourly token when asked. Nothing is stored on the server and nothing else is called.
// Off until GOOGLE_CLIENT_SECRET is set in the Pages project (docs/DECISIONS.md, "Staying signed in"); the app then
// signs in the old way.
//
//   GET  /api/session            { on, token, expiresIn }  (on: false when not set up, no token when signed out)
//   GET  /api/session/start      off to Google's sign-in
//   GET  /api/session/callback   back from Google: keep the refresh token, return to the app
//   POST /api/session/end        sign out: revoke and forget
import { GOOGLE_CLIENT_ID } from '../../../web/config.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const KEEP = 'br_session', STATE = 'br_state';
const YEAR = 400 * 86400; // the longest a browser keeps a cookie

const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const keyFor = async secret => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(`benchroom-session:${secret}`)), 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function seal(text, secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const out = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(secret), enc.encode(text)));
  return b64(new Uint8Array([...iv, ...out]));
}
export async function unseal(sealed, secret) {
  try {
    const all = unb64(sealed);
    return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await keyFor(secret), all.slice(12)));
  } catch { return null; }
}

const cookies = request => Object.fromEntries((request.headers.get('cookie') || '').split(';').map(c => c.trim().split('=')).filter(p => p.length === 2));
const cookie = (name, value, age, site) => `${name}=${value}; Path=/api/session; Max-Age=${age}; HttpOnly; Secure; SameSite=${site}`;
const json = (body, { status = 200, set = [] } = {}) => {
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  for (const c of set) headers.append('Set-Cookie', c);
  return new Response(JSON.stringify(body), { status, headers });
};
const go = (to, set = []) => {
  const headers = new Headers({ Location: to, 'Cache-Control': 'no-store' });
  for (const c of set) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
};
const google = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
// only back to a page of this app
const safeNext = next => (/^\/(?![/\\])/.test(next || '') ? next : '/');

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const step = url.pathname.replace(/^\/api\/session\/?/, '');
  const secret = env.GOOGLE_CLIENT_SECRET, id = env.GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID;
  if (!secret) return json({ on: false });
  const redirect = `${url.origin}/api/session/callback`;

  if (step === 'start') {
    const state = b64(crypto.getRandomValues(new Uint8Array(16)));
    const ask = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    const hint = url.searchParams.get('hint');
    const params = { client_id: id, redirect_uri: redirect, response_type: 'code', scope: SCOPE, access_type: 'offline', state,
      prompt: url.searchParams.has('pick') ? 'select_account consent' : 'consent', ...(hint ? { login_hint: hint } : {}) };
    for (const [k, v] of Object.entries(params)) ask.searchParams.set(k, v);
    return go(ask.toString(), [cookie(STATE, `${state}.${b64(enc.encode(safeNext(url.searchParams.get('next'))))}`, 600, 'Lax')]);
  }

  if (step === 'callback') {
    const [state, next64] = (cookies(request)[STATE] || '').split('.');
    const next = next64 ? safeNext(dec.decode(unb64(next64))) : '/';
    const gone = cookie(STATE, '', 0, 'Lax');
    const code = url.searchParams.get('code');
    if (!code || !state || url.searchParams.get('state') !== state) return go('/?signin=failed', [gone]);
    const res = await google('https://oauth2.googleapis.com/token', { code, client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: 'authorization_code' });
    const got = res.ok ? await res.json() : null;
    if (!got?.refresh_token) return go('/?signin=failed', [gone]);
    if (!String(got.scope || '').split(' ').includes(SCOPE)) return go('/?signin=drive', [gone]);
    return go(next, [gone, cookie(KEEP, await seal(got.refresh_token, secret), YEAR, 'Strict')]);
  }

  const sealed = cookies(request)[KEEP];
  const refresh = sealed ? await unseal(sealed, secret) : null;

  if (step === 'end') {
    if (request.method !== 'POST' || request.headers.get('origin') !== url.origin) return json({ error: 'refused' }, { status: 403 });
    if (refresh) await google('https://oauth2.googleapis.com/revoke', { token: refresh }).catch(() => {});
    return json({ on: true }, { set: [cookie(KEEP, '', 0, 'Strict')] });
  }

  if (step) return json({ error: 'not found' }, { status: 404 });
  if (!refresh) return json({ on: true });
  const res = await google('https://oauth2.googleapis.com/token', { refresh_token: refresh, client_id: id, client_secret: secret, grant_type: 'refresh_token' });
  if (res.status === 400 || res.status === 401) return json({ on: true }, { set: [cookie(KEEP, '', 0, 'Strict')] }); // Google took it back
  if (!res.ok) return json({ error: 'Google did not answer' }, { status: 502 });
  const got = await res.json();
  // seen again today: the cookie's time starts over
  return json({ on: true, token: got.access_token, expiresIn: got.expires_in }, { set: [cookie(KEEP, sealed, YEAR, 'Strict')] });
}
