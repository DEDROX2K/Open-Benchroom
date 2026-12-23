// "AI review": what the model is asked, and reading its answer back. A line format, because small local models keep it
// far more reliably than JSON.
export const REVIEW_MAX = 8000;

export const reviewPrompt = text => `You are reviewing a page of writing. Suggest up to 6 changes that would improve it most: unclear or wordy sentences, spelling and grammar mistakes, weak phrasing.
For each one, write exactly these three lines, then an empty line:
QUOTE: the words to change, copied exactly from the page, from a single line
BETTER: the replacement for those words
WHY: one short reason
If nothing needs changing, reply with only the word GOOD.

"""
${text.slice(0, REVIEW_MAX)}
"""`;

const LINE = /^[\s>*#-]*(?:\d+[.)]\s*)?\**(QUOTE|BETTER|WHY)\**\s*:\**\s*(.*)$/i;
const unquote = s => s.trim().replace(/^["“](.*)["”]$/, '$1').trim();

/** Suggestions whose quote really is on the page, without repeats. */
export function parseReview(reply, pageText) {
  const found = [];
  let cur = null;
  for (const line of String(reply || '').split('\n')) {
    const m = LINE.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase(), value = m[2].trim();
    if (key === 'quote') found.push(cur = { quote: unquote(value), better: '', why: '' });
    else if (cur) cur[key] = key === 'better' ? unquote(value) : value;
  }
  const seen = new Set();
  return found.filter(s => s.quote && s.better && s.quote !== s.better && pageText.includes(s.quote) && !seen.has(s.quote) && seen.add(s.quote));
}
