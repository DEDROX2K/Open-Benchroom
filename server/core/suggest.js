// "What comes next": three short continuations of what is being written, for the Pages screen. One quick completion
// straight to the model: no canvas, no run record, nothing logged.

const SYSTEM = `You are the autocomplete in a text editor. Continue the writer's text from the exact point where it stops, as if you were the writer. Never answer, comment on or react to the text.
Give three different continuations of 1 to 7 words, one per line, nothing else. If the text stops in the middle of a word, start by finishing that word.`;

// Small models follow examples far better than rules: without these they reply to the writer instead of carrying on.
const EXAMPLES = [
  ['So I was thinking about', 'getting a haircut this weekend\nmoving the launch to March\nhow we onboard new people'],
  ['We should send the invoice before', 'the end of the month\nthey close their books\nanyone forgets about it'],
  ['I keep losing my best ideas while I write', 'and never find them again\nso I want them pinned\nlate at night, without noticing'],
];

export const suggestMessages = (before, title = '') => [
  { role: 'system', content: title ? `${SYSTEM}\nThe document is titled "${String(title).slice(0, 120)}".` : SYSTEM },
  ...EXAMPLES.flatMap(([text, lines]) => [{ role: 'user', content: text }, { role: 'assistant', content: lines }]),
  { role: 'user', content: String(before).slice(-1500).trimEnd() },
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
  const body = gateway.buildBody({ messages: suggestMessages(before, title), temperature: 0.7, maxTokens: 60, thinking: false });
  const res = await gateway.post(body, { signal: AbortSignal.timeout(timeoutMs) });
  return { suggestions: parseSuggestions(res.json?.choices?.[0]?.message?.content, before) };
}
