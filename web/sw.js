// Service worker: lets the app install on a phone and open when the connection drops.
// Network first for this site's own files (so a new version always wins when you are online), the last good copy when offline.
// Google (sign-in, Drive) and anything under /api are never touched or stored.
const CACHE = 'benchroom-shell-v3';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Everything the app is made of, found by reading it: each page, script and style names the next. Fetched once, when the
// app asks while online, so that a screen you haven't opened yet still opens with no connection.
const NAMED = /(?:from\s*|import\s*\(?\s*|href=|src=|url\(\s*|@import\s+|new URL\(\s*)['"]?([^'"()\s]+\.(?:js|mjs|css|html|json|svg|png|jpg|webp|woff2))(?:\?[^'"()\s]*)?['"]?/g;
const ASSET = /['"`]((?:\.{0,2}\/)?[\w./-]+\.(?:js|css|svg|png|webp|woff2))['"`]/g;
async function warm() {
  const cache = await caches.open(CACHE), home = self.registration.scope;
  const seen = new Set(), todo = [home + 'index.html', home + 'manifest.webmanifest'];
  while (todo.length && seen.size < 3000) {
    const url = todo.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    try {
      let res = await cache.match(url, { ignoreSearch: true });
      if (!res) { res = await fetch(url); if (!res.ok || res.type !== 'basic') continue; await cache.put(url, res.clone()); }
      if (!/\.(js|mjs|css|html)$/.test(new URL(url).pathname) || url.includes('/vendor/') && !url.endsWith('.css') && !url.endsWith('.js')) continue;
      const text = await res.text();
      for (const re of [NAMED, ASSET]) for (const [, ref] of text.matchAll(re)) {
        const next = new URL(ref, ref.startsWith('.') || url.endsWith('.css') ? url : home);
        if (next.origin === self.location.origin && !next.pathname.startsWith('/api/')) todo.push(next.href.split('#')[0].split('?')[0]);
      }
    } catch { /* not there, or offline: tried again next time */ }
  }
}
self.addEventListener('message', e => { if (e.data === 'warm') e.waitUntil(warm()); });

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname === '/sw.js') return;
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') { const c = await caches.open(CACHE); c.put(req, res.clone()); }
      return res;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') { const shell = await caches.match('index.html') || await caches.match('./'); if (shell) return shell; }
      throw err;
    }
  })());
});
