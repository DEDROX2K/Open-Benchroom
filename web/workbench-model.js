// Workbench data: constants, a normaliser for files read from Drive, and the small pure helpers the view uses.
// Schema (kind "airpaste-workbench", version 1): see docs/DECISIONS.md and the prototype it came from.

export const PALETTE = ['#fdab3d', '#e2445c', '#00c875', '#579bfc', '#a25ddc', '#ff642e', '#037f4c', '#66ccff', '#ff158a', '#784bd1', '#7f5347', '#333333'];
export const GROUP_COLORS = ['#ff642e', '#579bfc', '#a25ddc', '#00c875', '#fdab3d', '#e2445c', '#66ccff', '#7f5347'];
export const COLS = { status: 'Status', priority: 'Priority' };
export const COL_ORDER = ['status', 'priority', 'date'];
export const EXTRA_COLS = ['cost', 'number'];           // optional columns, added with the + button
export const ALL_COLS = [...COL_ORDER, ...EXTRA_COLS];
export const COL_NAMES = { status: 'Status', priority: 'Priority', date: 'Date', cost: 'Cost', number: 'Number' };
export const parseNum = v => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : Number(String(v).replace(/[^0-9.+-]/g, '')); return Number.isFinite(n) ? n : null; };
export const fmtNum = v => (v == null ? '' : v.toLocaleString(undefined, { maximumFractionDigits: 2 }));

const OLD_PRIORITY = { 'pr_crit:#333333': '#0F0F0A', 'pr_high:#784bd1': '#5B4BFF', 'pr_med:#579bfc': '#FFA3EA', 'pr_low:#66ccff': '#9EF84D' };
export const uid = () => Math.random().toString(36).slice(2, 10);
export const iso = () => new Date().toISOString();
export const ymd = d => d.toISOString().slice(0, 10);

export const defaultLabels = () => ({
  status: [
    { id: 'st_work', name: 'Working on it', color: '#fdab3d' },
    { id: 'st_stuck', name: 'Stuck', color: '#e2445c' },
    { id: 'st_done', name: 'Done', color: '#00c875' },
  ],
  priority: [
    { id: 'pr_crit', name: 'Critical', color: '#0F0F0A' },
    { id: 'pr_high', name: 'High', color: '#5B4BFF' },
    { id: 'pr_med', name: 'Medium', color: '#FFA3EA' },
    { id: 'pr_low', name: 'Low', color: '#9EF84D' },
  ],
});

export const newGroup = (n = 0) => ({ id: uid(), name: n ? 'New group' : 'Group 1', color: GROUP_COLORS[n % GROUP_COLORS.length], collapsed: false, items: [] });
export const newItem = name => ({ id: uid(), name, status: null, priority: null, date: null, start: null, cost: null, number: null, notes: '', createdAt: iso(), updatedAt: iso() });

const str = (v, d = '') => (typeof v === 'string' ? v : d);
const hex = (v, d) => (/^#[0-9a-f]{3,8}$/i.test(v) ? v : d);
const day = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const when = v => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : iso());

/** Field by field: bad or missing values become safe defaults, label ids that no longer exist become null, unknown fields are dropped. */
export function normalizeWorkbench(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const labels = { status: [], priority: [] };
  const fallback = defaultLabels();
  for (const col of ['status', 'priority']) {
    const src = Array.isArray(r.labels?.[col]) ? r.labels[col] : fallback[col];
    const seen = new Set();
    for (const l of src) {
      if (!l || typeof l !== 'object') continue;
      const id = str(l.id) || `l_${uid()}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const old = OLD_PRIORITY[`${id}:${String(l.color).toLowerCase()}`]; // the first default colours become the current ones
      labels[col].push({ id, name: str(l.name, 'Label'), color: old || hex(l.color, PALETTE[0]) });
    }
  }
  const has = (col, id) => labels[col].some(l => l.id === id);
  const groups = (Array.isArray(r.groups) ? r.groups : []).filter(g => g && typeof g === 'object').map((g, n) => ({
    id: str(g.id) || uid(), name: str(g.name, 'Group'), color: hex(g.color, GROUP_COLORS[n % GROUP_COLORS.length]), collapsed: !!g.collapsed,
    items: (Array.isArray(g.items) ? g.items : []).filter(i => i && typeof i === 'object').map(i => ({
      id: str(i.id) || uid(), name: str(i.name),
      status: has('status', i.status) ? i.status : null, priority: has('priority', i.priority) ? i.priority : null,
      date: day(i.date), start: day(i.date) && day(i.start) && day(i.start) < day(i.date) ? day(i.start) : null, cost: parseNum(i.cost), number: parseNum(i.number), notes: str(i.notes), createdAt: when(i.createdAt), updatedAt: when(i.updatedAt),
      ...(i.source && typeof i.source === 'object' && str(i.source.canvasId) ? { source: { canvasId: str(i.source.canvasId), nodeId: str(i.source.nodeId), title: str(i.source.title) } } : {}),
    })),
  }));
  const known = Array.isArray(r.colOrder) ? [...new Set(r.colOrder.filter(c => ALL_COLS.includes(c)))] : [];
  const order = COL_ORDER.every(c => known.includes(c)) ? known : COL_ORDER.slice();
  return { kind: 'airpaste-workbench', version: 1, title: str(r.title, 'Untitled tasks'), colOrder: order, labels, groups };
}

export const doneId = S => S.labels.status.find(l => /done/i.test(l.name))?.id;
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
