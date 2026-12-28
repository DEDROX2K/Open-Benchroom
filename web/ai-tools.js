// What the chat can look up: the user's pages, task lists, boards and calendar (the AI harness, docs/DECISIONS.md).
// Reading only: nothing here changes or deletes anything. No DOM and no Drive of its own (the caller hands in where to
// read from), so tests can run it. What is read goes to the local model with the question and nowhere else; no logs.
import { pageToMarkdown } from './doc-model.js';
import { normalizeWorkbench, doneId } from './workbench-model.js';
import { occurrences, dayOf, stampOf } from './calendar-model.js';
import { addDays } from './due.js';

const KIND = { page: 'page', workbench: 'tasks', canvas: 'board' };
const LOOK = 60, FOUND = 8, READ = 6000, ROWS = 60; // files searched, newest files listed, characters of one file, rows in a list
const BEST = 3, PASSAGE = 1200, LIKE = 0.5, SURE = 0.6; // search results, characters of a passage, how alike is alike (Nomic)
const kindOf = name => { const m = /\.(md|page|workbench|canvas)$/i.exec(name || ''); return m ? (m[1] === 'md' ? 'page' : m[1]) : null; };
const titleOf = name => String(name || '').replace(/\.[a-z]+$/i, '');

/** The tools as the model is told about them. Small models do best with few tools and few arguments. */
export function toolDefs(now = new Date()) {
  const named = n => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n); return `${d.toLocaleDateString('en', { weekday: 'long' })} ${dayOf(d)}`; };
  const monday = (8 - now.getDay()) % 7 || 7; // days until the next one
  const today = `Today is ${named(0)}. Coming days: ${[1, 2, 3, 4, 5, 6, 7].map(named).join(', ')}. Next week is ${dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + monday))} to ${dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + monday + 6))}.`;
  const tool = (name, description, properties = {}, required = []) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
  return [
    tool('search_files', 'Find the user’s pages, task lists and boards by words in them. Use it before saying you don’t know something about the user’s work. With no words it lists the newest files.',
      { query: { type: 'string', description: 'A few key words' } }),
    tool('read_file', 'Read one file in full. Get its id from search_files first.', { id: { type: 'string', description: 'An id such as f1' } }, ['id']),
    tool('list_tasks', `The user’s tasks and their deadlines. ${today}`,
      { when: { type: 'string', enum: ['overdue', 'today', 'week', 'open', 'done'], description: 'open means every task not finished' } }, ['when']),
    tool('list_events', `What is on the user’s calendar between two days. ${today}`,
      { from: { type: 'string', description: 'First day, YYYY-MM-DD' }, to: { type: 'string', description: 'Last day, YYYY-MM-DD' } }, ['from']),
  ];
}

