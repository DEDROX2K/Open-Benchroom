// Pure numbers behind the chat panel's Context section (no DOM, so tests can load it).
export const tokens = text => Math.ceil(String(text || '').length / 4); // ~4 characters a token, as the server estimates

/** parts: [{ tokens }]; limit: tokens or null; reserve: tokens kept free for the reply. */
export function breakdown(parts, limit, reserve = 0) {
  const used = parts.reduce((a, p) => a + p.tokens, 0);
  const free = limit ? Math.max(0, limit - used - reserve) : null;
  return { used, free, reserve: limit ? Math.min(reserve, Math.max(0, limit - used)) : reserve, limit, over: !!limit && used + reserve > limit };
}
