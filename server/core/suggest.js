// "What comes next": three short continuations of what is being written, for the Pages screen. One quick completion
// straight to the model: no canvas, no run record, nothing logged.

const SYSTEM = `You predict what a writer will type next. You get the text up to their cursor. Offer three different ways it could go on from exactly there, each 1 to 7 words, in their language and voice.
Reply with three lines and nothing else: one continuation per line, no numbers, no quotes, do not repeat their text. If the text stops in the middle of a word, start by finishing that word.`;

export const suggestMessages = (before, title = '') => [
  { role: 'system', content: SYSTEM },
  { role: 'user', content: `${title ? `Title: ${String(title).slice(0, 120)}\n\n` : ''}Text up to the cursor:\n"""\n${String(before).slice(-1500)}\n"""` },
];

/** The model's lines, tidied into at most three pieces that can be typed straight after `before`. */
export function parseSuggestions(reply, before = '') {
  const text = String(before), tail = /[\p{L}\p{N}'’]*$/u.exec(text)[0]; // the word the cursor touches, if any
  const words = text.trimEnd().toLowerCase().split(/\s+/).slice(-8);
  const out = [];
  for (let line of String(reply ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').split('\n')) {
    line = line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/^["“”'…]+|["“”]+$/g, '').replace(/^\.{3}/, '').trim();
    if (!line || /^(here|sure|option|continuation)\b.*:/i.test(line)) continue;
    for (let n = words.length; n >= 2; n--) { // it repeated what was already there
      const said = words.slice(-n).join(' ');
      if (line.toLowerCase().startsWith(`${said} `)) { line = line.slice(said.length).trim(); break; }
    }
    let joined;
    if (tail && line.toLowerCase().startsWith(tail.toLowerCase()) && line.length > tail.length) joined = line.slice(tail.length); // finishes the word
    else joined = !text || /\s$/.test(text) || /^[,.;:!?)\]'’]/.test(line) ? line : ` ${line}`;
    joined = (joined.match(/\s*\S+/g) || []).slice(0, 7).join('');
    if (joined.trim() && joined.length <= 80 && !out.includes(joined)) out.push(joined);
    if (out.length === 3) break;
  }
  return out;
}

export async function suggest(gateway, { before, title }, { timeoutMs = 8000 } = {}) {
  if (typeof before !== 'string' || !before.trim()) return { suggestions: [] };
  const body = gateway.buildBody({ messages: suggestMessages(before, title), temperature: 0.8, maxTokens: 80, thinking: false });
  const res = await gateway.post(body, { signal: AbortSignal.timeout(timeoutMs) });
  return { suggestions: parseSuggestions(res.json?.choices?.[0]?.message?.content, before) };
}
