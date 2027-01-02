// Where Blindspot keeps things. Dates and card choices: one small file in Drive (Compass.compass), with a copy on this
// computer so it opens at once. Everything you write: ordinary Markdown pages, saved like any page. Actions: Tasks.
import * as drive from '../drive.js';
import * as auth from '../auth.js';
import { createSaver, readDraft } from '../page-store.js';
import { fileName, scaffold } from '../files.js';
import { normalizeWorkbench, newGroup, newItem } from '../workbench-model.js';
import { targetId, setTarget, createInbox } from '../tasks.js';
import { noteWorkbench } from '../notify.js';
import { emptyData, mergeData, parseDoc, writeDoc, readAnswer, setAnswer, fromYmd } from './model.js';
import { emptyHistory, mergeHistory, record } from './review-data.js';
import { mergeLetters } from './letters-data.js';

const FILE = 'Compass.compass', CACHE = 'benchroom.compass', DRAFT = 'benchroom.compass.draft.';
const owner = () => auth.getProfile()?.email || auth.getProfile()?.name || '';
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

export const state = { data: emptyData(), history: emptyHistory(), letters: [], loaded: false, status: 'Saved' };
const subs = new Set();
export const onStore = fn => { subs.add(fn); return () => subs.delete(fn); };
const tell = what => subs.forEach(f => f(what));
const setStatus = s => { state.status = s; tell('status'); };

let fileId = null, timer = 0, dirty = false, chain = Promise.resolve();
const keep = () => { try { localStorage.setItem(CACHE, JSON.stringify({ owner: owner(), dirty, data: state.data })); } catch { /* full: Drive still has it */ } };

/** Show the copy on this computer at once. */
export function loadCached() {
  const c = read(CACHE);
  if (c && c.owner === owner() && c.data) { state.data = { ...emptyData(), ...c.data }; dirty = !!c.dirty; }
  const held = read(LETTERS_CACHE);
  if (held && held.owner === owner() && held.letters) { state.letters = held.letters; lettersDirty = !!held.dirty; }
  const past = read(HIST_CACHE);
  if (past && past.owner === owner() && past.history) { state.history = mergeHistory(past.history); histDirty = !!past.dirty; }
}
const remote = async () => {
  fileId ||= (await drive.listFiles()).find(f => f.name === FILE)?.id || null;
  return fileId ? drive.readFile(fileId) : null;
};
export async function load() {
  try {
    const theirs = await remote();
    if (theirs) state.data = mergeData(state.data, theirs);
    state.loaded = true; keep();
    const past = await remoteHistory();
    if (past) state.history = mergeHistory(state.history, past);
    startHistory();
    const post = await remoteLetters();
    if (post) state.letters = mergeLetters(state.letters, post);
    if (lettersDirty) saveLetters(); else keepLetters();
    if (dirty) save();
  } catch (e) { setStatus('Offline: showing the copy on this computer'); startHistory(); if (e instanceof auth.AuthError) throw e; }
  tell('data');
}
/** Call after changing state.data. `touched` is the cycle that changed, if one did. */
export function save(touched) {
  if (touched) touched.updatedAt = Date.now();
  dirty = true; keep(); setStatus('Saving…');
  clearTimeout(timer); timer = setTimeout(flushData, 600);
  if (historyReady && record(state.history, state.data)) saveHistory();
}

