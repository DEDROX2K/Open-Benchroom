// Link previews: the title, description and picture of a page someone pasted a link to.
// This is the one place the app talks to websites in general (see docs/DECISIONS.md). It is limited on purpose:
// public http(s) addresses only, no cookies, no credentials, a short timeout, a small body, and redirects are checked one by one.
import dns from 'node:dns/promises';
import net from 'node:net';

const TIMEOUT_MS = 6000, MAX_HTML = 600 * 1024, MAX_IMAGE = 700 * 1024, MAX_HOPS = 4, CACHE_MAX = 200, CACHE_MS = 60 * 60 * 1000;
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

async function get(url, accept, limit) {
  let u = new URL(url);
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    await assertPublic(u);
    const res = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept, 'user-agent': 'Mozilla/5.0 (compatible; OpenBenchroom link preview)', 'accept-language': 'en' } });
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

async function inlineImage(src) {
  if (!src) return null;
  try {
    const r = await get(src, 'image/*', MAX_IMAGE);
    if (!r.type.startsWith('image/') || r.type.includes('svg') || r.truncated || !r.body.length) return null;
    return `data:${r.type};base64,${r.body.toString('base64')}`;
  } catch { return null; }
}

export async function linkPreview(raw) {
  const u = new URL(String(raw || '').trim()); // throws on nonsense
  const key = u.href, hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const r = await get(key, 'text/html,application/xhtml+xml,image/*;q=0.8', MAX_HTML);
  let value;
  if (r.type.startsWith('image/') && !r.type.includes('svg')) {
    value = { url: r.url, host: new URL(r.url).hostname.replace(/^www\./, ''), title: decodeURIComponent(new URL(r.url).pathname.split('/').pop() || '') || null, description: null, site: null, image: r.truncated ? null : `data:${r.type};base64,${r.body.toString('base64')}`, icon: null };
  } else if (/html|xml/.test(r.type)) {
    const p = parseHtml(r.body.toString('utf8'), r.url);
    value = { url: r.url, host: new URL(r.url).hostname.replace(/^www\./, ''), ...p, image: await inlineImage(p.image), icon: await inlineImage(p.icon) };
  } else value = { url: r.url, host: new URL(r.url).hostname.replace(/^www\./, ''), title: null, description: null, site: null, image: null, icon: null };
  cache.set(key, { at: Date.now(), value });
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return value;
}
