// Link previews: the title, description and picture of a page someone pasted a link to.
// This is the one place the app talks to websites in general (see docs/DECISIONS.md). It is limited on purpose:
// public http(s) addresses only, no cookies, no credentials, a short timeout, a small body, and redirects are checked one by one.
import dns from 'node:dns/promises';
import net from 'node:net';

// many sites answer a stranger's reader with nothing, so it says it is a browser (as AirPaste does)
const AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const TIMEOUT_MS = 8000, MAX_HTML = 2 * 1024 * 1024, MAX_IMAGE = 4 * 1024 * 1024, MAX_HOPS = 4, CACHE_MAX = 200, CACHE_MS = 60 * 60 * 1000;
const cache = new Map(); // url -> { at, value }

const privateV4 = ip => { const [a, b] = ip.split('.').map(Number); return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224; };
export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) return privateV4(ip);
  const v = ip.toLowerCase();
  if (v === '::1' || v === '::' || v.startsWith('fe80') || v.startsWith('fc') || v.startsWith('fd')) return true;
  const m = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  return m ? privateV4(m[1]) : false;
}

async function assertPublic(u) {
  if (!/^https?:$/.test(u.protocol)) throw Object.assign(new Error('only http and https links'), { status: 400 });
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) throw Object.assign(new Error('not a public address'), { status: 400 });
  const ips = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map(a => a.address);
  if (!ips.length || ips.some(isPrivateIp)) throw Object.assign(new Error('not a public address'), { status: 400 });
}

async function get(url, accept, limit, agent = AGENT) {
  let u = new URL(url);
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    await assertPublic(u);
    const res = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept, 'user-agent': agent, 'accept-language': 'en' } });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { u = new URL(res.headers.get('location'), u); continue; }
    if (!res.ok) throw Object.assign(new Error(`the page answered ${res.status}`), { status: 502 });
    const chunks = []; let size = 0;
    for await (const c of res.body) { size += c.length; chunks.push(c); if (size > limit) break; }
    return { url: u.href, type: (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(), body: Buffer.concat(chunks).subarray(0, limit), truncated: size > limit };
  }
  throw Object.assign(new Error('too many redirects'), { status: 502 });
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENT[e.toLowerCase()] ?? m)).replace(/\s+/g, ' ').trim();

