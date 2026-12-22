// What counts as a question typed into the page (see ask-line.js).

/** The question in a line, or '' when the line is not one. "/heading 1" and the like stay with the blocks menu. */
export function askedLine(line) {
  const m = String(line || '').match(/^\/(?:\s+(\S[\s\S]*)|(\S+\s+\S+\s+\S[\s\S]*))$/);
  return m ? (m[1] || m[2]).trim() : '';
}

/** Whether what was written just above goes along: to open a conversation, or when the question points at the page. */
export const nearMatters = (question, turns) => !turns || /\b(this|above|paragraph|sentence|line)\b/i.test(question);
