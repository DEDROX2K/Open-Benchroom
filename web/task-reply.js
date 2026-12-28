// A reply that lists tasks (no DOM, so it can be tested): a line "TASKS:" then one "- Title :: description" a task.
const MARK = /^\s*\**tasks:?\**\s*$/im;
const BULLET = /^([-*•]|\d+[.)])\s+/;
export const hasTaskMark = text => MARK.test(String(text || ''));

export function parseTasks(text) {
  const t = String(text || ''), m = t.match(MARK);
  return (m ? t.slice(m.index + m[0].length) : t).split('\n').map(l => l.trim()).filter(l => BULLET.test(l))
    .map(l => l.replace(BULLET, '').replace(/^\[[ xX]\]\s*/, '').replace(/\*\*|__|`/g, '').trim())
    .map(l => { const k = l.indexOf('::'); return k > 0 ? { name: l.slice(0, k).trim(), notes: l.slice(k + 2).trim() } : { name: l, notes: '' }; })
    .filter(x => x.name).slice(0, 40).map(x => ({ name: x.name.length > 90 ? x.name.slice(0, 87) + '…' : x.name, notes: x.notes }));
}

/** What the reply says besides the list. */
export function answerOf(text) {
  const t = String(text || ''), m = t.match(MARK);
  return (m ? t.slice(0, m.index) : parseTasks(t).length ? t.split('\n').filter(l => !BULLET.test(l.trim())).join('\n') : t).trim();
}

/** The list as plain lines, for pasting elsewhere. */
export const taskLines = tasks => tasks.map(x => `- ${x.name}`).join('\n');
