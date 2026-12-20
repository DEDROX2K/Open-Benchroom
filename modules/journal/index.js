// Journal: one plain Markdown file per day, daily/YYYY-MM-DD.md, with frontmatter.
// The editor changes only the body; mood and tags in the frontmatter are kept as they are.
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseDay(text, date) {
  const m = String(text || '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const front = { format: 'benchroom-journal', version: 1, date, mood: '', tags: [] };
  if (!m) return { front, body: String(text || '') };
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (!kv) continue;
    let v = kv[2].trim();
    if (kv[1] === 'tags') { try { v = JSON.parse(v.replace(/'/g, '"')); } catch { v = v.replace(/^\[|\]$/g, '').split(',').map(s => s.trim()).filter(Boolean); } }
    else if (kv[1] === 'version') v = Number(v) || 1;
    else if (/^".*"$/.test(v)) { try { v = JSON.parse(v); } catch { /* keep */ } }
    front[kv[1]] = v;
  }
  return { front, body: m[2].replace(/^\r?\n/, '') };
}

export function formatDay(front, body) {
  const lines = ['---'];
  for (const [k, v] of Object.entries(front)) {
    if (k === 'tags') lines.push(`tags: ${JSON.stringify(Array.isArray(v) ? v : [])}`);
    else if (k === 'mood') lines.push(`mood: ${JSON.stringify(String(v ?? ''))}`);
    else lines.push(`${k}: ${v}`);
  }
  lines.push('---', '', String(body ?? '').replace(/\r\n/g, '\n'));
  let out = lines.join('\n');
  if (!out.endsWith('\n')) out += '\n';
  return out;
}

const shift = (date, days) => { const d = new Date(date + 'T12:00:00'); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };
const firstLine = body => (String(body || '').split('\n').map(s => s.replace(/^[#>*\-\s]+/, '').trim()).find(Boolean) || '').slice(0, 200);

let api;
async function readDay(date) {
  const rel = `daily/${date}.md`;
  if (!api.storage.exists(rel)) return { exists: false, ...parseDay('', date) };
  return { exists: true, ...parseDay(await api.storage.readText(rel), date) };
}

async function writeDay(date, body) {
  const cur = await readDay(date);
  await api.storage.writeText(`daily/${date}.md`, formatDay({ ...cur.front, date }, body));
  return { ok: true, savedAt: new Date().toISOString() };
}

export function init(a) {
  api = a;
  const check = d => { if (!DATE.test(d)) throw Object.assign(new Error('Dates look like 2026-12-10'), { status: 400 }); };

  api.http.route('GET', 'days', async () => {
    return (await api.storage.list('daily')).filter(n => /^\d{4}-\d{2}-\d{2}\.md$/.test(n)).map(n => n.slice(0, 10)).sort();
  });

  api.http.route('GET', 'day/:date', async ({ params }) => {
    check(params.date);
    const day = await readDay(params.date);
    const y = await readDay(shift(params.date, -1));
    const sidebar = { quickChats: [], canvases: [] };
    try { sidebar.quickChats = await api.call('quick-chat', 'listDay', { date: params.date }); } catch { /* quick chat is off */ }
    try {
      sidebar.canvases = (await api.canvas.list()).filter(c => !c.private && [c.createdAt, c.updatedAt].some(t => t && localDay(t) === params.date))
        .map(c => ({ id: c.id, title: c.title, updatedAt: c.updatedAt }));
    } catch { /* no canvases */ }
    return { date: params.date, exists: day.exists, body: day.body, front: day.front, yesterdayFirstLine: y.exists ? firstLine(y.body) : '', sidebar };
  });

  api.http.route('PUT', 'day/:date', async ({ params, body }) => {
    check(params.date);
    if (typeof body?.body !== 'string') throw Object.assign(new Error('body must be text'), { status: 400 });
    return writeDay(params.date, body.body);
  });
}

const localDay = iso => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export const actions = {
  // Used by quick chat's "send to daily notes".
  async appendToDay({ date, text }) {
    const day = await readDay(date);
    const body = day.body.trim() ? `${day.body.replace(/\s+$/, '')}\n\n${text}\n` : `${text}\n`;
    return writeDay(date, body);
  },
};
