// Quotes: one file in your Drive, "Quotes.quotes", holding the cards you write. It is its own file type on purpose: it is
// not one of drive.js's TYPES, so it never shows in the file lists, the side panel or search. The only way in is the
// button at the bottom right of Home.
export const QUOTES_FILE = 'Quotes.quotes';

const str = v => (typeof v === 'string' ? v : '');

/** A quote with nothing in it is not kept. */
export const isEmpty = q => !q.text.trim() && !q.by.trim();

/** The file as the screen needs it, whatever was in it: { quotes: [{ id, text, by, at }] }, newest first as kept. */
export function normalizeQuotes(raw) {
  const seen = new Set();
  const quotes = (Array.isArray(raw?.quotes) ? raw.quotes : []).filter(q => q && typeof q === 'object').map((q, i) => {
    let id = str(q.id) || `q${i}`;
    while (seen.has(id)) id += '_';
    seen.add(id);
    return { id, text: str(q.text), by: str(q.by), at: str(q.at) };
  }).filter(q => !isEmpty(q));
  return { quotes };
}
