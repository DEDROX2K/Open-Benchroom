// What a chat message asks of the user's own files, decided by plain rules (docs/DECISIONS.md, "AI harness"). Left to
// choose its own tools the small local model guessed, so it only words what gets added. No DOM; tested in node.
import { addDays, localDay } from './due.js';
import { dateIn } from './ai-dates.js';

const ADD = /^(?:(?:please|hey|ok|can you|could you)[ ,]+)*(?:add|schedule|block(?: out)?|book|remind me|jot(?: down)?|note(?: down| this| that)?|(?:create|make|save|set up|put)\b(?=.*\b(?:task|reminder|to-?do|event|meeting|card|calendar|board|list|backlog|plan)s?\b))\b|\b(?:add (?:it|that|this) to|remind me to)\b/i;
const HOWTO = /^\s*how (?:do|can|would) (?:i|you)\b/i;
const OPEN_DOC = /\bthis (?:page|file|board|list|doc|document)\b|^(?:rewrite|shorten|translate|fix|improve|continue)\b/i;
const OWN = /\b(?:my|i|me|we|our|i'?m|i'?ve)\b|^(?:find|search|open|overdue)\b|^what(?:'s| is) (?:due|overdue|on)\b/i;

const ABOUT = /^(?:what (?:can|do) you do|what are you able to do|how can you help(?: me)?|help)(?: (?:for me|here))?\s*[?.!]*$/i;
const CHANGE = /^(?:(?:please|can you|could you)[ ,]+)*(?:mark|move|delete|remove|rename|reschedule|cancel|push|postpone|change|edit|tick off|untick|complete)\b(?=.*\b(?:tasks?|events?|meetings?|cards?|calendar|appointments?|dentist|done|list|board|today|tomorrow|week|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b)/i;
const PLAN = /\bplan (?:out )?(?:my|the) (?:day|morning|afternoon)\b|\bplan (?:for )?(?:today|tomorrow)\b|\bwhat should i (?:do|work on)(?: (?:next|first|now|today))?\s*[?.!]*$|\b(?:what am i|anything (?:i am|i'?m|am i)) forgetting\b/i;
const WEEK = /\bhow(?:'s| is| does) my week\b|\bwhat(?:'s| is) my week\b|\bmy week ahead\b|\bsummary of (?:this|my) week\b/i;
const DAY = /\bhow(?:'s| is| does) my day\b|\bwhat(?:'s| is) my day\b/i;
// asking for new ideas is for the model to answer, not one card to add
const INVENT = /\b(?:\d{1,2}|two|three|four|five|six|ten|some|a few|several) (?:[\w-]+ )?(?:tasks|ideas|steps|things)\b|\blist of\b/i;

const pad = n => String(n).padStart(2, '0');
const clock = (h, m, ap, from) => {
  let hour = Number(h);
  if (ap) hour = (hour % 12) + (ap.toLowerCase() === 'pm' ? 12 : 0);
  else if (hour < 8 || (from != null && hour <= from && hour < 12)) hour += 12; // "at 3" means the afternoon
  return hour > 23 || Number(m || 0) > 59 ? null : `${pad(hour)}:${pad(Number(m || 0))}`;
};
/** The times said in a message: { start, end } as "HH:mm", either of them missing. */
export function timesIn(text) {
  const t = String(text || '').replace(/\d{4}-\d{2}-\d{2}/g, '');
  const range = t.match(/\b(\d{1,2})(?::(\d\d))?\s*(am|pm)?\s*(?:-|–|to|until|till)\s*(\d{1,2})(?::(\d\d))?\s*(am|pm)?\b/i);
  if (range) {
    const [, h1, m1, a1, h2, m2, a2] = range;
    const start = clock(h1, m1, a1 || (a2 && Number(h1) <= Number(h2) ? a2 : null));
    return { start, end: clock(h2, m2, a2, start && Number(start.slice(0, 2))) };
  }
  const one = t.match(/\bat (\d{1,2})(?::(\d\d))?\s*(am|pm)?\b|\b(\d{1,2})(?::(\d\d))?\s*(am|pm)\b|\b(\d{1,2}):(\d\d)\b/i);
  if (!one) return {};
  return { start: clock(one[1] || one[4] || one[7], one[2] || one[5] || one[8], one[3] || one[6]) || undefined };
}

/** The days a question about the calendar is about. */
export function daysIn(text, now = new Date()) {
  const t = String(text || '').toLowerCase(), toSunday = (7 - now.getDay()) % 7, monday = (8 - now.getDay()) % 7 || 7;
  if (/\bnext week\b/.test(t)) return { from: addDays(now, monday), to: addDays(now, monday + 6) };
  if (/\bthis week\b/.test(t)) return { from: localDay(now), to: addDays(now, toSunday) };
  const one = dateIn(t, now);
  return one ? { from: one, to: one } : { from: localDay(now), to: addDays(now, 7) };
}

const SMALL = new Set('a an and about are any around at be did do does document documents file files find for from have i in is it last me my notes note of on open our page pages board boards search show summarise summarize tell the there to was we what when where which who with write wrote written'.split(' '));
export const searchWords = text => (String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(w => w.length > 1 && !SMALL.has(w)).slice(0, 6).join(' ');

export const SAY = {
  about: 'Here I can:\n- **Plan your day** around your meetings\n- Tell you what is **overdue**, due or on your calendar\n- **Search** your pages, task lists and boards\n- **Add** a task, a calendar block or a board card, after you press Add\n- Help you write: the page you have open, or anything you type\n\nEverything stays on this computer.',
  cannot: 'I can’t change, move or delete anything yet. I can only add. Open the list or calendar to make that change.',
};

/** null (just answer), { say }, { day }, { add: 'add_task' | 'add_event' | 'add_card' } or { look: tool, args }. */
export function intent(message, now = new Date()) {
  const q = String(message || '').trim();
  if (!q || HOWTO.test(q) || OPEN_DOC.test(q)) return null;
  if (ABOUT.test(q)) return { say: 'about' };
  if (CHANGE.test(q)) return { say: 'cannot' };
  if (PLAN.test(q) || DAY.test(q)) return { day: 'plan' };
  if (WEEK.test(q)) return { day: 'week' };
  if (ADD.test(q)) {
    if (INVENT.test(q)) return null;
    if (/\b(?:card|board)\b/i.test(q)) return { add: 'add_card' };
    if (/\bremind\b|\btasks?\b|\bto-?do\b/i.test(q)) return { add: 'add_task' };
    return { add: /\b(?:block|schedule|book|meeting|appointment|calendar|event)\b/i.test(q) || timesIn(q).start ? 'add_event' : 'add_task' };
  }
  if (!OWN.test(q)) return null;
  const look = (tool, args) => ({ look: tool, args });
  if (/\b(?:calendar|meetings?|appointments?|events?|am i (?:free|busy)|my schedule)\b/i.test(q)) return look('list_events', daysIn(q, now));
  if (/\b(?:overdue|due|to-?do|tasks?|deadlines?|work on|finish(?:ed)?)\b|\bdo (?:today|this week)\b/i.test(q) && !/\b(?:wrote|written|notes?|page)\b/i.test(q)) {
    const when = /overdue/i.test(q) ? 'overdue' : /\b(?:finished|did i finish|completed|done)\b/i.test(q) ? 'done' : /\btoday\b/i.test(q) ? 'today' : /\bweek\b/i.test(q) ? 'week' : 'open';
    return look('list_tasks', { when });
  }
  if (/\b(?:last|latest|recent(?:ly)?|newest)\b.*\b(?:change|edit|work)|\bchange[d]? last\b/i.test(q)) return look('search_files', { query: '' });
  if (/\b(?:wrote|written|write about|notes?|pages?|files?|boards?|documents?|find|search|plan|review|did i|have i|anything (?:about|on))\b/i.test(q))
    return look('search_files', { query: searchWords(q), meaning: q });
  // any other question about themselves: used only if something in their files is clearly about it
  return /\?\s*$/.test(q) ? look('search_files', { query: '', meaning: q, sure: true }) : null;
}
