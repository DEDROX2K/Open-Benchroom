// Reads Monday.com exports (.xlsx) and turns each board into a Tasks file. No libraries: an .xlsx is a zip of XML files,
// and the browser can inflate zip entries itself (DecompressionStream).
import { PALETTE, GROUP_COLORS, uid, iso } from './workbench-model.js';

async function readZip(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder();
  let e = u8.length - 22; while (e > 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out = {};
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    let csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true), off = dv.getUint32(p + 42, true);
    if (csize === 0xFFFFFFFF || usize === 0xFFFFFFFF || off === 0xFFFFFFFF) {      // zip64: the real numbers are in the extra field
      for (let x = p + 46 + nl, end = x + el; x + 4 <= end;) {
        const id = dv.getUint16(x, true), len = dv.getUint16(x + 2, true);
        if (id === 1) { let q = x + 4; if (usize === 0xFFFFFFFF) { usize = Number(dv.getBigUint64(q, true)); q += 8; } if (csize === 0xFFFFFFFF) { csize = Number(dv.getBigUint64(q, true)); q += 8; } if (off === 0xFFFFFFFF) off = Number(dv.getBigUint64(q, true)); }
        x += 4 + len;
      }
    }
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + el + cl;
    if (!/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(name)) continue;
    const lo = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), data = u8.subarray(lo, lo + csize);
    out[name] = method === 0 ? dec.decode(data) : dec.decode(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }
  return out;
}
const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
const text = x => [...x.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(m => unesc(m[1])).join('');

/** The first sheet of an .xlsx as an array of rows (arrays of strings). */
export async function readSheet(file) {
  const z = await readZip(await file.arrayBuffer()), get = k => z[k] || '';
  const shared = [...get('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => text(m[1]));
  const rels = get('xl/_rels/workbook.xml.rels'), sh = /<sheet [^>]*?r:id="([^"]*)"/.exec(get('xl/workbook.xml'));
  if (!sh) throw new Error('no sheet');
  const t = new RegExp(`<Relationship[^>]*Id="${sh[1]}"[^>]*Target="([^"]*)"`).exec(rels) || new RegExp(`<Relationship[^>]*Target="([^"]*)"[^>]*Id="${sh[1]}"`).exec(rels);
  const xml = get('xl/' + t[1].replace(/^\/?(xl\/)?/, '')), rows = [];
  for (const r of xml.matchAll(/<row [^>]*?r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const c of r[2].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /r="([A-Z]+)\d+"/.exec(c[1])[1], ty = (/t="(\w+)"/.exec(c[1]) || [])[1], body = c[2] || '';
      let col = 0; for (const ch of ref) col = col * 26 + ch.charCodeAt(0) - 64;
      const v = (/<v>([\s\S]*?)<\/v>/.exec(body) || [])[1];
      row[col - 1] = ty === 's' ? shared[+v] : ty === 'inlineStr' ? text(body) : v == null ? '' : unesc(v);
    }
    rows[+r[1] - 1] = row;
  }
  return Array.from(rows, r => r || []);
}

const KNOWN = { done: '#00c875', 'working on it': '#fdab3d', stuck: '#e2445c', 'on hold': '#579bfc', 'not started': '#c4c4c4', important: '#e2445c', 'pending approval': '#a25ddc' };
const PRIO = { critical: 'pr_crit', high: 'pr_high', medium: 'pr_med', low: 'pr_low' };
const ymd = v => { const n = Number(v); if (!Number.isFinite(n) || n < 20000) { const d = new Date(v); return !v || Number.isNaN(+d) ? null : d.toISOString().slice(0, 10); } return new Date(Date.UTC(1899, 11, 30) + n * 864e5).toISOString().slice(0, 10); };
const clean = s => String(s ?? '').replace(/<iframe[^>]*src="([^"]+)"[^>]*>.*?<\/iframe>/gis, '$1').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').trim();
const strip = s => String(s).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.)!?]+$/gu, '').trim() || String(s);
const blank = r => !r || r.every(c => !c);
const isHeader = r => r[0] === 'Name' || (r[0] === 'Subitems' && r[1] === 'Name');

/** Updates sheet: itemId -> [{ name, by, at, text }] */
export function parseUpdates(rows) {
  const out = {};
  for (const r of rows.slice(2)) if (r[0]) (out[r[0]] ||= []).push({ by: r[4], at: r[5], text: clean(r[6]) });
  return out;
}

