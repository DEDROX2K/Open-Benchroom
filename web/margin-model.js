// Margin notes from the model: what is stored with a page, how replies are read, and the prompt that makes them.
// Notes live in the page's own Markdown file as one HTML comment at the very end (invisible in any Markdown viewer);
// the editor never sees it. Pure functions, no DOM.

const TAG = 'benchmate';
const BLOCK = new RegExp(`\\n*<!--${TAG}:(\\{[\\s\\S]*?\\})-->\\s*$`);

export const emptyData = () => ({ notes: [] });
const s = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
export const KINDS = ['question', 'explain', 'reply'];

/** Make whatever was stored safe to use. A note is tied to the words it is about (`quote`), with `at.i` as a hint for
 *  which copy of them; notes saved before that carry the start of their paragraph in `at.t`, which works the same way. */
export function cleanData(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const notes = (Array.isArray(r.notes) ? r.notes : []).filter(n => n && typeof n === 'object' && s(n.text, 1)).slice(0, 80).map(n => ({
    id: s(n.id, 40) || Math.random().toString(36).slice(2, 10),
    kind: KINDS.includes(n.kind) ? n.kind : 'question',
    side: n.side === 'left' ? 'left' : 'right',
    quote: s(n.quote, 1500) || s(n.at?.t, 80),
    at: { i: Math.max(0, Math.min(5e6, Number(n.at?.i) | 0)) },
    text: s(n.text, 2000),
    diagram: !!n.diagram,
    ...(Number(n.dx) || Number(n.dy) ? { dx: Math.max(-4000, Math.min(4000, Number(n.dx) | 0)), dy: Math.max(-4000, Math.min(4000, Number(n.dy) | 0)) } : {}),
    ...(s(n.runId, 60) ? { runId: s(n.runId, 60) } : {}), // the request that made it, for the Inspector
    replies: (Array.isArray(n.replies) ? n.replies : []).filter(x => x && (x.who === 'me' || x.who === 'ai') && s(x.text, 1)).slice(0, 30).map(x => ({ who: x.who, text: s(x.text, 2000) })),
  }));
  // the page's blocks, and which Markdown they belong to (page-doc.js)
  const blocks = Array.isArray(r.blocks) && r.blocks.length && s(r.from, 20) ? { blocks: r.blocks, from: r.from } : {};
  // a file with several pages keeps each page's notes and blocks, in order
  const pages = Array.isArray(r.pages) && r.pages.length > 1 ? { pages: r.pages.slice(0, 8).map(p => cleanData({ ...p, pages: null })) } : {};
  const name = s(r.name, 40) ? { name: s(r.name, 40) } : {}; // what its page is called (sheets.js)
  return { notes, ...blocks, ...pages, ...name };
}

// ---------- tying a note to words in the editor ----------
/** The document as one string (a new line between blocks) plus where each run of text sits. `doc` is a ProseMirror node. */
export function flatten(doc) {
  let text = '';
  const runs = [];
  doc.descendants((node, pos) => {
    if (node.isTextblock && text) text += '\n';
    if (node.isText) { runs.push({ at: text.length, pos, len: node.text.length }); text += node.text; }
    return true;
  });
  return { text, runs };
}
const posAt = (runs, i, end) => {
  for (const r of runs) if (end ? i > r.at && i <= r.at + r.len : i >= r.at && i < r.at + r.len) return r.pos + i - r.at;
  return null;
};
/** The words between two editor positions, read the same way findQuote searches. */
export function quoteOf(flat, from, to) {
  let first = null, last = 0;
  for (const r of flat.runs) {
    const a = Math.max(from, r.pos), b = Math.min(to, r.pos + r.len);
    if (b <= a) continue;
    first ??= r.at + a - r.pos; last = r.at + b - r.pos;
  }
  return first === null ? '' : flat.text.slice(first, last);
}
/** Where `quote` is now: { from, to } editor positions, the copy nearest to `hint`; null when the words are gone. */
export function findQuote(flat, quote, hint = 0) {
  if (!quote) return null;
  let best = null;
  for (let i = flat.text.indexOf(quote); i >= 0; i = flat.text.indexOf(quote, i + 1)) {
    const from = posAt(flat.runs, i, false), to = posAt(flat.runs, i + quote.length, true);
    if (from === null || to === null) continue;
    if (!best || Math.abs(from - hint) < Math.abs(best.from - hint)) best = { from, to };
  }
  return best;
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
  if (!d.notes.length && !d.blocks && !d.pages && !d.name) return b;
  const json = JSON.stringify(d).replace(/--/g, '-\\u002d').replace(/</g, '\\u003c');
  return `${b.replace(/\s+$/, '')}\n\n<!--${TAG}:${json}-->\n`;
}

