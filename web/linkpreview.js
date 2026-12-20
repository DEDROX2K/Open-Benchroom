// Live link previews under a text: every web link in the writing becomes a small card with the page's picture, title and
// description. The page is read by the Open Benchroom app on this computer (GET /api/preview), never by the browser tab itself.
import { api } from './ui.js';

const URL_RE = /https?:\/\/[^\s<>()\[\]"'`]+[^\s<>()\[\]"'`.,;:!?*_]/g;
const CSS = `
.lp-list { display: flex; flex-direction: column; gap: 8px; margin: 12px 0 0; }
.lp { display: flex; align-items: stretch; min-height: 72px; max-height: 112px; background: #fff; border: 1px solid #E2E2E6; border-radius: 2px; overflow: hidden; color: #17171C; text-decoration: none; font: 13px/1.4 var(--sans, system-ui, sans-serif); }
.lp:hover { border-color: #B9B9C0; }
.lp-img { flex: 0 0 112px; background: #EDEDEF center / cover no-repeat; }
.lp-body { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 2px; padding: 8px 12px; }
.lp-title { font-weight: 600; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.lp-desc { color: #6F6F78; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.lp-host { display: flex; align-items: center; gap: 6px; color: #8A8A93; font: 12px var(--mono, monospace); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lp-host img { width: 14px; height: 14px; border-radius: 2px; flex: none; }
.lp.loading .lp-title, .lp.loading .lp-desc { background: #EDEDEF; color: transparent; border-radius: 2px; width: 60%; height: 14px; }
.lp.loading .lp-desc { width: 85%; }
.lp.plain { min-height: 0; }
.lp.plain .lp-body { padding: 8px 12px; }
`;

export const linksIn = text => [...new Set((String(text || '').match(URL_RE) || []).map(u => u.replace(/[)\].,]+$/, '')))].slice(0, 6);

const memo = new Map(); // url -> Promise<preview|null>, so a link is read once per session
const load = url => { if (!memo.has(url)) memo.set(url, api('/api/preview?url=' + encodeURIComponent(url)).catch(() => null)); return memo.get(url); };

function card(url) {
  const a = document.createElement('a');
  a.className = 'lp loading'; a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
  a.innerHTML = '<div class="lp-body"><div class="lp-title">&nbsp;</div><div class="lp-desc">&nbsp;</div><div class="lp-host"></div></div>';
  const host = (() => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } })();
  a.querySelector('.lp-host').textContent = host;
  load(url).then(p => {
    a.classList.remove('loading');
    if (!p || (!p.title && !p.description && !p.image)) { a.classList.add('plain'); a.innerHTML = ''; const b = document.createElement('div'); b.className = 'lp-body'; const t = document.createElement('div'); t.className = 'lp-host'; t.textContent = url; b.append(t); a.append(b); return; }
    a.innerHTML = '';
    if (p.image) { const i = document.createElement('div'); i.className = 'lp-img'; i.style.backgroundImage = `url("${p.image}")`; a.append(i); }
    const body = document.createElement('div'); body.className = 'lp-body';
    const t = document.createElement('div'); t.className = 'lp-title'; t.textContent = p.title || host;
    body.append(t);
    if (p.description) { const d = document.createElement('div'); d.className = 'lp-desc'; d.textContent = p.description; body.append(d); }
    const hl = document.createElement('div'); hl.className = 'lp-host';
    if (p.icon) { const ic = document.createElement('img'); ic.src = p.icon; ic.alt = ''; hl.append(ic); }
    hl.append(document.createTextNode(p.site || p.host || host));
    body.append(hl); a.append(body);
  });
  return a;
}

/** Keep a list of preview cards after `el`, in step with the markdown. Returns { update(md), destroy() }. */
export function mountPreviews(el, md = '') {
  const list = document.createElement('div'); list.className = 'lp-list';
  const style = document.createElement('style'); style.textContent = CSS;
  el.after(list); list.append(style);
  const cards = new Map(); let timer = 0;
  const sync = text => {
    const urls = linksIn(text);
    for (const [u, c] of cards) if (!urls.includes(u)) { c.remove(); cards.delete(u); }
    for (const u of urls) if (!cards.has(u)) { const c = card(u); cards.set(u, c); list.append(c); }
    for (const u of urls) list.append(cards.get(u)); // keep the order of the text
  };
  sync(md);
  return {
    update(text) { clearTimeout(timer); timer = setTimeout(() => sync(text), 600); }, // wait until the pasted link is finished
    destroy() { clearTimeout(timer); list.remove(); },
  };
}
