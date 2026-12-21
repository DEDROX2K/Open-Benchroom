// Live link previews under a text: every web link in the writing becomes a small card with the page's picture, title and
// description. The page is read by the Open Benchroom app on this computer (GET /api/preview), never by the browser tab itself.
import { api } from './ui.js';

const URL_RE = /https?:\/\/[^\s<>()\[\]"'`]+[^\s<>()\[\]"'`.,;:!?*_]/g;
const CSS = `
.lp-list { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; margin: 14px 0 0; }
/* a Discord-style embed: a coloured edge, the site, the title as a link, a short description, then the picture at its own proportions */
.lp { display: block; width: 100%; max-width: 440px; box-sizing: border-box; padding: 10px 16px 14px 14px; background: #F4F4F6; border-left: 4px solid var(--blue, #000DC0); border-radius: 4px; color: #16171F; text-decoration: none; font: 14px/1.4 var(--doc-sans, "Inter", system-ui, sans-serif); transition: background-color .18s; }
.lp:hover { background: #ECECEF; }
.lp-site { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; color: #6C6D78; font: 12px var(--mono, monospace); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lp-site img { width: 14px; height: 14px; border-radius: 3px; flex: none; }
.lp-title { color: var(--blue, #000DC0); font-weight: 600; font-size: 16px; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.lp:hover .lp-title { text-decoration: underline; }
.lp-desc { margin-top: 4px; color: #3D3E48; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.lp-pic { display: block; margin-top: 10px; max-width: 100%; max-height: 320px; width: auto; height: auto; border-radius: 4px; }
.lp.is-pic { padding: 0; background: none; border: 0; }
.lp.is-pic .lp-pic { margin: 0; }
.lp.loading .lp-title, .lp.loading .lp-desc { background: #E3E3E7; color: transparent; border-radius: 2px; width: 60%; height: 14px; }
.lp.loading .lp-desc { width: 85%; }
.lp.plain { padding: 8px 14px; width: auto; }
.lp.plain .lp-site { margin: 0; color: var(--blue, #000DC0); }
.lp.plain:hover .lp-site { text-decoration: underline; }
`;

export const linksIn = text => [...new Set((String(text || '').match(URL_RE) || []).map(u => u.replace(/[)\].,]+$/, '')))].slice(0, 6);

const memo = new Map(); // url -> Promise<preview|null>, so a link is read once per session
const load = url => { if (!memo.has(url)) memo.set(url, api('/api/preview?url=' + encodeURIComponent(url)).catch(() => null)); return memo.get(url); };

function card(url) {
  const a = document.createElement('a');
  a.className = 'lp loading'; a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
  const host = (() => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } })();
  const el = (cls, text) => { const d = document.createElement('div'); d.className = cls; if (text != null) d.textContent = text; return d; };
  a.append(el('lp-site', host), el('lp-title', '\u00a0'), el('lp-desc', '\u00a0'));
  load(url).then(p => {
    a.classList.remove('loading'); a.replaceChildren();
    const img = p?.image ? Object.assign(document.createElement('img'), { className: 'lp-pic', src: p.image, alt: '', loading: 'lazy' }) : null;
    if (p && img && !p.title && !p.description) { a.classList.add('is-pic'); a.append(img); return; }          // a link straight to a picture: just the picture
    if (!p || (!p.title && !p.description && !img)) { a.classList.add('plain'); a.append(el('lp-site', host)); return; }   // nothing to show: just where it goes, the link is already in the text
    const site = el('lp-site');
    if (p.icon) site.append(Object.assign(document.createElement('img'), { src: p.icon, alt: '' }));
    site.append(document.createTextNode(p.site || p.host || host));
    a.append(site, el('lp-title', p.title || host));
    if (p.description) a.append(el('lp-desc', p.description));
    if (img) a.append(img);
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
