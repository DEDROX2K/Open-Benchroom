// Google Drive storage in the app's hidden appDataFolder, over plain fetch (no gapi, no SDK).
// Files are JSON documents named like "Notes.canvas", "Plan.workbench", "Essay.page".
import * as auth from './auth.js';
import * as space from './spaces.js';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FIELDS = 'id,name,modifiedTime,mimeType,appProperties,md5Checksum';

export class DriveError extends Error {
  constructor(message, status) { super(message); this.name = 'DriveError'; this.status = status; }
}

// Documents are Markdown ("Essay.md"); older ones are "Essay.page" JSON and are converted when opened (page.js).
export const TYPES = ['canvas', 'workbench', 'page', 'md', 'plan'];
/** "Plan.workbench" -> "workbench", "Essay.md" and "Essay.page" -> "page", anything else -> null. */
export const kindOf = name => { const m = /\.([a-z]+)$/.exec(name || ''); return m && TYPES.includes(m[1]) ? (m[1] === 'md' ? 'page' : m[1]) : null; };
export const titleOf = name => String(name || '').replace(/\.(canvas|workbench|page|md|plan)$/, '');
export const isMarkdown = name => /\.md$/i.test(name || '');

async function call(url, init = {}, retry = true) {
  const token = auth.getToken() || await auth.renew(); // waits, if it takes a press from you
  const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  if (res.status === 401 && retry) {
    // The token was rejected: drop it and get another one.
    auth.dropToken();
    return call(url, init, false);
  }
  // never a reload here: the sign-in screen goes up over what you have (lock.js)
  if (res.status === 401) { auth.dropToken(); throw new auth.AuthError('Your Google session ended. Sign in again.'); }
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try { const j = await res.json(); if (j?.error?.message) msg = j.error.message; } catch { /* not JSON */ }
    if (res.status === 403 && /insufficient.*scopes/i.test(msg)) { auth.needDrive(); throw new auth.AuthError(auth.DRIVE_NOTICE, 'scope'); }
    throw new DriveError(msg, res.status);
  }
  return res;
}

/** Every file in the app's folder, newest first: [{ id, name, modifiedTime }]. */
export async function listFiles() {
  const out = [];
  let pageToken = '';
  do {
    const u = new URL(`${API}/files`);
    u.searchParams.set('spaces', 'appDataFolder');
    u.searchParams.set('pageSize', '1000');
    u.searchParams.set('orderBy', 'modifiedTime desc');
    u.searchParams.set('fields', `nextPageToken,files(${FIELDS})`);
    if (pageToken) u.searchParams.set('pageToken', pageToken);
    const j = await (await call(u)).json();
    out.push(...(j.files || []));
    pageToken = j.nextPageToken || '';
  } while (pageToken);
  return out;
}

/** The parsed JSON inside a file. */
export async function readFile(id) {
  return (await call(`${API}/files/${encodeURIComponent(id)}?alt=media`)).json();
}

// Writes to one file go out one at a time, in order, so a slow save can never land after a newer one.
const chains = new Map();
const queued = (id, job) => {
  const run = (chains.get(id) || Promise.resolve()).catch(() => {}).then(job);
  const tail = run.finally(() => { if (chains.get(id) === tail) chains.delete(id); });
  chains.set(id, tail);
  return run;
};

/** The earlier saves Drive still holds of a file, oldest first: [{ id, modifiedTime }]. */
export async function listRevisions(id) {
  const out = [];
  let pageToken = '';
  do {
    const u = new URL(`${API}/files/${encodeURIComponent(id)}/revisions`);
    u.searchParams.set('pageSize', '200');
    u.searchParams.set('fields', 'nextPageToken,revisions(id,modifiedTime)');
    if (pageToken) u.searchParams.set('pageToken', pageToken);
    const j = await (await call(u)).json();
    out.push(...(j.revisions || []));
    pageToken = j.nextPageToken || '';
  } while (pageToken);
  return out;
}

/** The parsed JSON of one of those saves. */
export async function readRevision(id, rev) {
  return (await call(`${API}/files/${encodeURIComponent(id)}/revisions/${encodeURIComponent(rev)}?alt=media`)).json();
}