// ---------- history: dated snapshots for Review ----------
// A file of its own, so an older Benchroom that rewrites Compass.compass can't drop them. Snapshots are only ever added.
const HIST_FILE = 'Compass history.compass', HIST_CACHE = 'benchroom.compass.history';
let histId = null, histTimer = 0, histDirty = false, historyReady = false;
const keepHistory = () => { try { localStorage.setItem(HIST_CACHE, JSON.stringify({ owner: owner(), dirty: histDirty, history: state.history })); } catch { /* full: Drive still has it */ } };
const remoteHistory = async () => {
  histId ||= (await drive.listFiles()).find(f => f.name === HIST_FILE)?.id || null;
  return histId ? drive.readFile(histId) : null;
};
/** The first look, once the newest data is here: what is already there is where its history begins. */
function startHistory() {
  historyReady = true;
  const fresh = !state.history.from, added = record(state.history, state.data, Date.now(), true);
  if (added || histDirty) saveHistory(); else if (fresh) keepHistory();
}
export const historyIsReady = () => historyReady;
/** Call after adding to state.history. */
export function saveHistory() {
  histDirty = true; keepHistory();
  clearTimeout(histTimer); histTimer = setTimeout(flushHistory, 600);
}
function flushHistory() {
  clearTimeout(histTimer);
  return (chain = chain.then(async () => {
    if (!histDirty) return;
    histDirty = false;
    try {
      const theirs = await remoteHistory();
      if (theirs) state.history = mergeHistory(state.history, theirs);
      if (histId) await drive.writeFile(histId, state.history); else histId = (await drive.createFile(HIST_FILE, state.history)).id;
      keepHistory();
    } catch {
      histDirty = true; keepHistory();
      histTimer = setTimeout(flushHistory, 15000);
    }
  }));
}
// ---------- letters to yourself (letters-data.js): a file of their own, for the same reason as the history ----------
const LETTERS_FILE = 'Letters.compass', LETTERS_CACHE = 'benchroom.compass.letters';
let lettersId = null, lettersTimer = 0, lettersDirty = false;
const keepLetters = () => { try { localStorage.setItem(LETTERS_CACHE, JSON.stringify({ owner: owner(), dirty: lettersDirty, letters: state.letters })); } catch { /* full: Drive still has it */ } };
const remoteLetters = async () => {
  lettersId ||= (await drive.listFiles()).find(f => f.name === LETTERS_FILE)?.id || null;
  return lettersId ? drive.readFile(lettersId) : null;
};
/** Call after changing state.letters. */
export function saveLetters() {
  lettersDirty = true; keepLetters();
  clearTimeout(lettersTimer); lettersTimer = setTimeout(flushLetters, 600);
}
function flushLetters() {
  clearTimeout(lettersTimer);
  return (chain = chain.then(async () => {
    if (!lettersDirty) return;
    lettersDirty = false;
    try {
      const theirs = await remoteLetters();
      // taken in letter by letter: the screen holds on to the ones it is writing
      if (theirs) for (const l of mergeLetters(state.letters, theirs)) {
        const mine = state.letters.find(x => x.id === l.id);
        if (!mine) state.letters.push(l); else if (l !== mine) Object.assign(mine, l);
      }
      if (lettersId) await drive.writeFile(lettersId, state.letters); else lettersId = (await drive.createFile(LETTERS_FILE, state.letters)).id;
      keepLetters();
    } catch {
      lettersDirty = true; keepLetters();
      lettersTimer = setTimeout(flushLetters, 15000);
    }
  }));
}

export const saveSettings = () => { state.data.settingsAt = Date.now(); save(); };
function flushData() {
  clearTimeout(timer);
  return (chain = chain.then(async () => {
    if (!dirty) return;
    dirty = false;
    try {
      const theirs = await remote();
      if (theirs) {
        const both = mergeData(state.data, theirs);
        state.data.cycles = both.cycles.map(c => state.data.cycles.find(x => x.id === c.id && x.updatedAt >= c.updatedAt) || c);
        state.data.loops = both.loops;
        state.data.fears = both.fears;
        state.data.feelings = both.feelings;
        state.data.ladders = both.ladders;
        state.data.sides = both.sides;
        state.data.energy = both.energy;
        state.data.calibration = both.calibration;
        state.data.sectors = both.sectors;
        state.data.timeline = both.timeline;
        state.data.compare = both.compare;
        state.data.rehearse = both.rehearse;
        state.data.map = both.map;
        state.data.flows = both.flows;
      }
      if (fileId) await drive.writeFile(fileId, state.data); else fileId = (await drive.createFile(FILE, state.data)).id;
      state.loaded = true; keep(); setStatus(dirty ? 'Saving…' : 'Saved');
    } catch {
      dirty = true; keep(); setStatus('Not saved yet. It is kept on this computer.');
      timer = setTimeout(flushData, 15000);
    }
  }));
}

// ---------- documents ----------
const docs = new Map();
const month = c => fromYmd(c.start).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
const DOC_NAME = { past: 'Past', present: 'Present', future: 'Future', checkins: 'Check-ins' };
export const docTitle = (c, kind) => `Blindspot ${DOC_NAME[kind]}, ${month(c)} (cycle ${c.n})`;

