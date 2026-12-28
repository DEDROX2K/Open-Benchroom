// Puts the real app on the website: copies web/ to site/app/ with the demo's pretend sign-in and sample files, so
// what the site shows is the app itself and can be tried. site/app/ is built (here and by the Pages workflow), never
// edited or committed. Run: node scripts/site-app.js
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'site', 'app');

// Runs first: everything the app keeps lives in this frame's memory, so nothing is written to the visitor's browser
// and every visit starts from the same sample files. No service worker.
const ALONE = `<script>
(() => {
  const memory = () => {
    const kept = new Map();
    return { getItem: k => kept.has(k) ? kept.get(k) : null, setItem: (k, v) => { kept.set(k, String(v)); }, removeItem: k => { kept.delete(k); },
      clear: () => kept.clear(), key: i => [...kept.keys()][i] ?? null, get length() { return kept.size; } };
  };
  // half of a split screen is a frame of its own: it shares the window's memory, so both halves see the same files
  const half = window !== parent && new URLSearchParams(location.search).has('pane');
  for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { configurable: true, value: half ? parent[name] : memory() });
  // memory tells nobody it changed, so the window passes the theme on to its halves itself
  if (!half) new MutationObserver(() => {
    for (const f of document.querySelectorAll('iframe.split-frame')) f.contentWindow?.dispatchEvent(new f.contentWindow.StorageEvent('storage', { key: 'benchroom.theme' }));
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  localStorage.setItem('benchroom.seen', '1');
  if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {});
  // a visitor's own computer is never knocked on from the website (the app looks for its local AI there)
  const real = window.fetch.bind(window);
  window.fetch = (input, init) => /^(127\\.0\\.0\\.1|localhost)$/.test(new URL(input?.url || input, location.href).hostname) && new URL(input?.url || input, location.href).host !== location.host
    ? Promise.reject(new TypeError('offline')) : real(input, init);
})();
</script>`;

await fs.rm(OUT, { recursive: true, force: true });
await fs.cp(path.join(ROOT, 'web'), OUT, { recursive: true, filter: f => !f.endsWith('.zip') });
const boot = await fs.readFile(path.join(ROOT, 'scripts', 'demo-boot.js'), 'utf8');
// only the files it loads: the paths it compares requests against stay as they are
await fs.writeFile(path.join(OUT, 'demo-boot.js'), boot.replace(/'\/([\w./-]+\.js)'/g, "'./$1'"));
await fs.copyFile(path.join(ROOT, 'scripts', 'site-show.js'), path.join(OUT, 'site-show.js'));
const html = await fs.readFile(path.join(OUT, 'index.html'), 'utf8');
await fs.writeFile(path.join(OUT, 'index.html'), html.replace('<head>', `<head>\n  <meta name="robots" content="noindex">\n  ${ALONE}\n  <script src="demo-boot.js"></script>\n  <script src="site-show.js"></script>`));
console.log('site/app/ built from web/');
