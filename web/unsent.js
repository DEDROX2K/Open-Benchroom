// What you wrote is kept on this computer until Drive has it (user, 2026-12-30: a list of tasks was lost to a sign-in
// that had run out and a reload). keep() before sending, sent() when Drive answers, recover() when the file is opened.
// Pages, Calendar, Notes and Blindspot keep their own copies; this is for tasks, boards, plans and quotes.

const KEY = id => `benchroom.unsent.${id}`;
const read = id => { try { return JSON.parse(localStorage.getItem(KEY(id))); } catch { return null; } };
const put = (id, u) => { try { localStorage.setItem(KEY(id), JSON.stringify(u)); } catch { /* storage is full: the save to Drive still runs */ } };
const drop = id => { try { localStorage.removeItem(KEY(id)); } catch { /* nothing to remove */ } };

/** `base` is the file's md5Checksum as last read or written. */
export const keep = (id, json, base = '') => put(id, { base, json });

/** Drive took `json` and the file's fingerprint is now `base`. Anything written since stays kept. */
export function sent(id, json, base = '') {
  const u = read(id);
  if (!u) return;
  if (JSON.stringify(u.json) === JSON.stringify(json)) drop(id);
  else put(id, { ...u, base });
}

/** What to open: `mine` true means it is the unsent writing and should be saved. If the file has changed somewhere
 * else since, theirs is opened and yours becomes a file of its own beside it, so neither is lost. */
export async function recover(io, id, meta, theirs) {
  const u = read(id);
  if (!u?.json) return { json: theirs, mine: false };
  if (u.base === (meta.md5Checksum || '')) return { json: u.json, mine: true };
  if (JSON.stringify(u.json) === JSON.stringify(theirs)) { drop(id); return { json: theirs, mine: false }; }
  const [, name, ext = ''] = /^(.*?)(\.[a-z]+)?$/i.exec(meta.name || 'Unsent');
  await io.createFile(`${name} (unsent copy)${ext}`, u.json);
  drop(id);
  return { json: theirs, mine: false, copied: `${name} (unsent copy)` };
}
