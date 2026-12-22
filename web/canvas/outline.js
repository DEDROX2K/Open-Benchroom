// A board as a Markdown outline: each thread from its first card down, replies indented under what they answer.

export function outlineOf(canvas) {
  const byId = new Map(canvas.nodes.map(n => [n.id, n])), seen = new Set(), lines = [`# ${canvas.title || 'Untitled'}`, ''];
  const inOrder = list => list.sort((a, b) => a.y - b.y || a.x - b.x);
  const walk = (n, depth) => {
    if (seen.has(n.id)) return;
    seen.add(n.id);
    const text = String(n.text || '').trim(), pad = '  '.repeat(depth);
    if (text) lines.push(`${pad}- ${n.type === 'prompt' ? '**You:** ' : ''}${text.replace(/\n+/g, `\n${pad}  `)}`);
    for (const c of inOrder(canvas.edges.filter(e => e.from === n.id).map(e => byId.get(e.to)).filter(Boolean))) walk(c, text ? depth + 1 : depth);
  };
  const answered = new Set(canvas.edges.filter(e => byId.has(e.from)).map(e => e.to));
  for (const n of inOrder(canvas.nodes.filter(n => !answered.has(n.id)))) walk(n, 0);
  for (const n of canvas.nodes) walk(n, 0); // anything caught in a loop
  return `${lines.join('\n')}\n`;
}
