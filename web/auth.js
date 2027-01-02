// Google sign-in (Google Identity Services, loaded from Google's CDN at sign-in time) for a single user.
// The access token (an hour long) is kept on this device with the profile (name, picture), so closing the app does not
// sign you out. Where the site has its session function (functions/api/session), fresh tokens come from it without a
// word and you stay signed in; otherwise the app asks you to continue where you are, never by throwing you out. Drive access is limited to the app's own
// hidden appDataFolder (scope drive.appdata): the app cannot see the rest of the user's Drive.
//
// That is the only scope asked for. Asked together with the profile and email ones, Google shows Drive as a box to tick,
// which people miss; asked alone, there is only Allow or Cancel. The name, picture and email come from Drive's own
// about.get, which this scope covers.

const DRIVE = 'https://www.googleapis.com/auth/drive.appdata';
const KEY = 'benchroom.auth';          // localStorage: { token, expiresAt, profile }
const HINT = 'benchroom.loginHint';    // localStorage: last email, so the next sign-in skips the account chooser

const ASK = 'benchroom.askDrive';      // localStorage: Drive wasn't allowed last time, so show Google's permission screen again
const ABOUT = 'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,photoLink)';
export const DRIVE_NOTICE = 'Benchroom needs your Drive to keep your files. Continue again, and allow it on Google’s screen.';

export class AuthError extends Error { constructor(message, code = 'auth') { super(message); this.name = 'AuthError'; this.code = code; } }

const listeners = new Set();
export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = what => { for (const fn of [...listeners]) { try { fn(what); } catch (e) { console.error(e); } } };

const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = s => localStorage.setItem(KEY, JSON.stringify(s));

/** The access token if there is a live one, else null. */
export function getToken() {
  const { token, expiresAt } = read();
  return token && expiresAt > Date.now() ? token : null;
}
export const isSignedIn = () => !!getToken();
export const timeLeft = () => (read().expiresAt || 0) - Date.now();
/** True where the site's session function hands out tokens (see below). */
export const keepsSession = () => server;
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

// ---------- the site's own session (stays signed in) ----------
let server = false;
/** A token from the site's session function, or null when signed out or there is none. Throws when offline. */
async function fromSession() {
  const res = await fetch('/api/session', { cache: 'no-store' });
  if (!res.headers?.get('content-type')?.includes('application/json')) return null; // no function: the site's own page came back
  const j = await res.json();
  server = !!j.on;
  if (!j.token) { if (!res.ok && server) throw new AuthError(j.error || 'Google did not answer.', 'network'); return null; }
  write({ token: j.token, expiresAt: Date.now() + (Number(j.expiresIn) || 3600) * 1000 - 60000, profile: read().profile });
  if (!read().profile) await loadProfile(j.token);
  return j.token;
}

/** At start: find out whether the site keeps you signed in, and pick the session up if so. */
export async function resume() {
  if (isDesktop()) return;
  try { await fromSession(); } catch { /* offline: the login page or the saved token decides */ }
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
export async function signIn({ pick = false, popup = false } = {}) {
  if (server && !popup && !isDesktop()) {
    const q = new URLSearchParams({ next: location.pathname + location.search.replace(/[?&]signin=\w+/, '') + location.hash });
    if (pick) q.set('pick', '1'); else if (rememberedEmail()) q.set('hint', rememberedEmail());
    location.assign(`/api/session/start?${q}`);
    return new Promise(() => {}); // the page is leaving
  }
  // from the lock screen: the site's sign-in in a window of its own, so this page and what's on it stay
  if (server && popup && !isDesktop() && await signInWindow()) { emit('in'); return getProfile(); }
  await request(rememberedEmail() ? '' : 'select_account', pick);
  emit('in');
  return getProfile();
}

/** True once signed in that way; false if the window was blocked. */
async function signInWindow() {
  const q = new URLSearchParams({ next: '/signed.html' });
  if (rememberedEmail()) q.set('hint', rememberedEmail());
  const win = window.open(`/api/session/start?${q}`, 'benchroom-signin', 'popup,width=480,height=640'); // before any await: a press allows it
  if (!win) return false;
  for (const until = Date.now() + 5 * 60e3; Date.now() < until;) {
    await sleep(1000);
    if (await fromSession().catch(() => null)) { win.close(); return true; }
  }
  throw new AuthError('Sign-in timed out. Try again.', 'timeout');
}

/** Get a new token with nothing to see; throws AuthError if it takes a click. Google's popup is never opened from here:
 * without a press it is blocked, and with one it flashes (user, 2026-12-29). */
let refreshing = null;
export function refresh() {
  return (refreshing ??= (async () => {
    const token = isDesktop() ? null : await fromSession();
    if (token) return token;
    throw new AuthError('Your Google session ended.', 'click');
  })().finally(() => { refreshing = null; }));
}

/** A token, however it takes: quietly if it can, else the app asks you to continue (askAgain) and waits. */
let renewing = null, askAgain = null;
export const onAsk = fn => { askAgain = fn; };
export function renew() {
  return (renewing ??= (async () => {
    try { return await refresh(); }
    catch (e) { if (e.code !== 'click' || !askAgain) throw e; }
    await askAgain();
    return getToken();
  })().finally(() => { renewing = null; }));
}

/** The token Google turned down: don't offer it again. */
export const dropToken = () => write({ ...read(), token: null, expiresAt: 0 });

// ---------- the desktop app ----------
// Google refuses to sign in inside an embedded window, so the desktop app opens the user's own browser on its local
// server (?handoff=<nonce>); that page signs in with Google and posts the token back (handOff), and the app polls for it.
export const isDesktop = () => !!globalThis.window?.benchroomWindow;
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
export function expire() { localStorage.removeItem(KEY); emit('expired'); }

export async function signOut() {
  // the copy of your files on this device goes with you (loaded here: drive.js itself imports this file)
  await import('./drive.js').then(d => d.forgetCopy()).catch(() => {});
  const token = getToken();
  localStorage.removeItem(KEY);
  localStorage.removeItem(HINT);
  if (server) await fetch('/api/session/end', { method: 'POST' }).catch(() => {});
  try { if (token && window.google?.accounts?.oauth2) await new Promise(r => google.accounts.oauth2.revoke(token, r)); } catch { /* signing out locally is enough */ }
  emit('out');
}
