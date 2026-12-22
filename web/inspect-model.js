// What the Inspector draws, worked out from a run record. Pure functions, no DOM.

const plain = s => s.replace(/\*\*|__|`/g, '').replace(/^\*(.+)\*$/, '$1').trim();

/** The model's thinking (numbered steps with bullets, or plain paragraphs) as a tree: [{ text, children }]. */
export function thinkingTree(thinking) {
  const roots = [], stack = []; // stack: the open branches, outermost first, each with the indent it began at
  for (const raw of String(thinking ?? '').split('\n')) {
    const indent = raw.length - raw.trimStart().length;
    let line = raw.trim();
    if (!line || /^(\*\*)?(thinking( process)?|thought process|reasoning)(\*\*)?:?(\*\*)?$/i.test(line)) continue;
    const step = /^(?:\d+[.)]|#{1,4})\s+/.exec(line), bullet = !step && /^[-*•+]\s+/.exec(line);
    line = plain(line.slice((step || bullet)?.[0].length || 0)).replace(/:$/, '');
    if (!line) continue;
    // a step starts a new trunk; a bullet hangs under whatever is indented less; a loose line under the open step
    const at = step && indent === 0 ? -1 : bullet ? indent : indent || 0;
    while (stack.length && stack.at(-1).at >= at) stack.pop();
    const node = { text: line, children: [] };
    (stack.at(-1)?.node.children || roots).push(node);
    stack.push({ at, node });
  }
  return roots;
}

/** The request as sent, cut into readable parts: [{ title, text }]. */
export function sentParts(requestBody) {
  const out = [];
  for (const m of requestBody?.messages || []) {
    if (m.role !== 'user') { out.push({ title: m.role === 'system' ? 'Who it is told to be' : 'Its earlier answer', text: m.content }); continue; }
    for (const part of String(m.content).split(/\n\n(?=The page so far:|The selected words:|The conversation in the margin|The writer says:|They asked for a drawing)/)) {
      const title = part.startsWith('The page so far:') ? 'Your page' : part.startsWith('The selected words:') ? 'Your selection'
        : part.startsWith('The conversation') ? 'Earlier in the margin' : part.startsWith('The writer says:') ? 'What you said'
          : part.startsWith('They asked for a drawing') ? 'How to draw' : part.startsWith('You write short notes') ? 'Margin rules and task' : 'The message';
      out.push({ title, text: part.replace(/^(The page so far|The selected words|The conversation in the margin so far|The writer says):\s*/, '').replace(/^"""\n?|\n?"""$/g, '') });
    }
  }
  return out;
}

/** What came back, in a few words. */
export function answerLine(text) {
  const t = String(text ?? ''), drew = /```(?:diagram|json)[\s\S]*?"nodes"/i.test(t);
  const said = t.replace(/```[\s\S]*?(```|$)/g, '').trim();
  return drew ? (said ? `${said} (and a diagram)` : 'A diagram, with no words') : said;
}