export function parseHtml(html, base) {
  const meta = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const attr = n => (tag.match(new RegExp(`\\b${n}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')) || []).slice(2).find(x => x !== undefined);
    const key = (attr('property') || attr('name') || '').toLowerCase(), val = attr('content');
    if (key && val != null && !(key in meta)) meta[key] = decode(val);
  }
  const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  const icon = (html.match(/<link\b[^>]*\brel\s*=\s*["'][^"']*\bicon\b[^"']*["'][^>]*>/i) || [''])[0].match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
  const abs = v => { try { return v ? new URL(decode(v), base).href : null; } catch { return null; } };
  return {
    title: meta['og:title'] || meta['twitter:title'] || title || null,
    description: meta['og:description'] || meta['twitter:description'] || meta.description || null,
    site: meta['og:site_name'] || null,
    image: abs(meta['og:image'] || meta['og:image:url'] || meta['twitter:image'] || meta['twitter:image:src']),
    icon: abs(icon) || abs('/favicon.ico'),
  };
}

/** Every place a page's icon might be, best first: the ones it names, then the usual address. */
export function iconLinks(html, base) {
  const found = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    const attr = n => { const m = tag.match(new RegExp(`\\s${n}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')); return m ? m[2] ?? m[3] ?? m[4] : null; };
    const rel = (attr('rel') || '').toLowerCase().split(/\s+/), href = attr('href');
    if (!href || !rel.some(r => r === 'icon' || r.startsWith('apple-touch-icon'))) continue;
    try { found[rel.includes('icon') ? 'unshift' : 'push'](new URL(decode(href), base).href); } catch { /* not an address */ }
  }
  try { found.push(new URL('/favicon.ico', base).href); } catch { /* not an address */ }
  return [...new Set(found)];
}

// what an icon's first bytes say it is, for the sites that serve one with the wrong type
const sniff = b => b.readUInt32BE(0) === 0x00000100 ? 'image/x-icon' : b.readUInt32BE(0) === 0x89504e47 ? 'image/png' : b.subarray(0, 3).toString() === 'GIF' ? 'image/gif' : b.readUInt16BE(0) === 0xffd8 ? 'image/jpeg' : /^\s*(<\?xml[\s\S]*?)?(<!--[\s\S]*?-->\s*)*<svg/i.test(b.subarray(0, 600).toString()) ? 'image/svg+xml' : null;

/** The first of these that really is a picture, as a data: address. An SVG is fine here: drawn as a picture it runs nothing. */
async function inlineIcon(links) {
  for (const src of links.slice(0, 4)) {
    if (/^data:image\//i.test(src)) { if (src.length <= MAX_IMAGE) return src; continue; }
    try {
      const r = await get(src, 'image/*', MAX_IMAGE);
      if (r.truncated || r.body.length < 4) continue;
      const type = r.type.startsWith('image/') ? r.type : sniff(r.body);
      if (type) return `data:${type};base64,${r.body.toString('base64')}`;
    } catch { /* try the next one */ }
  }
  return null;
}

async function inlineImage(src) {
  if (!src) return null;
  try {
    // some (Wikimedia) turn a browser's name away from a script and want the reader to say what it is
    const r = await get(src, 'image/*', MAX_IMAGE).catch(() => get(src, 'image/*', MAX_IMAGE, 'OpenBenchroom link preview'));
    if (!r.type.startsWith('image/') || r.type.includes('svg') || r.truncated || !r.body.length) return null;
    return `data:${r.type};base64,${r.body.toString('base64')}`;
  } catch { return null; }
}

// ---------- sites whose pages don't say it well: they are asked their own way (after AirPaste's resolvers) ----------
export function youtubeId(u) {
  const host = u.hostname.replace(/^(www|m|music)\./, ''), parts = u.pathname.split('/').filter(Boolean);
  const id = host === 'youtu.be' ? parts[0] : host === 'youtube.com' || host === 'youtube-nocookie.com' ? u.searchParams.get('v') || (['shorts', 'embed', 'live'].includes(parts[0]) ? parts[1] : '') : '';
  return /^[\w-]{11}$/.test(id || '') ? id : '';
}
export const tweetId = u => (/^(www\.|mobile\.)?(x|twitter)\.com$/.test(u.hostname) ? (u.pathname.match(/\/status\/(\d{1,25})/) || [])[1] || '' : '');

const json = async url => JSON.parse((await get(url, 'application/json', MAX_HTML)).body.toString('utf8'));

/** { title, site, description?, kind, images: best first } or null for any other site. */
async function known(u) {
  const oembed = async endpoint => json(`${endpoint}${encodeURIComponent(u.href)}`).catch(() => null);
  const video = youtubeId(u);
  if (video) {
    const o = await oembed('https://www.youtube.com/oembed?format=json&url=');
    return { title: o?.title || null, site: o?.author_name || 'YouTube', kind: 'video', images: ['maxresdefault', 'sddefault', 'hqdefault'].map(n => `https://i.ytimg.com/vi/${video}/${n}.jpg`) };
  }
  if (/(^|\.)spotify\.(com|link)$/.test(u.hostname)) {
    const o = await oembed('https://open.spotify.com/oembed?url=');
    return o?.thumbnail_url ? { title: o.title, site: 'Spotify', kind: 'music', images: [o.thumbnail_url] } : null;
  }
  if (/(^|\.)vimeo\.com$/.test(u.hostname)) {
    const o = await oembed('https://vimeo.com/api/oembed.json?url=');
    return o?.thumbnail_url ? { title: o.title, site: o.author_name || 'Vimeo', kind: 'video', images: [o.thumbnail_url] } : null;
  }
  const tweet = tweetId(u);
  if (tweet) { // X's own embed service
    const token = ((Number(tweet) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');
    const t = await json(`https://cdn.syndication.twimg.com/tweet-result?id=${tweet}&lang=en&token=${token}`).catch(() => null);
    if (!t?.text) { // refused: X's public embed still gives the words
      const o = await oembed('https://publish.twitter.com/oembed?omit_script=1&url=');
      const words = o?.html?.match(/<p[^>]*>([\s\S]*?)<\/p>/i)?.[1];
      return words ? { title: decode(words.replace(/<[^>]+>/g, '')).replace(/\s*pic\.twitter\.com\/\w+/g, ''), site: `${o.author_name} on X`, kind: '', images: [] } : null;
    }
    const media = t.mediaDetails?.[0];
    return { title: t.text.replace(/\s*https:\/\/t\.co\/\w+/g, ''), site: t.user?.screen_name ? `@${t.user.screen_name} on X` : 'X', kind: media && media.type !== 'photo' ? 'video' : '', images: media?.media_url_https ? [media.media_url_https] : [] };
  }
  return null;
}

/** Pictures a shop page keeps outside its meta tags (Amazon has no og:image). */
export function shopImages(html) {
  const tag = (html.match(/<img\b[^>]*\bid=["']landingImage["'][^>]*>/i) || [''])[0];
  const old = tag.match(/data-old-hires=["'](https:[^"']+)["']/i)?.[1];
  const many = decode(tag.match(/data-a-dynamic-image="([^"]+)"/i)?.[1] || '').match(/https:[^"]+?\.(jpg|png)/g) || [];
  return [old, ...many.reverse()].filter(Boolean);
}

async function firstImage(list) {
  for (const src of [...new Set(list.filter(Boolean))].slice(0, 4)) { const got = await inlineImage(src); if (got) return got; }
  return null;
}

export async function linkPreview(raw) {
  const u = new URL(String(raw || '').trim()); // throws on nonsense
  const key = u.href, hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  let r, value;
  await assertPublic(u);
  const own = await known(u);
  if (own) {
    const host = u.hostname.replace(/^www\./, '');
    value = { url: key, host, title: own.title, description: own.description || null, site: own.site, kind: own.kind, image: await firstImage(own.images), icon: await inlineIcon(iconLinks('', key)) };
    cache.set(key, { at: Date.now(), value });
    return value;
  }
  try { r = await get(key, 'text/html,application/xhtml+xml,image/*;q=0.8', MAX_HTML); }
  catch (e) {
    // some sites turn the reader away from a page but still hand out their icon
    const icon = e.status === 502 ? await inlineIcon(iconLinks('', key)) : null;
    if (!icon) throw e;
    value = { url: key, host: u.hostname.replace(/^www\./, ''), title: null, description: null, site: null, image: null, icon };
    cache.set(key, { at: Date.now(), value });
    return value;
  }
  if (r.type.startsWith('image/') && !r.type.includes('svg')) {
    value = { url: r.url, host: new URL(r.url).hostname.replace(/^www\./, ''), title: decodeURIComponent(new URL(r.url).pathname.split('/').pop() || '') || null, description: null, site: null, image: r.truncated ? null : `data:${r.type};base64,${r.body.toString('base64')}`, icon: null };
  } else if (/html|xml/.test(r.type)) {
    const html = r.body.toString('utf8'), p = parseHtml(html, r.url);
    value = { url: r.url, host: new URL(r.url).hostname.replace(/^www\./, ''), ...p, image: await firstImage([p.image, ...shopImages(html)]), icon: await inlineIcon(iconLinks(html, r.url)) };
  } else value = { url: r.url, host: new URL(r.url).hostname.replace(/^www\./, ''), title: null, description: null, site: null, image: null, icon: null };
  cache.set(key, { at: Date.now(), value });
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return value;
}