/** Every place `needle` appears, ignoring case: [{ from, to }] editor positions, in reading order. */
export function findAll(flat, needle) {
  const hay = flat.text.toLowerCase(), q = String(needle || '').toLowerCase(), out = [];
  for (let i = q ? hay.indexOf(q) : -1; i >= 0; i = hay.indexOf(q, i + q.length)) {
    const from = posAt(flat.runs, i, false), to = posAt(flat.runs, i + q.length, true);
    if (from !== null && to !== null) out.push({ from, to });
  }
  return out;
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
export const RULES = `You write short notes in the margin of a page someone is writing.
- Plain words, the language of the page, speaking to the writer ("you"). No greetings, no headings, no praise.
- Add something they don't have yet. Never just repeat or restate what they wrote.`;

// Only sent when the writer asks for a drawing: a small model that sees the example draws it, whatever was asked.
export const DIAGRAM_RULES = `They asked for a drawing. Say one sentence, then put it in a fenced block labelled diagram that holds JSON only:
\`\`\`diagram
{"title":"One short sentence","nodes":[{"id":"a","label":"Two words","tag":"optional caption above","sub":"optional note below"},{"id":"b","label":"Two words"}],"edges":[{"from":"a","to":"b","label":"optional"}]}
\`\`\`
At most 9 nodes, labels under four words. Connect them with edges, pointing the way things flow.`;
export const wantsDiagram = text => /\b(diagrams?|draw(ing)?|flow ?charts?|mind ?maps?|chart|sketch|visuali[sz]e|map (it|this|that) out)\b/i.test(String(text || ''));

const TASK = {
  question: 'Ask the one question about the selected words that exposes a hidden assumption or something they missed. One or two sentences.',
  explain: 'Explain the selected words briefly and clearly: what they mean and why it matters here. A short paragraph at most.',
  reply: `Do what the writer asks about the selected words.
- Asked for ideas, options or examples: give 4 new, specific ones as a list, one short line each, each different from the others.
- Asked to write or rewrite something: write it.
- Otherwise: answer directly, in a few sentences.`,
};

/** Build the text sent to the model. `kind`: 'question' | 'explain' | 'reply'. */
export function buildPrompt({ kind = 'question', doc = '', focus = '', question = '', thread = [] }) {
  const parts = [RULES, TASK[kind] || TASK.question];
  const page = String(doc).trim();
  if (page) parts.push(`The page so far:\n"""\n${page.length > 12000 ? '…' + page.slice(-12000) : page}\n"""`);
  if (focus.trim()) parts.push(`The selected words:\n"""\n${focus.trim().slice(0, 1500)}\n"""`);
  if (thread.length) parts.push(`The conversation in the margin so far:\n${thread.map(x => `${x.who === 'me' ? 'Writer' : 'You'}: ${x.text}`).join('\n')}`);
  if (question.trim()) parts.push(`The writer says: ${question.trim()}`);
  if (wantsDiagram(question)) parts.push(DIAGRAM_RULES);
  return parts.join('\n\n');
}
