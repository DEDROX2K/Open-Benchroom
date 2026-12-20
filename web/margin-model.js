// The model beside the writing: what is stored with a page, how replies are read, and the prompt that makes them.
// Notes live in the page's own Markdown file as one HTML comment at the very end (invisible in any Markdown viewer);
// the editor never sees it. Pure functions, no DOM.

const TAG = 'benchmate';
const BLOCK = new RegExp(`\\n*<!--${TAG}:(\\{[\\s\\S]*?\\})-->\\s*$`);

export const emptyData = () => ({ intent: '', notes: [] });
const s = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Make whatever was stored safe to use. */
export function cleanData(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const notes = (Array.isArray(r.notes) ? r.notes : []).filter(n => n && typeof n === 'object' && s(n.text, 1) ).slice(0, 80).map(n => ({
    id: s(n.id, 40) || Math.random().toString(36).slice(2, 10),
    at: { i: Math.max(0, Math.min(5000, Number(n.at?.i) | 0)), t: s(n.at?.t, 80) },
    text: s(n.text, 2000),
    diagram: !!n.diagram,
    replies: (Array.isArray(n.replies) ? n.replies : []).filter(x => x && (x.who === 'me' || x.who === 'ai') && s(x.text, 1)).slice(0, 30).map(x => ({ who: x.who, text: s(x.text, 2000) })),
  }));
  return { intent: s(r.intent, 300), notes };
}

/** "Page text<!--benchmate:{...}-->" -> { body, data }. A page with no notes comes back with empty data. */
export function splitSidecar(text) {
  const t = String(text ?? ''), m = BLOCK.exec(t);
  if (!m) return { body: t, data: emptyData() };
  let data = emptyData();
  try { data = cleanData(JSON.parse(m[1])); } catch { /* damaged: start with no notes, keep the writing */ }
  return { body: t.slice(0, m.index).replace(/\s+$/, '') + (m.index ? '\n' : ''), data };
}

/** The reverse. With nothing to keep, the text is returned untouched. */
export function joinSidecar(body, data) {
  const d = cleanData(data), b = String(body ?? '');
  if (!d.notes.length && !d.intent) return b;
  const json = JSON.stringify(d).replace(/--/g, '-\\u002d').replace(/</g, '\\u003c');
  return `${b.replace(/\s+$/, '')}\n\n<!--${TAG}:${json}-->\n`;
}

// ---------- reading a reply ----------
/** { pass } when the model had nothing to add; otherwise { note, diagram } where diagram is the raw spec (or null). */
export function parseReply(reply) {
  let t = String(reply ?? '').trim();
  let diagram = null;
  t = t.replace(/```(?:diagram|json)?\s*\n([\s\S]*?)```/gi, (all, inner) => {
    if (diagram) return all;
    try { const o = JSON.parse(inner.trim()); if (o && Array.isArray(o.nodes)) { diagram = o; return ''; } } catch { /* not a diagram */ }
    return all;
  }).trim();
  t = t.replace(/^(?:note|reply|benchmate)\s*:\s*/i, '').trim();
  if (!diagram && /^pass\W*$/i.test(t)) return { pass: true, note: '', diagram: null };
  if (/^pass\b/i.test(t) && t.length < 12) return { pass: true, note: '', diagram: null };
  return { pass: false, note: t, diagram };
}

// ---------- the prompt ----------
export const RULES = `You are Riddled, a thinking partner who writes in the margin of the page the person is writing. Your job is to make the writer a better thinker, not to think for them. The thinking stays theirs.
- Do not hand over the answer, rewrite their text, or finish their idea. Instead: ask the one question that exposes a hidden assumption, point at what they missed ("what happens when the user forgets the password?"), or say plainly where something does not add up and let them work out why. If they have it right, say so in a few words, or say nothing.
- One or two short sentences, plain words, the language of the page, speaking to the writer ("you"). Usually a question. No greetings, no headings, no lists, no praise for its own sake.
- Only if they ask you directly to explain something may you explain, briefly, and then end with a question that checks they could now do it themselves.
- A small diagram is allowed when seeing the structure of THEIR OWN idea would help them spot a gap. Draw what they wrote, not the finished answer, and put a node labelled "?" where a step seems missing. Put it after your note in a fenced block labelled diagram that holds JSON only:
\`\`\`diagram
{"title":"One short sentence","nodes":[{"id":"a","label":"Two words","tag":"optional caption above","sub":"optional note below"},{"id":"b","label":"?"}],"edges":[{"from":"a","to":"b","label":"optional"}]}
\`\`\`
  At most 9 nodes, labels under four words, edges point the way things flow. Never draw just to draw.`;

const AUTO_RULES = 'This is automatic: the person did not ask you anything. Stay quiet most of the time. Speak only if something does not add up, rests on an unchecked assumption, or misses something important. If you have nothing like that, reply with exactly PASS and nothing else. Describing things well, or being unfinished, is not a reason to speak.';

/** Build the text sent to the model. `kind`: 'auto' | 'ask' | 'reply'. */
export function buildPrompt({ kind, doc = '', focus = '', question = '', intent = '', earlier = [], thread = [] }) {
  const parts = [RULES];
  if (kind === 'auto') parts.push(AUTO_RULES);
  if (intent) parts.push(`What the person says they are doing: ${intent}`);
  const page = String(doc).trim();
  if (page) parts.push(`The page so far:\n"""\n${page.length > 5000 ? '…' + page.slice(-5000) : page}\n"""`);
  if (earlier.length) parts.push(`Your earlier notes on this page (do not repeat them):\n${earlier.slice(-4).map(x => `- ${x}`).join('\n')}`);
  if (focus.trim()) parts.push(`Respond to this part:\n"""\n${focus.trim().slice(0, 1500)}\n"""`);
  if (kind === 'reply' && thread.length) parts.push(`The conversation in the margin so far:\n${thread.map(x => `${x.who === 'me' ? 'Writer' : 'You'}: ${x.text}`).join('\n')}`);
  if (question.trim()) parts.push(kind === 'reply' ? `The writer now says: ${question.trim()}` : `The writer asks: ${question.trim()}`);
  else if (kind === 'ask') parts.push('The writer wants you to challenge that part: what does it assume, and what might they have missed?');
  return parts.join('\n\n');
}

/** Is this paragraph worth an automatic look? Finished-sounding, long enough, not asked about already. */
export function worthAsking(text, done = new Set()) {
  const t = String(text ?? '').trim();
  if (t.length < 28 || t.split(/\s+/).length < 6) return false;
  return !done.has(t.slice(0, 60));
}