/** One board sheet -> a Tasks document. `updates` (optional) are added to the notes of the item they belong to. */
export function boardToWorkbench(rows, updates = {}) {
  const now = iso(), title = strip(rows[0]?.[0] || 'Imported board');
  const labels = { status: [], priority: [{ id: 'pr_crit', name: 'Critical', color: '#0F0F0A' }, { id: 'pr_high', name: 'High', color: '#5B4BFF' }, { id: 'pr_med', name: 'Medium', color: '#FFA3EA' }, { id: 'pr_low', name: 'Low', color: '#9EF84D' }] };
  const statusId = name => {
    const key = name.toLowerCase(); let l = labels.status.find(x => x.name.toLowerCase() === key);
    if (!l) { l = { id: 'st_' + uid(), name, color: KNOWN[key] || PALETTE[labels.status.length % PALETTE.length] }; labels.status.push(l); }
    return l.id;
  };
  const mk = (name, notes = '') => ({ id: uid(), name, status: null, priority: null, date: null, start: null, cost: null, number: null, notes, createdAt: now, updatedAt: now, _subs: '', _subLines: [], _extra: [], _upd: [] });
  const groups = [], byId = new Map(); let g = null, header = null, sub = false, last = null, desc = '';
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i] || []; if (blank(r)) continue;
    if (isHeader(r)) { header = r; sub = r[0] === 'Subitems'; if (!sub && !g) { g = { id: uid(), name: 'Items', color: GROUP_COLORS[0], collapsed: false, items: [] }; groups.push(g); } continue; }
    if (r.length === 1) {
      const next = rows.slice(i + 1).find(x => !blank(x));
      if (next && isHeader(next)) { g = { id: uid(), name: strip(r[0]), color: GROUP_COLORS[groups.length % GROUP_COLORS.length], collapsed: false, items: [] }; groups.push(g); header = null; sub = false; } else desc = desc || r[0];
      continue;
    }
    if (!header) continue;
    const cells = Object.fromEntries(header.map((h, k) => [h, r[k] ?? '']));
    if (sub) {
      const name = cells.Name; if (!name) continue;
      const parent = (g?.items || []).find(it => it._subs.split(/,\s*/).includes(name)) || last; if (!parent) continue;
      parent._subLines.push(`- [${/done/i.test(cells.Status) ? 'x' : ' '}] ${name}${cells.Status ? ` (${cells.Status})` : ''}${cells.Date ? ` · ${ymd(cells.Date)}` : ''}${cells.Owner ? ` · ${cells.Owner}` : ''}`);
      byId.set(cells['Item ID (auto generated)'], { item: parent, sub: name }); continue;
    }
    const name = strip(cells.Name); if (!name) continue;
    const it = mk(name); it._subs = cells.Subitems || '';
    for (const [h, v0] of Object.entries(cells)) {
      const v = String(v0 ?? '').trim(); if (!v || h === 'Name' || h === 'Subitems' || h.startsWith('Item ID')) continue;
      if (/status|stage|progress/i.test(h)) it.status = statusId(v);
      else if (/priority/i.test(h)) { if (PRIO[v.toLowerCase()]) it.priority = PRIO[v.toLowerCase()]; else it._extra.push(`${h}: ${v}`); }
      else if (/^(due date|date|release date|launch date)$/i.test(h)) it.date = ymd(v);
      else if (/budget/i.test(h)) { const n = Number(v); if (Number.isFinite(n)) it.cost = n; else it._extra.push(`${h}: ${v}`); }
      else if (/hours/i.test(h)) { const n = Number(v); if (Number.isFinite(n)) it.number = n; else it._extra.push(`${h}: ${v}`); }
      else if (/^start date$|Project Duration/i.test(h)) it._extra.push(`${h}: ${ymd(v) || v}`);
      else it._extra.push(`${h}: ${v}`);
    }
    byId.set(cells['Item ID (auto generated)'], { item: it }); g.items.push(it); last = it;
  }
  if (desc && groups[0]) groups[0].items.unshift(mk('About this board', desc));
  for (const [iid, list] of Object.entries(updates)) { const hit = byId.get(iid); if (hit) hit.item._upd.push(...list.map(u => `**${hit.sub ? hit.sub + ' · ' : ''}${u.by || 'Update'}, ${u.at}**\n\n${u.text}`)); }
  for (const gr of groups) for (const it of gr.items) {
    const parts = [];
    if (it.notes) parts.push(it.notes);
    if (it._extra.length) parts.push(it._extra.map(x => `- ${x}`).join('\n'));
    if (it._subLines.length) parts.push('**Subitems**\n\n' + it._subLines.join('\n'));
    if (it._upd.length) parts.push('**Updates from Monday.com**\n\n' + it._upd.join('\n\n---\n\n'));
    it.notes = parts.join('\n\n'); delete it._subs; delete it._subLines; delete it._extra; delete it._upd;
  }
  if (!labels.status.length) labels.status = [{ id: 'st_work', name: 'Working on it', color: '#fdab3d' }, { id: 'st_stuck', name: 'Stuck', color: '#e2445c' }, { id: 'st_done', name: 'Done', color: '#00c875' }];
  return { kind: 'airpaste-workbench', version: 1, title, labels, groups: groups.filter(x => x.items.length) };
}

/** Which kind of export is this sheet? */
export const sheetKind = rows => rows[0]?.[1] === 'Updates' ? 'updates' : rows.some(r => r?.[0] === 'Name' && r.includes('Email')) ? 'team' : rows.some(isHeader) ? 'board' : 'other';