/** The page behind one stage (or the check-ins) of a cycle. It is only made once something is written in it. */
export function openDoc(c, kind, headings) {
  const key = `${c.id}.${kind}`;
  let d = docs.get(key);
  if (!d) {
    d = { doc: null, saver: null, making: null, failed: false, text: '' };
    d.ready = loadDoc(c, kind, key, d, headings).catch(e => { docs.delete(key); throw e; });
    docs.set(key, d);
  }
  if (d.doc) for (const h of headings) d.known.add(h);
  d.known ||= new Set(headings);
  return d;
}
async function loadDoc(c, kind, key, d, headings) {
  d.known = new Set([...headings, ...(c.headings[kind] || [])]);
  const id = c.docs[kind];
  let text = `# ${docTitle(c, kind)}\n`, hash = '', there = false;
  if (id) {
    try { text = await drive.readText(id); hash = await drive.contentHash(id); there = true; }
    catch (e) { if (e.status !== 404) throw e; delete c.docs[kind]; save(c); } // the page was deleted: start a new one when needed
  }
  if (there) makeSaver(c, kind, d, id, text, hash);
  const draft = there ? readDraft(localStorage, id) : read(DRAFT + key);
  d.text = draft?.text ?? text;
  d.doc = parseDoc(d.text, d.known);
  if (draft && there) d.saver.change({ text: d.text });
}
function makeSaver(c, kind, d, id, text, hash) {
  d.saver = createSaver({ io: drive, fileId: id, text, title: docTitle(c, kind), hash, storage: localStorage,
    onState: s => setStatus(s === 'saved' ? 'Saved' : s === 'error' ? 'Not saved yet. It is kept on this computer.' : 'Saving…') });
}
export const answer = (d, heading) => (d.doc ? readAnswer(d.doc, heading) : '');
export function write(c, kind, d, heading, text) {
  if (!d.doc) return;
  d.known.add(heading);
  if (!(c.headings[kind] ||= []).includes(heading)) { c.headings[kind].push(heading); save(c); }
  setAnswer(d.doc, heading, text);
  d.text = writeDoc(d.doc);
  if (d.saver) return d.saver.change({ text: d.text, title: docTitle(c, kind) });
  // no page yet: keep a draft here and make the page at the next pause
  const key = `${c.id}.${kind}`;
  try { localStorage.setItem(DRAFT + key, JSON.stringify({ text: d.text })); } catch { /* full */ }
  setStatus('Saving…');
  clearTimeout(d.wait); d.wait = setTimeout(() => create(c, kind, d), 800);
}
function create(c, kind, d) {
  clearTimeout(d.wait);
  if (d.saver || d.making) return d.making;
  return (d.making = (async () => {
    const sent = d.text;
    try {
      const f = await drive.createText(fileName(docTitle(c, kind), 'page'), sent);
      const live = state.data.cycles.find(x => x.id === c.id) || c; // the data may have been re-read meanwhile
      c.docs[kind] = live.docs[kind] = f.id; save(live);
      makeSaver(c, kind, d, f.id, sent, f.md5Checksum || '');
      localStorage.removeItem(DRAFT + `${c.id}.${kind}`);
      if (d.text !== sent) d.saver.change({ text: d.text }); else setStatus('Saved');
    } catch { setStatus('Not saved yet. It is kept on this computer.'); d.wait = setTimeout(() => create(c, kind, d), 15000); }
    finally { d.making = null; }
  })());
}
/** Write everything out now: on leaving the screen or closing the app. */
export function flush() {
  flushData();
  flushHistory();
  flushLetters();
  for (const [key, d] of docs) {
    if (d.saver) d.saver.flush();
    else if (d.doc && localStorage.getItem(DRAFT + key)) { const [id, kind] = key.split('.'), c = state.data.cycles.find(x => x.id === id); if (c) create(c, kind, d); }
  }
}
/** Forget documents held in memory, so they are read again (they may have been edited in Pages). */
export function refreshDocs() { for (const [k, d] of docs) if (d.saver && !d.saver.pending()) docs.delete(k); }

// ---------- tasks ----------
/** Put an action in the "Blindspot" section of the task list you send things to. Resolves with { wbId, wbTitle }. */
export async function addAction(name, notes = '', date = null) {
  let wbId = targetId();
  if (!wbId) { wbId = (await createInbox()).id; setTarget(wbId); }
  let raw;
  try { raw = await drive.readFile(wbId); }
  catch (e) { if (e.status !== 404) throw e; wbId = (await createInbox()).id; setTarget(wbId); raw = scaffold('workbench', 'Tasks'); }
  const S = normalizeWorkbench(raw);
  let g = S.groups.find(x => x.name === 'Blindspot' || x.name === 'Compass');
  if (!g) { g = newGroup(S.groups.length); g.name = 'Blindspot'; S.groups.push(g); }
  g.name = 'Blindspot'; // the list's section had the old name
  const item = newItem(name.slice(0, 120));
  item.notes = notes;
  item.date = date;
  g.items.push(item);
  await drive.writeFile(wbId, S);
  noteWorkbench(wbId, S);
  return { wbId, wbTitle: S.title };
}
