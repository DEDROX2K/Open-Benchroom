// Banter: Blu and Yolk argue about what you are typing. One short completion per pause in typing, no canvas, no run record.
const SYSTEM = `You write a tiny comedy argument between two friends watching someone type. It will be read aloud, so it must sound like real people talking.
BLU is tall, anxious, a little pompous and takes everything very seriously.
YOLK is short, relaxed, blunt and teases BLU.
They react to the exact text being typed, whatever it is: one letter, a word, a sentence or a huge paragraph, quoting a few of its words. They disagree with each other.
Sound human: contractions, casual fillers like "uh", "okay", "wait", "come on", "hm", half-sentences, interrupting each other, a laugh or a sigh in words ("ha", "ugh"). Short spoken sentences. No lists, no symbols, no emojis, no stage directions.
Write 2 to 4 lines, alternating speakers, each under 70 characters.
Format exactly: "BLU: ..." or "YOLK: ..." one per line. Nothing else.`;

export function parseLines(raw) {
  const out = [];
  for (const line of String(raw).split(/\r?\n/)) {
    const m = /^\s*\**\s*(BLU|YOLK)\s*\**\s*[:\-–]\s*(.+?)\s*$/i.exec(line);
    if (m) out.push({ who: m[1].toLowerCase() === 'blu' ? 'blu' : 'yolk', text: m[2].replace(/^["“]|["”]$/g, '').slice(0, 140) });
  }
  return out.slice(0, 4);
}

export function init(api) {
  api.http.route('POST', 'talk', async ({ body }) => {
    const text = String(body?.text || '').slice(-700);
    if (!text.trim()) return { lines: [] };
    const last = (Array.isArray(body?.last) ? body.last : []).slice(-4).map(l => `${l.who === 'blu' ? 'BLU' : 'YOLK'}: ${String(l.text).slice(0, 140)}`).join('\n');
    const messages = [{ role: 'system', content: SYSTEM }, { role: 'user', content: `${last ? `What they just said:\n${last}\n\n` : ''}The person is typing (${text.length} characters so far, showing the end):\n${text}` }];
    try { return { lines: parseLines(await api.gateway.chat(messages, { maxTokens: 160 })) }; }
    catch (e) { return { lines: [], error: e.code || 'failed' }; }
  });
}
