// Workbench data: constants, a normaliser for files read from Drive, and the small pure helpers the view uses.
// Schema (kind "airpaste-workbench", version 1): see docs/DECISIONS.md and the prototype it came from.

export const PALETTE = ['#fdab3d', '#e2445c', '#00c875', '#579bfc', '#a25ddc', '#ff642e', '#037f4c', '#66ccff', '#ff158a', '#784bd1', '#7f5347', '#333333'];
export const GROUP_COLORS = ['#ff642e', '#579bfc', '#a25ddc', '#00c875', '#fdab3d', '#e2445c', '#66ccff', '#7f5347'];
export const COLS = { status: 'Status', label: 'Label', priority: 'Priority' };
export const COL_ORDER = ['name', 'status', 'priority', 'date'];     // 'name' is the task names (the cards); every column, that one too, can be moved
export const EXTRA_COLS = ['cost', 'number'];           // optional columns, switched on in the columns menu
export const COMPUTED_COLS = ['progress'];            // worked out from the tasks themselves, never typed
export const TIME_COL = 'time';                       // the deadline's time of day, "14:30"
// Label is in every list's column menu but not shown until it is ticked (user, 2026-12-31), so it is not in COL_ORDER
export const ALL_COLS = ['name', 'status', 'label', 'priority', 'date', TIME_COL, ...EXTRA_COLS, ...COMPUTED_COLS];
export const COL_NAMES = { status: 'Status', label: 'Label', priority: 'Priority', date: 'Deadline', time: 'Time', cost: 'Cost', number: 'Number', progress: 'Progress', name: 'Cards' };
export const parseNum = v => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : Number(String(v).replace(/[^0-9.+-]/g, '')); return Number.isFinite(n) ? n : null; };
export const fmtNum = v => (v == null ? '' : v.toLocaleString(undefined, { maximumFractionDigits: 2 }));

/** The five built-in priority levels, most urgent first. Their look is fixed (see priority-badges.js), so their colours can't be changed. */
export const BUILTIN_PRIORITY = [
  { id: 'pr_crit', name: 'Critical', color: '#DF3A34' },
  { id: 'pr_high', name: 'High', color: '#7000FF' },
  { id: 'pr_med', name: 'Medium', color: '#C4C4C8' },
  { id: 'pr_low', name: 'Low', color: '#9EEC70' },
  { id: 'pr_chill', name: 'Chill', color: '#FFCDFC' },
];
export const builtinLevel = id => BUILTIN_PRIORITY.findIndex(b => b.id === id);
export const uid = () => Math.random().toString(36).slice(2, 10);
export const iso = () => new Date().toISOString();
export const ymd = d => d.toISOString().slice(0, 10);

export const defaultLabels = () => ({
  status: [
    { id: 'st_hold', name: 'On hold', color: '#cfd6e0' },
    { id: 'st_think', name: 'Thinking on it', color: '#9fe3e6' },
    { id: 'st_stuck', name: 'Stuck', color: '#e2445c' },
    { id: 'st_work', name: 'Working on it', color: '#fdab3d' },
    { id: 'st_done', name: 'Done', color: '#00c875' },
    { id: 'st_half', name: '50% done', color: '#8df28c' },
  ],
  label: [],   // your own words for a task (user, 2026-12-30)
  priority: [
    ...BUILTIN_PRIORITY.map(l => ({ ...l })),
  ],
});

/** A pasted list as task names, one a line, without its numbers, bullets or tick boxes. An indented line with none of
 *  those is the line above running on. */
const MARK = /^(?:(?:[-*+•◦▪‣·–—]|\d{1,3}[.)]|[a-z][.)]|\(\d{1,3}\))(?:\s+|$))?(?:\[[ xX]?\]\s*)?/;
export function pastedTasks(text) {
  const out = [];
  let listed = false;
  for (const raw of String(text ?? '').split(/\r\n?|\n|\u2028/)) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;
    const mark = line.match(MARK)[0], rest = line.slice(mark.length);
    if (!mark && listed && /^\s/.test(raw)) out[out.length - 1] += ` ${line}`;
    else if (rest) { out.push(rest); listed = !!mark; }
  }
  return out;
}

export const newGroup = (n = 0) => ({ id: uid(), name: n ? 'New group' : 'Group 1', color: GROUP_COLORS[n % GROUP_COLORS.length], collapsed: false, items: [] });
export const newItem = name => ({ id: uid(), name, sub: false, status: null, label: null, priority: null, date: null, start: null, cost: null, number: null, notes: '', createdAt: iso(), updatedAt: iso() });

