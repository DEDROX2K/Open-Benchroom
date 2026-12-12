// The AI relay: the Open Benchroom app on this computer (it talks to LM Studio). The hosted web app can't reach LM Studio
// itself, but a page may call the app on the same machine at localhost, which allows this site through CORS (see
// server/index.js RELAY_ROUTES). Nothing here runs when the page itself is served by that app.
import { NODE_SERVER } from './config.js';

export const relay = { base: '' };
const KEY = 'benchroom.relay';
export const relayAddress = () => (localStorage.getItem(KEY) || NODE_SERVER).replace(/\/+$/, '');
export const setRelayAddress = v => { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); };

/** Look for the app. Resolves with its /api/status (and sets relay.base), or null. */
export async function probeRelay(timeout = 1500) {
  const base = relayAddress();
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
    const r = await fetch(`${base}/api/status`, { signal: ctl.signal, cache: 'no-store' }).finally(() => clearTimeout(t));
    const j = r.ok ? await r.json() : null;
    if (j && typeof j.version === 'string' && j.model) { relay.base = base; return j; }
  } catch { /* not running, blocked, or not allowed */ }
  relay.base = '';
  return null;
}
