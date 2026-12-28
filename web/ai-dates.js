// Days, repeats and date words in a chat message, by plain rules (the small model gets them wrong). No DOM; tested in node.
import { guessDate, localDay, addDays } from './due.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const NTH = '(?:st|nd|rd|th)?';
const WRITTEN = `(?:(?:the )?\\d{1,2}${NTH}(?: of)? ${MONTH}(?:,? \\d{4})?|${MONTH}\\.? (?:the )?\\d{1,2}${NTH}(?:,? \\d{4})?)\\b`;
const COUNT = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const AHEAD = 'in (\\d{1,2}|a|one|two|three|four|five|six) (days?|weeks?)';
const WEEKDAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';

/** The day a message names, as YYYY-MM-DD, or null. */
export function dateIn(text, now = new Date()) {
  const t = String(text || '').toLowerCase();
  const written = t.match(new RegExp(`\\b${WRITTEN}`));
  if (written) {
    const said = written[0].replace(/^the /, ''), month = MONTHS.indexOf(said.match(/[a-z]{3,}/g).find(w => MONTHS.includes(w.slice(0, 3)) && w !== 'the').slice(0, 3));
    const nums = said.match(/\d+/g).map(Number), day = nums.find(n => n <= 31), year = nums.find(n => n > 31);
    const on = y => new Date(y, month, day), real = d => d.getMonth() === month;
    let d = on(year || now.getFullYear());
    if (!year && localDay(d) < localDay(now)) d = on(now.getFullYear() + 1); // a day that has gone by means next year's
    return real(d) ? localDay(d) : null;
  }
  const ahead = t.match(new RegExp(`\\b${AHEAD}\\b`));
  if (ahead) return addDays(now, (COUNT[ahead[1]] || Number(ahead[1])) * (ahead[2].startsWith('week') ? 7 : 1));
  return guessDate(t, now);
}

/** { repeat: 'daily' | 'weekdays' | 'weekly', date } for "every Monday" and the like, or null. */
export function repeatIn(text, now = new Date()) {
  const t = String(text || '').toLowerCase().trim();
  if (/\bevery ?day\b|\bdaily[.!]?$/.test(t)) return { repeat: 'daily', date: localDay(now) };
  if (/\bevery weekdays?\b/.test(t)) return { repeat: 'weekdays', date: addDays(now, now.getDay() === 6 ? 2 : now.getDay() === 0 ? 1 : 0) };
  const named = t.match(new RegExp(`\\bevery (${WEEKDAY})\\b`));
  if (named) return { repeat: 'weekly', date: guessDate(named[1], now) };
  return /\bevery week\b|\bweekly[.!]?$/.test(t) ? { repeat: 'weekly', date: dateIn(t, now) || localDay(now) } : null;
}

const WHEN = new RegExp(`\\s*\\b(?:(?:on|at|from|by) )?(?:\\d{1,2}(?::\\d\\d)?\\s*(?:am|pm)?\\s*(?:-|to|until)\\s*\\d{1,2}(?::\\d\\d)?\\s*(?:am|pm)\\b|every (?:day|week|weekdays?|${WEEKDAY})\\b|(?:daily|weekly)$|today\\b(?!['’])|tomorrow\\b(?!['’])|next week\\b|(?:next )?${WEEKDAY}\\b(?!['’])|${WRITTEN}|${AHEAD}\\b|\\d{1,2}(?::\\d\\d)?\\s*(?:am|pm)\\b|(?<=(?:at|from) )\\d{1,2}(?::\\d\\d)?\\b)`, 'gi');

/** A name with the words that only say when taken out of it: they go in the date and time. */
export const withoutWhen = text => String(text || '').replace(WHEN, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:(?:to|for)\s+|[-,:]\s*)+/i, '').replace(/\s+(?:on|at|from|by|for)$/i, '');
