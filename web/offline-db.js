// Where offline.js keeps its copy: one IndexedDB store of key and value. Without IndexedDB (tests) it is kept in memory.
export function offlineStore(name = 'benchroom.offline') {
  if (typeof indexedDB === 'undefined') {
    const map = new Map();
    return { get: async k => map.get(k), set: async (k, v) => void map.set(k, v), del: async k => void map.delete(k), clear: async () => map.clear() };
  }
  let db = null;
  const open = () => (db ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
  const run = async (mode, job) => {
    const store = (await open()).transaction('kv', mode).objectStore('kv');
    return new Promise((resolve, reject) => { const req = job(store); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
  };
  // a private window or a full disk: offline just isn't there, and everything online works as before
  const safe = p => p.catch(() => undefined);
  return {
    get: k => safe(run('readonly', s => s.get(k))),
    set: (k, v) => safe(run('readwrite', s => s.put(v, k))),
    del: k => safe(run('readwrite', s => s.delete(k))),
    clear: () => safe(run('readwrite', s => s.clear())),
  };
}
