// The service worker keeps every file of the app for offline use, by reading which file names which (web/sw.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';

const WEB = path.join(import.meta.dirname, '..', 'web');
const HOME = 'https://app.test/';

test('warming fetches every script and stylesheet the app has', async () => {
  const kept = new Map(), on = {};
  const fetch = async url => {
    const file = path.join(WEB, decodeURIComponent(new URL(url).pathname));
    const body = await fs.readFile(file).catch(() => null);
    const res = { ok: !!body, type: 'basic', text: async () => String(body), clone: () => res };
    return res;
  };
  const cache = { match: async url => kept.get(url), put: async (url, res) => void kept.set(url, res), addAll: async () => {} };
  const self = { addEventListener: (type, fn) => { on[type] = fn; }, registration: { scope: HOME }, location: new URL(HOME), skipWaiting() {}, clients: { claim() {} } };
  vm.runInNewContext(await fs.readFile(path.join(WEB, 'sw.js'), 'utf8'), { self, caches: { open: async () => cache }, fetch, URL, Set });
  let done;
  on.message({ data: 'warm', waitUntil: p => { done = p; } });
  await done;

  const all = (await fs.readdir(WEB, { recursive: true })).map(f => f.replaceAll('\\', '/'))
    .filter(f => /\.(js|css)$/.test(f) && !/^(vendor\/|sw\.js|config\.example\.js|motion-bench|sound-bench|trial|home-day|guide-model|link-line\.js|pie-loader|cursors\.css)/.test(f));
  const missing = all.filter(f => !kept.has(HOME + f));
  assert.deepEqual(missing, []);
});
