// Google sign-in (Google Identity Services, loaded from Google's CDN at sign-in time) for a single user.
// The access token lives in sessionStorage only (closing the tab signs you out of this tab); the profile
// (name, picture) is cached there too so the sidebar can show it. Drive access is limited to the app's own
// hidden appDataFolder (scope drive.appdata): the app cannot see the rest of the user's Drive.
//
// That is the only scope asked for. Asked together with the profile and email ones, Google shows Drive as a box to tick,
// which people miss; asked alone, there is only Allow or Cancel. The name, picture and email come from Drive's own
// about.get, which this scope covers.

const DRIVE = 'https://www.googleapis.com/auth/drive.appdata';
const KEY = 'benchroom.auth';          // sessionStorage: { token, expiresAt, profile }
const HINT = 'benchroom.loginHint';    // localStorage: last email, so the next sign-in skips the account chooser

const ASK = 'benchroom.askDrive';      // localStorage: Drive wasn't allowed last time, so show Google's permission screen again
const ABOUT = 'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,photoLink)';
export const DRIVE_NOTICE = 'Benchroom needs your Drive to keep your files. Continue again, and allow it on Google’s screen.';

export class AuthError extends Error { constructor(message, code = 'auth') { super(message); this.name = 'AuthError'; this.code = code; } }

const listeners = new Set();
export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = what => { for (const fn of [...listeners]) { try { fn(what); } catch (e) { console.error(e); } } };

const read = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = s => sessionStorage.setItem(KEY, JSON.stringify(s));

/** The access token if there is a live one, else null. */
export function getToken() {
  const { token, expiresAt } = read();
  return token && expiresAt > Date.now() ? token : null;
}
export const isSignedIn = () => !!getToken();
export const getProfile = () => read().profile || null;
export const rememberedEmail = () => localStorage.getItem(HINT) || '';
export const askingForDrive = () => !!localStorage.getItem(ASK);

/** A sign-in without Drive is no use (an older one with the box left unticked): forget it and ask properly next time. */
export function needDrive() {
  localStorage.setItem(ASK, '1');
  expire();
}

let config = null;
async function loadConfig() {
  if (config) return config;
  let mod;
  try { mod = await import('./config.js'); }
  catch { throw new AuthError('web/config.js is missing. Copy web/config.example.js to web/config.js and fill in GOOGLE_CLIENT_ID.', 'config'); }
  if (!mod.GOOGLE_CLIENT_ID || /YOUR_CLIENT_ID/.test(mod.GOOGLE_CLIENT_ID)) throw new AuthError('GOOGLE_CLIENT_ID is not set in web/config.js.', 'config');
  return (config = mod);
}

let gsi = null;
function loadGsi() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return (gsi ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { gsi = null; s.remove(); reject(new AuthError('Could not reach Google to sign in. Check your connection.', 'network')); };
    document.head.append(s);
  }));
}

let client = null, pending = null;
async function tokenClient() {
  if (client) return client;
  const { GOOGLE_CLIENT_ID } = await loadConfig();
  await loadGsi();
  client = google.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: DRIVE,
    callback: r => { const p = pending; pending = null; if (!p) return; r.error ? p.reject(new AuthError(r.error === 'access_denied' ? DRIVE_NOTICE : r.error_description || r.error, r.error)) : p.resolve(r); },
    error_callback: e => { const p = pending; pending = null; p?.reject(new AuthError(e?.type === 'popup_closed' ? 'Sign-in was cancelled.' : e?.message || e?.type || 'Sign-in failed.', e?.type || 'auth')); },
  });
  return client;
}

async function request(prompt, pick = false) {
  const c = await tokenClient();
  const r = await new Promise((resolve, reject) => {
    pending = { resolve, reject };
    const ask = askingForDrive() ? 'consent' : prompt;
    c.requestAccessToken(pick ? { prompt: `select_account ${ask}`.trim(), login_hint: '' } : { prompt: ask, login_hint: rememberedEmail() || undefined });
  });
  if (typeof r.scope === 'string' && !r.scope.split(' ').includes(DRIVE)) {
    localStorage.setItem(ASK, '1');
    throw new AuthError(DRIVE_NOTICE, 'scope');
  }
  localStorage.removeItem(ASK);
  const prev = read();
  write({ token: r.access_token, expiresAt: Date.now() + (Number(r.expires_in) || 3600) * 1000 - 60000, profile: prev.profile });
  await loadProfile(r.access_token);
  return r.access_token;
}

