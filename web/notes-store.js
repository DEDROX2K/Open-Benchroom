// Quick notes are one file in Drive, with a copy on this computer so the wall opens at once and nothing is lost offline.
// Saving reads Drive first and merges, so two devices don't overwrite each other.
import * as drive from './drive.js';
import * as auth from './auth.js';
import { mergeNotes } from './notes-model.js';

const FILE = 'Quick notes.json', CACHE = 'benchroom.notes';
const owner = () => auth.getProfile()?.email || auth.getProfile()?.name || '';
let notes = null, fileId = null, timer = 0, writing = Promise.resolve(), dirty = false;
const keep = () => { try { localStorage.setItem(CACHE, JSON.stringify({ owner: owner(), dirty, notes })); } catch { /* storage is full: Drive still has it */ } };

const remote = async () => {
  fileId ||= (await drive.listFiles()).find(f => f.name === FILE)?.id || null;
  return fileId ? (await drive.readFile(fileId)).notes || [] : [];
};

/** All notes, deletion markers included. The array is the live one: change it, then call saveNotes(). */
export async function loadNotes() {
  let cached = null;
  try { const c = JSON.parse(localStorage.getItem(CACHE)); if (c?.owner === owner()) cached = c; } catch { /* no copy */ }
  notes ||= cached?.notes || [];
  dirty ||= !!cached?.dirty;
  try {
    notes.splice(0, notes.length, ...mergeNotes(notes, await remote()));
    keep();
    if (dirty) saveNotes();
  } catch (e) { if (e instanceof auth.AuthError || !notes.length) throw e; }
  return notes;
}

export function saveNotes() {
  dirty = true; keep();
  clearTimeout(timer);
  timer = setTimeout(flushNotes, 600);
}

export function flushNotes() {
  clearTimeout(timer);
  if (!dirty) return writing;
  return (writing = writing.then(async () => {
    if (!dirty) return;
    dirty = false;
    try {
      notes.splice(0, notes.length, ...mergeNotes(notes, await remote()));
      const body = { kind: 'benchroom-notes', version: 1, notes };
      if (fileId) await drive.writeFile(fileId, body); else fileId = (await drive.createFile(FILE, body)).id;
      keep();
    } catch { // not saved: it is kept on this computer and tried again
      dirty = true; keep(); clearTimeout(timer); timer = setTimeout(flushNotes, 15000);
    }
  }));
}
