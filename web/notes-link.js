// A quick note that is only a link is a link tile: the page's picture, name and site (user, 2026-12-30, after
// AirPaste). The page is read by the Benchroom app on this computer (linkpreview.js); the picture is made small and
// kept in the note, so it shows on every computer without asking the site again.
import { preview } from './linkpreview.js';
import { siteOf } from './notes-model.js';

const WIDEST = 480, TALLEST = 600;

const picture = src => new Promise(done => { const img = new Image(); img.onload = () => done(img); img.onerror = () => done(null); img.src = src; });

async function shrink(src) {
  const img = src && await picture(src);
  if (!img?.naturalWidth) return null;
  const scale = Math.min(1, WIDEST / img.naturalWidth, TALLEST / img.naturalHeight);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}

/** What the page at `url` says about itself, ready to keep in the note; null if it couldn't be read from here. */
export async function readLink(url) {
  const p = await preview(url);
  if (!p) return null;
  const image = await shrink(p.image);
  return { url, got: true, title: (p.title || '').slice(0, 200), site: p.site || p.host || siteOf(url), kind: p.kind || '', image: image || '', icon: image ? '' : p.icon?.length < 20000 ? p.icon : '' };
}
