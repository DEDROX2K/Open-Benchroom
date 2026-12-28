// How a link in the writing is told apart: an invisible character at the end of its words (links.js).
export const INLINE = '\u2063', CARD = '\u2064';

export const isLink = s => /^https?:\/\/[^\s<>"'`]+$/i.test(s || '');
export const bare = s => String(s || '').replace(/[\u2063\u2064]/g, '').trim();

/** What a link says before its page has been read, or when it can't be: the site, or "owner/repo" on GitHub. */
export function shortLabel(url) {
  try {
    const u = new URL(url), host = u.hostname.replace(/^www\./, ''), parts = u.pathname.split('/').filter(Boolean);
    if (host === 'github.com' && parts.length > 1) return parts.slice(0, 2).join('/') + (parts.length > 3 && /^(issues|pull)$/.test(parts[2]) ? ` #${parts[3]}` : '');
    if (!parts.length) return host;
    let last = parts[parts.length - 1];
    try { last = decodeURIComponent(last); } catch { /* left as it is */ }
    const text = `${host} / ${last}`;
    return text.length > 60 ? `${text.slice(0, 59)}…` : text;
  } catch { return url; }
}

/** The addresses in this Markdown that are to be shown as cards. */
export const cardsIn = md => [...new Set([...String(md || '').matchAll(/\u2064\]\(<?(https?:\/\/(?:[^()\s<>]|\([^()\s]*\))+)>?/g)].map(m => m[1].replace(/\\(.)/g, '$1')))].slice(0, 6);