/** Keep the email for next time. Another account's reminders are not this one's. */
function remember(email) {
  const before = rememberedEmail();
  if (before && before !== email) for (const k of ['benchroom.due', 'benchroom.dueScan']) localStorage.removeItem(k);
  localStorage.setItem(HINT, email);
}

async function loadProfile(token) {
  try {
    const res = await fetch(ABOUT, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return;
    const p = (await res.json()).user || {};
    const profile = { name: p.displayName || p.emailAddress || 'You', email: p.emailAddress || '', picture: p.photoLink || '' };
    write({ ...read(), profile });
    if (profile.email) remember(profile.email);
  } catch { /* the app works without an avatar */ }
}

/** Interactive sign-in. Must be called from a click (it opens Google's popup). `pick` asks Google which account. */
export async function signIn({ pick = false } = {}) {
  await request(rememberedEmail() ? '' : 'select_account', pick);
  emit('in');
  return getProfile();
}

/** Get a new token without asking again where Google allows it; throws AuthError if it needs a click. */
let refreshing = null;
export function refresh() {
  // The desktop app can't open Google's popup (see signInViaBrowser), so an ended session means signing in again.
  if (isDesktop()) return Promise.reject(new AuthError('Your Google session ended. Sign in again.', 'desktop'));
  return (refreshing ??= request('').finally(() => { refreshing = null; }));
}

// ---------- the desktop app ----------
// Google refuses to sign in inside an embedded window, so the desktop app opens the user's own browser on its local
// server (?handoff=<nonce>); that page signs in with Google and posts the token back (handOff), and the app polls for it.
export const isDesktop = () => !!window.benchroomWindow;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const json = (path, body) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export function importSession(s) {
  write({ token: s.token, expiresAt: s.expiresAt, profile: s.profile || undefined });
  if (s.profile?.email) remember(s.profile.email);
  emit('in');
}

/** Desktop sign-in: open the browser, wait for the token. `signal` cancels the wait. */
export async function signInViaBrowser({ signal } = {}) {
  const nonce = crypto.randomUUID();
  const opened = await json('/api/auth/open-browser', { nonce }).catch(() => null);
  if (!opened?.ok) throw new AuthError('Couldn’t open your browser.', 'desktop');
  const until = Date.now() + 5 * 60e3;
  while (Date.now() < until) {
    await sleep(1500);
    if (signal?.aborted) throw new AuthError('Sign-in was cancelled.', 'cancelled');
    const r = await fetch(`/api/auth/handoff?nonce=${nonce}`).catch(() => null);
    if (r?.status === 404) throw new AuthError('The sign-in expired. Try again.', 'expired');
    const j = r?.ok ? await r.json() : null;
    if (j?.token) { importSession(j); return getProfile(); }
  }
  throw new AuthError('Sign-in timed out. Try again.', 'timeout');
}

/** In the browser page opened for a hand-off, after signIn(): give the token to the desktop app. */
export async function handOff(nonce) {
  const { token, expiresAt, profile } = read();
  const r = await json('/api/auth/handoff', { nonce, token, expiresAt, profile }).catch(() => null);
  if (!r?.ok) throw new AuthError('The desktop app didn’t accept the sign-in. Is it still open?', 'handoff');
}

/** Called when a token stops working and cannot be renewed quietly: forget it and tell the app. */
export function expire() { sessionStorage.removeItem(KEY); emit('expired'); }

export async function signOut() {
  const token = getToken();
  sessionStorage.removeItem(KEY);
  localStorage.removeItem(HINT);
  try { if (token && window.google?.accounts?.oauth2) await new Promise(r => google.accounts.oauth2.revoke(token, r)); } catch { /* signing out locally is enough */ }
  emit('out');
}