/** sources: { listFiles(), readJson(id), readText(id), events() }. */
export function createToolbox(sources, now = () => new Date()) {
  const ids = new Map(), aliases = new Map(), cache = new Map(); // short ids: a small model miscopies long ones
  const alias = id => { let a = ids.get(id); if (!a) { a = `f${ids.size + 1}`; ids.set(id, a); aliases.set(a, id); } return a; };
  const files = async () => (await sources.listFiles()).filter(f => kindOf(f.name)).sort((a, b) => String(b.modifiedTime).localeCompare(String(a.modifiedTime)));

  const taskRows = S => {
    const done = doneId(S), name = (col, id) => S.labels[col].find(l => l.id === id)?.name;
    return S.groups.flatMap(g => g.items.map(i => ({ task: i.name, section: g.name, due: i.date || undefined, time: i.time, status: name('status', i.status), priority: name('priority', i.priority), notes: i.notes || undefined, done: i.status === done })));
  };
  async function textOf(f) {
    const held = cache.get(f.id);
    if (held && held.at === f.modifiedTime) return held.text;
    let text = '';
    const kind = kindOf(f.name);
    if (/\.md$/i.test(f.name)) text = await sources.readText(f.id);
    else {
      const json = await sources.readJson(f.id);
      if (kind === 'page') text = pageToMarkdown(json);
      else if (kind === 'canvas') text = json?.private ? '' : (json?.nodes || []).filter(n => !n.private && n.text).map(n => `- ${n.text}`).join('\n');
      else text = taskRows(normalizeWorkbench(json)).map(r => `- [${r.done ? 'x' : ' '}] ${r.task}${r.due ? ` (due ${r.due})` : ''}${r.notes ? `: ${r.notes}` : ''}`).join('\n');
    }
    cache.set(f.id, { at: f.modifiedTime, text });
    return text;
  }

  // Search by meaning: each file is cut into passages, turned into numbers once and held in memory only.
  const vectors = new Map();
  const cut = text => {
    const out = [''];
    for (const part of String(text).split(/\n{2,}|(?<=\n)(?=[-#])/)) {
      if (out.at(-1) && out.at(-1).length + part.length > PASSAGE) out.push('');
      out[out.length - 1] += `${part.slice(0, PASSAGE)}\n`;
    }
    return out.slice(0, 12);
  };
  async function passages(f, text) {
    const held = vectors.get(f.id);
    if (held && held.at === f.modifiedTime) return held;
    const parts = cut(text), v = await sources.embed(parts.map(p => `${titleOf(f.name)}\n${p}`), 'document');
    if (!v) return null;
    const made = { at: f.modifiedTime, parts, v };
    vectors.set(f.id, made);
    return made;
  }
  const near = (x, y) => { let dot = 0, a = 0, b = 0; for (let i = 0; i < x.length; i++) { dot += x[i] * y[i]; a += x[i] * x[i]; b += y[i] * y[i]; } return dot / Math.sqrt(a * b || 1); };

  const run = {
    // `meaning` is the whole question; `sure` asks for close matches only (a question that didn't ask for a search)
    async search_files({ query = '', meaning = '', sure = false }) {
      const words = String(query).toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [];
      const all = await files(), scored = [], browsing = !words.length && !meaning;
      const asked = !browsing && sources.embed ? (await sources.embed([String(meaning || query)], 'query'))?.[0] : null;
      for (const f of all.slice(0, browsing ? FOUND : LOOK)) {
        const text = await textOf(f).catch(() => ''), title = titleOf(f.name), low = text.toLowerCase();
        const hits = words.reduce((n, w) => n + (title.toLowerCase().includes(w) ? 3 : 0) + (low.includes(w) ? 1 : 0), 0);
        let like = 0, passage = '';
        const p = asked && text.trim() ? await passages(f, text) : null;
        if (p) p.v.forEach((v, i) => { const n = near(asked, v); if (n > like) { like = n; passage = p.parts[i]; } });
        const close = like >= (sure ? SURE : LIKE);
        if (!browsing && (sure ? !close : !close && !hits)) continue;
        if (!passage) { const at = Math.max(0, ...words.map(w => low.indexOf(w))) - 60; passage = text.slice(Math.max(0, at), Math.max(0, at) + 200); }
        scored.push({ score: like + Math.min(hits, 6) * 0.04, id: alias(f.id), title, type: KIND[kindOf(f.name)], changed: String(f.modifiedTime || '').slice(0, 10), text: passage.replace(/[ \t]+/g, ' ').trim().slice(0, browsing ? 200 : PASSAGE) });
      }
      if (!browsing) scored.sort((a, b) => b.score - a.score);
      const found = scored.slice(0, browsing ? FOUND : BEST).map(({ score, ...x }) => x);
      return found.length ? { files: found } : { files: [], note: 'No file has this. Say you found nothing about it.' };
    },
    async read_file({ id }) {
      const all = await files(), want = String(id || '').trim();
      const f = all.find(x => x.id === aliases.get(want)) || all.find(x => titleOf(x.name).toLowerCase() === want.toLowerCase()); // a title will do too
      if (!f) return { error: 'No such file. Use search_files to get its id.' };
      const text = await textOf(f);
      return { title: titleOf(f.name), text: text.slice(0, READ), ...(text.length > READ ? { note: 'Only the start of this file is shown.' } : {}) };
    },
    async list_tasks({ when = 'open' }) {
      const today = dayOf(now()), week = addDays(now(), 7), rows = [];
      for (const f of (await files()).filter(f => kindOf(f.name) === 'workbench')) {
        try { rows.push(...taskRows(normalizeWorkbench(await sources.readJson(f.id))).map(r => ({ list: titleOf(f.name), ...r }))); } catch { /* an unreadable file is left out */ }
      }
      const wanted = { overdue: r => !r.done && r.due && r.due < today, today: r => !r.done && r.due === today, week: r => !r.done && r.due && r.due >= today && r.due <= week, open: r => !r.done, done: r => r.done }[when] || (r => !r.done);
      const hit = rows.filter(wanted).sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9')));
      // said outright, or the model that answers doesn't know what the list is of
      const showing = { overdue: `overdue tasks (due before today, ${today})`, today: `tasks due today, ${today}`, week: `tasks due from ${today} to ${week}`, done: 'finished tasks' }[when] || 'tasks not finished yet';
      return { showing, count: hit.length, tasks: hit.slice(0, ROWS).map(({ done, ...r }) => r) };
    },
    async list_events({ from, to }) {
      const day = v => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null);
      const first = day(from) || dayOf(now()), last = day(to) || first;
      const end = new Date(`${last < first ? first : last}T00:00`); end.setDate(end.getDate() + 1);
      const hit = occurrences(await sources.events(), new Date(`${first}T00:00`), end);
      return { showing: `calendar from ${first} to ${last}`, count: hit.length, events: hit.slice(0, ROWS).map(o => ({ title: o.ev.title || 'Untitled', start: stampOf(o.start).replace('T', ' '), end: stampOf(o.end).replace('T', ' '), allDay: o.ev.allDay || undefined, note: o.ev.note || undefined })) };
    },
  };

  return {
    defs: () => toolDefs(now()),
    /** Runs one call from the model. Always answers with text, mistakes included, so the model can try again. */
    async run(name, args) {
      try {
        const input = typeof args === 'string' ? JSON.parse(args || '{}') : args || {};
        return JSON.stringify(Object.hasOwn(run, name) ? await run[name](input) : { error: `There is no tool called ${name}.` });
      } catch (e) { return JSON.stringify({ error: e.message || 'That didn’t work.' }); }
    },
    /** What the screen says while a call runs. */
    label(name, args) {
      let a = {}; try { a = typeof args === 'string' ? JSON.parse(args || '{}') : args || {}; } catch { /* a garbled call is still named */ }
      if (name === 'search_files') return a.query ? `Searched your files for “${String(a.query).slice(0, 40)}”` : 'Looked at your newest files';
      if (name === 'read_file') { const f = cache.get(aliases.get(a.id)); return f ? 'Read a file' : 'Opened a file'; }
      return name === 'list_tasks' ? 'Looked at your tasks' : name === 'list_events' ? 'Looked at your calendar' : 'Looked something up';
    },
  };
}
