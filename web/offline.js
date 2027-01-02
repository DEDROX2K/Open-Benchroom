// Working with no connection (user, 2027-01-02). A copy of your files is kept on this device: the list, and what is in
// each one. With no network they are read from it, and what you change goes into a queue that is sent, in order, when
// you're back. If a file changed somewhere else meanwhile, yours becomes "(offline copy)" beside it, so neither is lost.
// No DOM and no Drive in here: drive.js hands in both, and test/offline.test.js hands in stand-ins.

/** fetch() itself failing is a TypeError; Google answering with an error is not. */
export const noNetwork = e => e instanceof TypeError || e?.name === 'TypeError';

const named = name => { const [, stem, ext = ''] = /^(.*?)(\.[a-z]+)?$/i.exec(name || 'Untitled'); return { stem, ext }; };
// documents get a copy beside them; the app's own files (Blindspot, notes, calendar) have no list to show one in
const DOC = /\.(canvas|workbench|page|md|plan)$/i;

/**
 * opts: { net: { list(), get(id), read(id, type), write(id, type, value), create(meta, type, value), patch(id, body),
 *         remove(id), ids(n) }, store: { get(key), set(key, value), del(key), clear() }, online() }
 * `type` is 'json', 'text' or 'blob'.
 */
export function createOffline({ net, store, online = () => true, onQueue = () => {} }) {
  let list = null, queue = [], pool = [], seq = 0, ready = null, sending = null, sendingOp = null;
  const alias = new Map(); // id -> { real, shown }: a fingerprint we made up keeps standing for the one Drive gave it
  const load = () => (ready ||= (async () => {
    list = await store.get('list') || null;
    queue = await store.get('queue') || [];
    pool = await store.get('ids') || [];
    seq = queue.reduce((n, op) => Math.max(n, op.seq), 0);
  })());
  const keepQueue = async () => { await store.set('queue', queue); onQueue(queue.length); };
  const shown = f => { const a = alias.get(f.id); return a && f.md5Checksum === a.real ? { ...f, md5Checksum: a.shown } : f; };
  let stamp = '';
  async function keepList(next) {
    list = next;
    const now = list.map(f => f.id + f.name + (f.md5Checksum || '') + JSON.stringify(f.appProperties || {})).join();
    if (now !== stamp) { stamp = now; await store.set('list', list); }
  }
  const find = id => (list || []).find(f => f.id === id);
  const props = (f, more) => {
    const out = { ...(f.appProperties || {}) };
    for (const [k, v] of Object.entries(more || {})) if (v == null) delete out[k]; else out[k] = v;
    return out;
  };
  /** What a waiting change does to the list, so it reads as already done. */
  function apply(files, op) {
    if (op.kind === 'create') return [{ ...op.meta }, ...files.filter(f => f.id !== op.id)];
    if (op.kind === 'remove') return files.filter(f => f.id !== op.id);
    return files.map(f => (f.id !== op.id ? f : { ...f, modifiedTime: op.at,
      ...(op.kind === 'write' ? { md5Checksum: op.hash } : {}),
      ...(op.kind === 'patch' ? { ...(op.body.name ? { name: op.body.name } : {}), appProperties: props(f, op.body.appProperties) } : {}) }));
  }
  const waiting = id => queue.some(op => op.id === id);
  const keepContent = (id, type, value, md5) => store.set(`file:${id}`, { type, value, md5 });

  async function add(op) {
    op.seq = ++seq; op.at = new Date().toISOString(); op.hash ||= `local-${seq}`;
    // a file saved many times while away is sent once
    const last = queue.findLast(x => x.id === op.id && x !== sendingOp);
    if (op.kind === 'write' && last && (last.kind === 'write' || last.kind === 'create')) {
      last.value = op.value; last.hash = op.hash;
      if (last.meta) last.meta.md5Checksum = op.hash;
    } else if (op.kind === 'remove' && queue.some(x => x.id === op.id && x.kind === 'create' && x !== sendingOp)) {
      queue = queue.filter(x => x.id !== op.id); // made and deleted while away: Drive never hears of it
    } else queue.push(op);
    await keepList(apply(list || [], op));
    await keepQueue();
    return find(op.id) || { id: op.id };
  }

  /** Send what is waiting, oldest first. Stops where the network does. */
  function flush() {
    return (sending ||= (async () => {
      await load();
      while (queue.length && online()) {
        const op = sendingOp = queue[0];
        try { await send(op); } catch (e) {
          if (noNetwork(e) || e?.name === 'AuthError' || e?.status >= 500 || e?.status === 429) break;
          // deleted somewhere else: what you wrote is kept as a file of its own; anything else has nothing left to do
          if (op.kind === 'write' && e?.status === 404) await copyOf(op);
        }
        queue = queue.filter(x => x !== op);
        await keepQueue();
      }
    })().finally(() => { sending = null; sendingOp = null; }));
  }
  const copyOf = op => {
    const { stem, ext } = named(op.name);
    return net.create({ name: `${stem} (offline copy)${ext}`, appProperties: {} }, op.type, op.value);
  };
  async function send(op) {
    if (op.kind === 'create') {
      let made;
      try { made = await net.create({ id: op.id, name: op.meta.name, mimeType: op.meta.mimeType, appProperties: op.meta.appProperties }, op.type, op.value); }
      catch (e) { if (e?.status !== 409) throw e; made = await net.write(op.id, op.type, op.value); } // it had gone through
      if (made?.md5Checksum) alias.set(op.id, { real: made.md5Checksum, shown: op.hash });
    } else if (op.kind === 'write') {
      const theirs = await net.get(op.id);
      if (op.base && theirs.md5Checksum && theirs.md5Checksum !== op.base && DOC.test(op.name)) return void await copyOf(op);
      const res = await net.write(op.id, op.type, op.value);
      if (res?.md5Checksum) alias.set(op.id, { real: res.md5Checksum, shown: op.hash });
      for (const later of queue) if (later !== op && later.id === op.id && later.kind === 'write') later.base = res?.md5Checksum || '';
    } else if (op.kind === 'patch') await net.patch(op.id, op.body);
    else await net.remove(op.id).catch(e => { if (e?.status !== 404) throw e; });
  }

  // ---------- what drive.js calls ----------
  async function listAll() {
    await load();
    if (online()) {
      try {
        if (queue.length) await flush();
        const theirs = (await net.list()).map(shown);
        await keepList(queue.reduce(apply, theirs));
        return list;
      } catch (e) { if (!noNetwork(e) || !list) throw e; }
    }
    if (!list) throw new TypeError('You’re offline, and this device has no copy of your files yet.');
    return list;
  }

  async function get(id) {
    await load();
    if (online() && !waiting(id)) {
      try { return shown(await net.get(id)); } catch (e) { if (!noNetwork(e)) throw e; }
    }
    const f = find(id);
    if (!f) throw new TypeError('This file isn’t on this device.');
    return f;
  }

  async function read(id, type) {
    await load();
    if (online() && !waiting(id)) {
      try {
        const value = await net.read(id, type);
        await keepContent(id, type, value, find(id)?.md5Checksum || '');
        return value;
      } catch (e) { if (!noNetwork(e)) throw e; }
    }
    const held = await store.get(`file:${id}`);
    if (!held) throw new TypeError('This file isn’t on this device yet. Connect once to fetch it.');
    return held.value;
  }

  async function write(id, type, value) {
    await load();
    if (online() && !queue.length) {
      try {
        const res = await net.write(id, type, value);
        alias.delete(id);
        if (res?.md5Checksum && find(id)) await keepList(list.map(f => (f.id === id ? { ...f, ...res } : f)));
        await keepContent(id, type, value, res?.md5Checksum || '');
        return res;
      } catch (e) { if (!noNetwork(e)) throw e; }
    }
    const f = find(id);
    const base = f?.md5Checksum?.startsWith('local-') ? '' : alias.get(id)?.real || f?.md5Checksum || '';
    await keepContent(id, type, value, '');
    return add({ kind: 'write', id, type, value, base, name: f?.name || 'Untitled' });
  }

  async function create(meta, type, value) {
    await load();
    if (online() && !queue.length) {
      try {
        const made = await net.create(meta, type, value);
        await keepContent(made.id, type, value, made.md5Checksum || '');
        await keepList([made, ...(list || []).filter(f => f.id !== made.id)]);
        return made;
      } catch (e) { if (!noNetwork(e)) throw e; }
    }
    const id = pool.shift();
    if (!id) throw new TypeError('A new file can’t be made offline yet. Connect once first.');
    await store.set('ids', pool);
    await keepContent(id, type, value, '');
    const op = { kind: 'create', id, type, value, name: meta.name };
    op.hash = `local-${seq + 1}`;
    op.meta = { ...meta, id, md5Checksum: op.hash, modifiedTime: new Date().toISOString(), appProperties: meta.appProperties || {} };
    return add(op);
  }

  async function change(kind, id, body) {
    await load();
    if (online() && !queue.length) {
      try {
        const res = kind === 'patch' ? await net.patch(id, body) : await net.remove(id);
        if (list) await keepList(kind === 'remove' ? list.filter(f => f.id !== id) : list.map(f => (f.id === id ? { ...f, ...res } : f)));
        if (kind === 'remove') await store.del(`file:${id}`);
        return res;
      } catch (e) { if (!noNetwork(e)) throw e; }
    }
    return add({ kind, id, body });
  }

  /** While there is a connection: fetch what this device lacks, and keep ids for files made offline. */
  let filling = null;
  function fill() {
    return (filling ||= (async () => {
      await load();
      if (!online()) return;
      if (pool.length < 10) { pool = [...pool, ...await net.ids(30)]; await store.set('ids', pool); }
      for (const f of [...(list || [])]) {
        if (!online()) break;
        const held = await store.get(`file:${f.id}`);
        if (waiting(f.id) || (held && held.md5 === (f.md5Checksum || '')) || /\.folder$/.test(f.name)) continue;
        const type = /^image\//.test(f.mimeType || '') ? 'blob' : /\.md$/i.test(f.name) ? 'text' : 'json';
        try { await keepContent(f.id, type, await net.read(f.id, type), f.md5Checksum || ''); }
        catch (e) { if (noNetwork(e)) break; } // one odd file doesn't stop the rest
      }
    })().catch(() => {}).finally(() => { filling = null; }));
  }

  /** Signing out takes the copy off this device. What was never sent stays, for the next sign-in. */
  async function forget() {
    await load();
    const unsent = queue.slice();
    await store.clear();
    list = null; stamp = ''; pool = []; alias.clear();
    queue = unsent;
    if (queue.length) await store.set('queue', queue);
  }

  return { listAll, get, read, write, create, patch: (id, body) => change('patch', id, body), remove: id => change('remove', id), flush, fill, forget, pending: () => queue.length };
}
