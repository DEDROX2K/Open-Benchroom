// Google Drive storage in the app's hidden appDataFolder, over plain fetch (no gapi, no SDK).
// Files are JSON documents named like "Notes.canvas", "Plan.workbench", "Essay.page".
import * as auth from './auth.js';
import * as space from './spaces.js';
import { isTrashed, expired } from './trash-model.js';
import { createOffline } from './offline.js';
import { offlineStore } from './offline-db.js';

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

/** Every file in the app's folder that isn't in the trash, newest first: [{ id, name, modifiedTime }]. */
export const listFiles = async () => (await offline.listAll()).filter(f => !isTrashed(f));
/** What is in the trash. */
export const listTrash = async () => (await offline.listAll()).filter(isTrashed);

async function netList() {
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

const of = (id, query = '') => `${API}/files/${encodeURIComponent(id)}${query}`;
const TYPE = { json: 'application/json', text: 'text/markdown; charset=UTF-8' };
const packed = (type, value) => (type === 'json' ? JSON.stringify(value) : value);

// Drive itself, as offline.js uses it: every read and change goes through there, so it works with no connection.
const net = {
  list: netList,
  get: async id => (await call(of(id, `?fields=${FIELDS}`))).json(),
  read: async (id, type) => { const res = await call(of(id, '?alt=media')); return type === 'json' ? res.json() : type === 'blob' ? res.blob() : res.text(); },
  write: async (id, type, value) => (await call(
    `${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media&fields=${FIELDS}`,
    { method: 'PATCH', headers: { 'Content-Type': TYPE[type] || value.type || 'application/octet-stream' }, body: packed(type, value) },
  )).json(),
  create: async (meta, type, value) => {
    const boundary = `ob${crypto.randomUUID()}`;
    const content = TYPE[type] || meta.mimeType || 'application/octet-stream';
    const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ ...meta, parents: ['appDataFolder'] })}\r\n--${boundary}\r\nContent-Type: ${content}\r\n\r\n`;
    const tail = `\r\n--${boundary}--`;
    const body = type === 'blob' ? new Blob([head, value, tail]) : head + packed(type, value) + tail;
    return (await call(`${UPLOAD}/files?uploadType=multipart&fields=${FIELDS}`,
      { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body })).json();
  },
  patch: async (id, body) => (await call(of(id, `?fields=${FIELDS}`),
    { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json(),
  remove: async id => { await call(of(id), { method: 'DELETE' }); },
  ids: async count => (await (await call(`${API}/files/generateIds?space=appDataFolder&count=${count}`)).json()).ids || [],
};
const offline = createOffline({
  net, store: offlineStore(), online: () => globalThis.navigator?.onLine !== false,
  onQueue: n => { globalThis.dispatchEvent?.(new CustomEvent('benchroom:unsent', { detail: n })); },
});
/** Send what was changed with no connection, then fetch what this device lacks (app.js asks at start and on reconnect). */
export async function catchUp() { await offline.flush(); await offline.listAll(); await offline.fill(); }
/** How many changes are still waiting to be sent. */
export const unsentCount = () => offline.pending();
/** Take the copy of your files off this device (signing out). */
export const forgetCopy = () => offline.forget();

/** The parsed JSON inside a file. */
export const readFile = id => offline.read(id, 'json');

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
export const writeFile = (id, json) => queued(id, () => offline.write(id, 'json', json));

// what you make is in the workspace you are in (spaces.js): files and folders say so from the start
const placed = name => (space.current() && (kindOf(name) || /\.folder$/.test(name)) ? { appProperties: { space: space.current() } } : {});

/** Make a new file in the app's folder. Resolves with { id, name, modifiedTime }. */
export const createFile = (name, json) => offline.create({ name, ...placed(name) }, 'json', json);

/** The text inside a file (Markdown documents). */
export const readText = id => offline.read(id, 'text');

/** A fingerprint of a file's content only (renames and tags don't change it). */
export async function contentHash(id) { return (await getFile(id)).md5Checksum || ''; }

/** Replace a text file's content. Queued per file like writeFile. */
export const writeText = (id, text) => queued(id, () => offline.write(id, 'text', text));

/** Make a new Markdown file in the app's folder. Resolves with { id, name, modifiedTime }. */
export const createText = (name, text = '') => offline.create({ name, mimeType: 'text/markdown', ...placed(name) }, 'text', text);

export const renameFile = (id, name) => offline.patch(id, { name });

/** Keep a short comma-separated list of tags on a file (Drive's appProperties, so the file itself isn't touched). */
export const setTags = (id, tags) => offline.patch(id, { appProperties: { tags: tags.join(',').slice(0, 120) } });
/** Mark a file as a favourite (a flag in Drive's appProperties, so it follows you between computers). */
export const setFavourite = (id, on) => offline.patch(id, { appProperties: { fav: on ? '1' : null } });
/** Set or clear (null) entries in a file's appProperties: its folder, a folder's colour and icon. */
export const setProps = (id, appProperties) => offline.patch(id, { appProperties });
export const isFavourite = f => f?.appProperties?.fav === '1';
export const tagsOf = f => String(f?.appProperties?.tags || '').split(',').filter(Boolean);

/** Into the trash, and out of it again (trash-model.js). */
export const trashFile = id => setProps(id, { trashed: String(Date.now()) });
export const restoreFile = id => setProps(id, { trashed: null });
/** Delete what has been in the trash for 30 days. */
export async function purgeTrash() { for (const f of (await listTrash()).filter(f => expired(f))) await deleteFile(f.id); }

/** Gone for good: only the trash does this (and saves nobody made, like an empty draft). */
export const deleteFile = id => offline.remove(id);

/** A file's name and modified time, without its content. */
export const getFile = id => offline.get(id);

/** Store a binary file (an image) in the app's folder. Resolves with { id, name, modifiedTime }. */
export const createBlob = (name, blob, mimeType = blob.type || 'application/octet-stream') => offline.create({ name, mimeType }, 'blob', blob);

/** The raw bytes of a file as a Blob. */
export const readBlob = id => offline.read(id, 'blob');
