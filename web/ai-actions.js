// What the chat may add to the user's things, always as a card they accept first (docs/DECISIONS.md, "AI harness").
// Only adding: there is nothing here that changes or removes what is already there. No DOM; tested in node.
import { guessDate, localDay } from './due.js';
import { timesIn } from './ai-intent.js';

const string = description => ({ type: 'string', description });
const tool = (name, description, properties, required) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
export const ADD_TOOLS = {
  add_task: tool('add_task', 'A new task or reminder.', { name: string('What to do. Several tasks are separated by ;'), list: string('Name of the task list, only if they said one') }, ['name']),
  add_event: tool('add_event', 'A block of time on the calendar.', { title: string('What it is') }, ['title']),
  add_card: tool('add_card', 'A card on a board.', { text: string('The words on the card'), board: string('Name of the board, only if they said one') }, ['text']),
};

const clean = v => String(v ?? '').replace(/\s+/g, ' ').trim().replace(/^["“']+|["”'.]+$/g, '').slice(0, 300);
const REQUEST = /^(?:(?:please|hey|ok|can you|could you)[ ,]+)*(?:add|schedule|block(?: out)?|book|put|create|make|save|set up|remind me(?: to)?|jot(?: down)?|note(?: down| this| that)?)\s+(?:(?:a|an|the|this|my)\s+)?(?:(?:new\s+)?(?:task|card|reminder|to-?do|event|idea)\b)?\s*/i;
// "on Friday at 10" says when, not what: it goes in the date and time, not the name
const WHEN = /\s+(?:(?:on|at|from|by)\s+)?\b(?:today|tomorrow|next week|(?:next )?(?:mon|tues|wednes|thurs|fri|satur|sun)day|\d{1,2}(?::\d\d)?\s*(?:am|pm)|(?<=(?:at|from|to) )\d{1,2}(?::\d\d)?)\b.*$/i;

/** The user's own words with the request taken off, for when the model words nothing. */
export const plain = message => {
  const said = String(message || '').trim(), after = said.indexOf(': ');
  // "Block 3 to 4pm tomorrow for the review": what it is for comes after the time
  const forIt = said.match(/(?:\d|am|pm|today|tomorrow|day|week)\s+for\s+(.+)$/i)?.[1];
  return clean(after > 0 ? said.slice(after + 2) : (forIt || said.replace(REQUEST, '').replace(/^(?:to|for)\s+/i, '')).replace(WHEN, '').replace(/^(?:a|an|the)\s+/i, ''));
};
// The model has been seen to make up its own wording. Its words are kept only when they are the user's, unless the
// message points back to something said earlier ("add it").
const theirs = (words, message) => /\b(?:it|that|this|those|them)\b/i.test(message)
  || (words.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []).every(w => String(message).toLowerCase().includes(w.slice(0, 4)));
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

/** What will be added, from what the model worded and what the message itself says. null when there is nothing to add. */
export function proposal(name, raw, message, now = new Date()) {
  let a = {}; try { a = (typeof raw === 'string' ? JSON.parse(raw) : raw) || {}; } catch { a = {}; }
  const words = v => { const w = clean(v); return w && theirs(w, message) ? w : plain(message); };
  // days and times are read from the message: the small model gets "Friday" wrong
  const day = guessDate(message, now), { start, end } = timesIn(message);
  if (name === 'add_task') {
    const quoted = [...String(message).matchAll(/["“]([^"”]{2,200})["”]/g)].map(m => m[1]);
    const names = (quoted.length ? quoted : words(a.name).split(';')).map(clean).filter(Boolean).slice(0, 10).map(cap);
    return names.length ? { kind: 'task', names, list: clean(a.list) || undefined, date: day || undefined, time: start } : null;
  }
  if (name === 'add_event') {
    const title = words(a.title).replace(/^all[- ]day /i, '');
    if (!title) return null;
    const date = day || localDay(now);
    if (!start) return { kind: 'event', title: cap(title), date, allDay: true };
    const later = `${String(Math.min(23, Number(start.slice(0, 2)) + 1)).padStart(2, '0')}:${start.slice(3)}`;
    return { kind: 'event', title: cap(title), date, start, end: end && end > start ? end : later };
  }
  if (name === 'add_card') { const text = words(a.text); return text ? { kind: 'card', text: cap(text), board: clean(a.board) || undefined } : null; }
  return null;
}
