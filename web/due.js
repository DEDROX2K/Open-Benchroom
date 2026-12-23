// Due dates, as plain functions: today's date, the list of what is overdue or due today across workbenches, and
// a guess at a due date from the words of a canvas node ("call Dana tomorrow", "ship by friday", "2027-01-05").
const pad = n => String(n).padStart(2, '0');
export const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return localDay(x); };

/** What a workbench contributes to reminders: its tasks that have a date and are not done. */
export const digestOf = (S, done) => S.groups.flatMap(g => g.items).filter(i => i.date && i.status !== done).map(i => {
  const l = S.labels?.status.find(x => x.id === i.status);   // its status colour, for Home's Today rows
  return { id: i.id, name: i.name, date: i.date, ...(l ? { label: { name: l.name, color: l.color } } : {}) };
});

/** From { workbenchId: { title, items } } to { overdue, today }, each sorted by date: [{ wb, wbTitle, id, name, date }]. */
export function dueItems(digests, today = localDay()) {
  const all = Object.entries(digests || {}).flatMap(([wb, d]) => (d.items || []).map(i => ({ wb, wbTitle: d.title, ...i })));
  const by = (a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name);
  return { overdue: all.filter(i => i.date < today).sort(by), today: all.filter(i => i.date === today).sort(by) };
}

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
/** A due date (YYYY-MM-DD) found in `text`, or null. Understands ISO dates, today, tomorrow, in N days, next week, weekdays. */
export function guessDate(text, now = new Date()) {
  const t = String(text || '').toLowerCase();
  const iso = t.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso && !Number.isNaN(Date.parse(iso[1]))) return iso[1];
  if (/\btoday\b/.test(t)) return addDays(now, 0);
  if (/\btomorrow\b/.test(t)) return addDays(now, 1);
  const inN = t.match(/\bin (\d{1,3}) days?\b/);
  if (inN) return addDays(now, Number(inN[1]));
  if (/\bnext week\b/.test(t)) return addDays(now, 7);
  const wd = t.match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  if (wd) { const ahead = (DAYS.indexOf(wd[1]) - now.getDay() + 7) % 7 || 7; return addDays(now, ahead); }
  return null;
}

/** Upcoming tasks (the next `days` days, after today) from the saved workbench digests. */
export function upcoming(digests, today = localDay(), days = 7) {
  const end = new Date(`${today}T00:00`); end.setDate(end.getDate() + days);
  const last = localDay(end);
  return Object.entries(digests || {}).flatMap(([wb, d]) => (d.items || []).filter(i => i.date > today && i.date <= last).map(i => ({ ...i, wbTitle: d.title })))
    .sort((a, b) => a.date.localeCompare(b.date));
}

