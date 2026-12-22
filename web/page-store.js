// Saving a page without losing writing. Every change is first kept as a draft on this computer, then sent to Drive.
// A failed save is retried. Before writing, the file in Drive is compared with the copy we started from: if another
// tab or computer changed it, their version is kept as a second file before ours is written. No DOM: tested in
// test/page-store.test.js with a stand-in for Drive.
import { cleanTitle, fileName } from './files.js';

const RETRY = [2000, 5000, 15000, 30000];
export const draftKey = id => `benchroom.draft.${id}`;

export function readDraft(storage, id) {
  try { const d = JSON.parse(storage.getItem(draftKey(id))); return d && typeof d.text === 'string' ? d : null; } catch { return null; }
}

/**
 * opts: { io (drive.js), fileId, text, title, hash, storage, delay?, onState('saving'|'saved'|'error', error?),
 *         onCopy(name), onSaved(text) }
 */
export function createSaver({ io, fileId, text, title, hash, storage, delay = 800, onState = () => {}, onCopy = () => {}, onSaved = () => {}, beforeWrite = null }) {
  const saved = { text, title };
  const want = { text, title };
  let base = hash || '', timer = 0, fails = 0, stopped = false, chain = Promise.resolve();

  const pending = () => want.text !== saved.text || cleanTitle(want.title) !== saved.title;
  const keepDraft = () => {
    try {
      if (pending()) storage.setItem(draftKey(fileId), JSON.stringify({ text: want.text, title: want.title, base }));
      else storage.removeItem(draftKey(fileId));
    } catch { /* storage is full: the save to Drive still runs */ }
  };

  async function write() {
    if (stopped || !pending()) return;
    onState('saving');
    try {
      const body = want.text, name = cleanTitle(want.title);
      if (body !== saved.text) {
        if (beforeWrite) { await beforeWrite(); beforeWrite = null; } // e.g. keep the page as it was before the new editor
        const now = await io.contentHash(fileId);
        if (now && base && now !== base) {
          const theirs = await io.readText(fileId);
          if (theirs !== body) { const copy = fileName(`${name} (other version)`, 'page'); await io.createText(copy, theirs); onCopy(copy); }
        }
        const res = await io.writeText(fileId, body);
        base = res?.md5Checksum || await io.contentHash(fileId);
        saved.text = body; onSaved(body);
      }
      if (name !== saved.title) { await io.renameFile(fileId, fileName(name, 'page')); saved.title = name; }
      fails = 0; keepDraft();
      onState(pending() ? 'saving' : 'saved');
    } catch (e) {
      keepDraft(); onState('error', e);
      if (!stopped) { clearTimeout(timer); timer = setTimeout(flush, RETRY[Math.min(fails++, RETRY.length - 1)]); }
    }
  }
  function flush() { clearTimeout(timer); return (chain = chain.then(write)); }

  return {
    pending, flush,
    /** What Drive should end up holding. */
    change(next) {
      Object.assign(want, next);
      if (stopped) return;
      keepDraft();
      if (!pending()) return;
      onState('saving'); clearTimeout(timer); timer = setTimeout(flush, delay);
    },
    /** Has someone else changed the file since we last read or wrote it? */
    async changedElsewhere() { const now = await io.contentHash(fileId); return !!(now && base && now !== base); },
    /** Stop for good (the file is being deleted). */
    discard() { stopped = true; clearTimeout(timer); try { storage.removeItem(draftKey(fileId)); } catch { /* nothing to remove */ } return chain; },
  };
}