/** Replace a file's content with `json`. Resolves with { id, name, modifiedTime }. */
export function writeFile(id, json) {
  return queued(id, async () => (await call(
    `${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media&fields=${FIELDS}`,
    { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(json) },
  )).json());
}

// what you make is in the workspace you are in (spaces.js): files and folders say so from the start
const placed = name => (space.current() && (kindOf(name) || /\.folder$/.test(name)) ? { appProperties: { space: space.current() } } : {});

/** Make a new file in the app's folder. Resolves with { id, name, modifiedTime }. */
export async function createFile(name, json) {
  const boundary = `ob${crypto.randomUUID()}`;
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: ['appDataFolder'], ...placed(name) })}\r\n`
    + `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(json)}\r\n--${boundary}--`;
  return (await call(`${UPLOAD}/files?uploadType=multipart&fields=${FIELDS}`,
    { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body })).json();
}

/** The text inside a file (Markdown documents). */
export async function readText(id) {
  return (await call(`${API}/files/${encodeURIComponent(id)}?alt=media`)).text();
}

/** A fingerprint of a file's content only (renames and tags don't change it). */
export async function contentHash(id) { return (await getFile(id)).md5Checksum || ''; }

/** Replace a text file's content. Queued per file like writeFile. */
export function writeText(id, text) {
  return queued(id, async () => (await call(
    `${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media&fields=${FIELDS}`,
    { method: 'PATCH', headers: { 'Content-Type': 'text/markdown; charset=UTF-8' }, body: text },
  )).json());
}

/** Make a new Markdown file in the app's folder. Resolves with { id, name, modifiedTime }. */
export async function createText(name, text = '') {
  const boundary = `ob${crypto.randomUUID()}`;
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: ['appDataFolder'], mimeType: 'text/markdown', ...placed(name) })}\r\n`
    + `--${boundary}\r\nContent-Type: text/markdown; charset=UTF-8\r\n\r\n${text}\r\n--${boundary}--`;
  return (await call(`${UPLOAD}/files?uploadType=multipart&fields=${FIELDS}`,
    { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body })).json();
}

export async function renameFile(id, name) {
  return (await call(`${API}/files/${encodeURIComponent(id)}?fields=${FIELDS}`,
    { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) })).json();
}

/** Keep a short comma-separated list of tags on a file (Drive's appProperties, so the file itself isn't touched). */
export async function setTags(id, tags) {
  return (await call(`${API}/files/${encodeURIComponent(id)}?fields=${FIELDS}`,
    { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appProperties: { tags: tags.join(',').slice(0, 120) } }) })).json();
}
/** Mark a file as a favourite (a flag in Drive's appProperties, so it follows you between computers). */
export async function setFavourite(id, on) {
  return (await call(`${API}/files/${encodeURIComponent(id)}?fields=${FIELDS}`,
    { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appProperties: { fav: on ? '1' : null } }) })).json();
}
/** Set or clear (null) entries in a file's appProperties: its folder, a folder's colour and icon. */
export async function setProps(id, appProperties) {
  return (await call(`${API}/files/${encodeURIComponent(id)}?fields=${FIELDS}`,
    { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appProperties }) })).json();
}
export const isFavourite = f => f?.appProperties?.fav === '1';
export const tagsOf = f => String(f?.appProperties?.tags || '').split(',').filter(Boolean);

export async function deleteFile(id) {
  await call(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** A file's name and modified time, without its content. */
export async function getFile(id) {
  return (await call(`${API}/files/${encodeURIComponent(id)}?fields=${FIELDS}`)).json();
}

/** Store a binary file (an image) in the app's folder. Resolves with { id, name, modifiedTime }. */
export async function createBlob(name, blob, mimeType = blob.type || 'application/octet-stream') {
  const boundary = `ob${crypto.randomUUID()}`;
  const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: ['appDataFolder'], mimeType })}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`;
  const body = new Blob([head, blob, `\r\n--${boundary}--`]);
  return (await call(`${UPLOAD}/files?uploadType=multipart&fields=${FIELDS}`,
    { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body })).json();
}

/** The raw bytes of a file as a Blob. */
export async function readBlob(id) {
  return (await call(`${API}/files/${encodeURIComponent(id)}?alt=media`)).blob();
}