const str = (v, d = '') => (typeof v === 'string' ? v : d);
const hex = (v, d) => (/^#[0-9a-f]{3,8}$/i.test(v) ? v : d);
const day = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
/** "2pm", "14:30", "9.15 am" as "HH:MM", or null. */
export const parseTime = v => {
  const m = /^\s*(\d{1,2})(?:[:.]?(\d{2}))?\s*([ap])?\.?m?\.?\s*$/i.exec(String(v ?? ''));
  if (!m) return null;
  let h = Number(m[1]); const min = Number(m[2] || 0);
  if (m[3]) { if (h < 1 || h > 12) return null; h = (h % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0); }
  return h < 24 && min < 60 ? `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` : null;
};
const when = v => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : iso());

/** Field by field: bad or missing values become safe defaults, label ids that no longer exist become null, unknown fields are dropped. */
export function normalizeWorkbench(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const labels = { status: [], label: [], priority: [] };
  const fallback = defaultLabels();
  for (const col of ['status', 'label', 'priority']) {
    const src = Array.isArray(r.labels?.[col]) ? r.labels[col] : fallback[col];
    const seen = new Set();
    for (const l of src) {
      if (!l || typeof l !== 'object') continue;
      const id = str(l.id) || `l_${uid()}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const fixed = col === 'priority' && BUILTIN_PRIORITY.find(b => b.id === id);   // a built-in level always has its own colour
      labels[col].push({ id, name: str(l.name, 'Label'), color: fixed ? fixed.color : hex(l.color, PALETTE[0]), ...(typeof l.icon === 'string' && /^[a-z0-9-]{0,24}$/.test(l.icon) ? { icon: l.icon } : {}) });
    }
  }
  // files made when there were only three statuses get the three newer ones, once
  if (!r.statusSet && labels.status.map(l => l.id).sort().join() === 'st_done,st_stuck,st_work') labels.status = fallback.status.map(d => labels.status.find(l => l.id === d.id) || d);
  // every file has all five built-in levels, even ones saved before there were five
  BUILTIN_PRIORITY.forEach((b, n) => { if (!labels.priority.some(l => l.id === b.id)) labels.priority.splice(Math.min(n, labels.priority.length), 0, { ...b }); });
  const has = (col, id) => labels[col].some(l => l.id === id);
  const pages = Math.min(4, Math.max(1, Math.trunc(Number(r.pages)) || 1)); // up to four, like pages and boards (sheets.js)
  const pageNames = Array.from({ length: pages }, (_, i) => str(r.pageNames?.[i]).slice(0, 40)); // '' is "1st page" and so on
  const onPage = g => Math.min(pages - 1, Math.max(0, Math.trunc(Number(g.page)) || 0));
  const groups = (Array.isArray(r.groups) ? r.groups : []).filter(g => g && typeof g === 'object').map((g, n) => ({
    ...(onPage(g) ? { page: onPage(g) } : {}), id: str(g.id) || uid(), name: str(g.name, 'Group'), color: hex(g.color, GROUP_COLORS[n % GROUP_COLORS.length]), collapsed: !!g.collapsed,
    items: (Array.isArray(g.items) ? g.items : []).filter(i => i && typeof i === 'object').map(i => ({
      id: str(i.id) || uid(), name: str(i.name), sub: !!i.sub,
      status: has('status', i.status) ? i.status : null, label: has('label', i.label) ? i.label : null, priority: has('priority', i.priority) ? i.priority : null,
      date: day(i.date), ...(parseTime(i.time) ? { time: parseTime(i.time) } : {}), ...(Number.isInteger(i.mins) && i.mins >= 15 && i.mins <= 1440 ? { mins: i.mins } : {}), ...(/^#[0-9a-f]{6}$/i.test(i.color) ? { color: i.color } : {}), start: null, cost: parseNum(i.cost), number: parseNum(i.number), notes: str(i.notes), createdAt: when(i.createdAt), updatedAt: when(i.updatedAt),
      ...(typeof i.doneAt === 'string' && i.doneAt ? { doneAt: i.doneAt } : {}), // when it was finished (absent for tasks done before this was recorded)
      ...(i.source && typeof i.source === 'object' && str(i.source.canvasId) ? { source: { canvasId: str(i.source.canvasId), nodeId: str(i.source.nodeId), title: str(i.source.title) } } : {}),
    })),
  }));
  for (const g of groups) if (g.items[0]) g.items[0].sub = false;   // a subtask needs a task above it
  const known = Array.isArray(r.colOrder) ? [...new Set(r.colOrder.filter(c => ALL_COLS.includes(c)))] : [];
  const order = Array.isArray(r.colOrder) ? known : COL_ORDER.slice();
  if (order.includes('name')) order.unshift(...order.splice(order.indexOf('name'), 1));   // the Task column is always first, moved or not before
  // Label is not shown unless it is asked for (user, 2026-12-30): lists saved before that lose an unused Label column once
  if (r.labelSet !== 2 && order.includes('label') && !groups.some(g => g.items.some(i => i.label))) order.splice(order.indexOf('label'), 1);
  if (!order.includes('name')) order.unshift('name');             // files saved before the names could move: the names come first, as they did   // any column can be hidden; a file with no list shows the default three
  return { kind: 'airpaste-workbench', version: 1, title: str(r.title, 'Untitled tasks'), ...(typeof r.description === 'string' && r.description.trim() ? { description: r.description } : {}), colOrder: order, labels, groups, ...(pages > 1 ? { pages } : {}), ...(pageNames.some(Boolean) ? { pageNames } : {}), statusSet: 2, labelSet: 2 };
}

/** Subtasks sit right under their task in the same list (`sub: true`). How far along a task is: its subtasks done, or itself done when it has none. */
export const subsOf = (items, idx) => { const out = []; for (let k = idx + 1; k < items.length && items[k].sub; k++) out.push(items[k]); return out; };
export function progressOf(items, idx, done) {
  const it = items[idx], subs = it && !it.sub ? subsOf(items, idx) : [], isDone = x => !!done && x.status === done;
  if (subs.length) { const n = subs.filter(isDone).length; return { n, of: subs.length, pct: Math.round(100 * n / subs.length), parent: true }; }
  return { n: it && isDone(it) ? 1 : 0, of: 1, pct: it && isDone(it) ? 100 : 0, parent: false };
}
export function groupProgress(items, done) {
  let n = 0, of = 0;
  items.forEach((it, idx) => { if (!it.sub && subsOf(items, idx).length) return; const p = progressOf(items, idx, done); n += p.n; of += p.of; });
  return { n, of, pct: of ? Math.round(100 * n / of) : 0 };
}
// "50% done" is not done
export const doneId = S => (S.labels.status.find(l => l.id === 'st_done') || S.labels.status.find(l => /done/i.test(l.name) && !l.name.includes('%')))?.id;
/** Note when a task gets finished. `seen` holds the ids already done, so only a change counts. */
export function stampDone(S, seen, now = new Date().toISOString()) {
  const done = doneId(S);
  for (const i of S.groups.flatMap(g => g.items)) {
    if (i.status !== done) { seen.delete(i.id); delete i.doneAt; }
    else if (!seen.has(i.id)) { seen.add(i.id); i.doneAt ||= now; }
  }
}
export const doneSet = S => new Set(S.groups.flatMap(g => g.items).filter(i => i.status === doneId(S)).map(i => i.id));
export const isLate = (S, i) => !!(i.date && i.date < ymd(new Date()) && i.status !== doneId(S));
export const fmtDate = v => (v ? new Date(`${v}T00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
export function dateRange(g) {
  const ds = g.items.flatMap(i => [i.start, i.date]).filter(Boolean).sort();
  if (!ds.length) return '';
  return ds.length === 1 || ds[0] === ds[ds.length - 1] ? fmtDate(ds[0]) : `${fmtDate(ds[0])} – ${fmtDate(ds[ds.length - 1])}`;
}

/** Days from a to b, both ends counted (Dec 1 to Dec 3 is 3 days). */
export const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00`) - new Date(`${a}T00:00`)) / 864e5) + 1;
/** "Dec 3", or "Dec 1–3" / "Nov 28–Dec 3" for a span. */
export function fmtSpan(start, end) {
  if (!end) return '';
  if (!start || start === end) return fmtDate(end);
  const a = fmtDate(start), b = fmtDate(end);
  return a.split(' ')[0] === b.split(' ')[0] ? `${a}–${b.split(' ').slice(1).join(' ')}` : `${a}–${b}`;
}

/** The tasks as a spreadsheet. Text that a spreadsheet would run as a formula is kept as text. */
export function toCsv(S) {
  const cell = v => { let t = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t]/.test(t)) t = `'${t}`; return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const name = (col, id) => S.labels[col].find(l => l.id === id)?.name || '';
  const rows = [['Section', 'Task', 'Status', 'Label', 'Priority', 'Deadline', 'Cost', 'Number', 'Notes'],
    ...S.groups.flatMap(g => g.items.map(i => [g.name, i.name, name('status', i.status), name('label', i.label), name('priority', i.priority), i.date, i.cost, i.number, i.notes]))];
  return rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
