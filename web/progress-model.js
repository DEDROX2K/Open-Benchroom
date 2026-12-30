// The figures behind Home's daily review when there is no AI: what was finished, touched and added this week, what is due
// soon, and every task by status and priority. No DOM, no model; tested in node.
import { normalizeWorkbench, doneId, BUILTIN_PRIORITY } from './workbench-model.js';
import { localDay, addDays } from './due.js';

const WEEK = 7 * 864e5;
const NONE = { name: 'To do', color: '#C4C4C8' };

/** files: [{ fileId, title, raw }], a task list each as it was read. */
export function progress(files, now = new Date()) {
  const today = localDay(now), end = addDays(now, 7), since = now.getTime() - WEEK;
  const recent = stamp => { const t = Date.parse(stamp); return t >= since && t <= now.getTime(); };
  const cards = { completed: [], updated: [], created: [], due: [] }, status = new Map();
  const priority = BUILTIN_PRIORITY.map(l => ({ name: l.name, color: l.color, tasks: [] }));
  const labels = {};   // each list's own, for changing a task from the full view
  let total = 0, unranked = 0;
  for (const f of files) {
    const S = normalizeWorkbench(f.raw), done = doneId(S);
    labels[f.fileId] = { status: S.labels.status, priority: S.labels.priority, done };
    // the times are taken from the file itself: the normaliser makes up "now" for a task that has none
    const kept = new Map((f.raw?.groups || []).flatMap(g => g?.items || []).map(i => [i?.id, i]));
    for (const item of S.groups.flatMap(g => g.items)) {
      if (!item.name.trim()) continue;
      const was = kept.get(item.id) || {}, isDone = !!done && item.status === done;
      const task = { id: item.id, name: item.name, fileId: f.fileId, list: f.title, section: S.groups.find(g => g.items.includes(item)).name,
        status: item.status, priority: item.priority, date: item.date, notes: item.notes, done: isDone };
      total++;
      if (isDone && recent(was.doneAt)) cards.completed.push(task);
      if (recent(was.createdAt)) cards.created.push(task);
      if (recent(was.updatedAt) && was.updatedAt !== was.createdAt) cards.updated.push(task);
      if (!isDone && item.date && item.date >= today && item.date <= end) cards.due.push(task);
      const label = S.labels.status.find(l => l.id === item.status) || NONE, key = label.name.toLowerCase();
      if (!status.has(key)) status.set(key, { name: label.name, color: label.color, done: isDone, tasks: [] });
      status.get(key).tasks.push(task);
      const level = BUILTIN_PRIORITY.findIndex(l => l.id === item.priority);
      if (level < 0) unranked++; else priority[level].tasks.push(task);
    }
  }
  // to do first, done last
  const place = s => (s.name === NONE.name ? 0 : s.done ? 2 : 1);
  return { total, labels, cards, status: [...status.values()].sort((a, b) => place(a) - place(b) || b.tasks.length - a.tasks.length), priority, unranked };
}

/** `squares` shared out between counts by size, every count that is more than nothing getting at least one. */
export function shares(counts, squares) {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return counts.map(() => 0);
  const exact = counts.map(n => n * squares / total), part = exact.map((x, i) => (counts[i] ? Math.max(1, Math.floor(x)) : 0));
  let spare = squares - part.reduce((a, b) => a + b, 0);
  for (const i of exact.map((x, i) => i).sort((a, b) => (exact[b] % 1) - (exact[a] % 1))) if (spare > 0 && counts[i]) { part[i]++; spare--; }
  while (spare < 0 && Math.max(...part) > 1) { part[part.indexOf(Math.max(...part))]--; spare++; }
  return part;
}
