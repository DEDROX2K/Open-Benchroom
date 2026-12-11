// One-time import of the old app's pages (data/pages/*.json, from before the rewrite).
// Each page sheet with nodes becomes a canvas. The old files are only read, never changed.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const MARKER = 'imports/ezuthu.json';

export function convertSheet(page, sheet, idx, total) {
  const ids = new Map(sheet.nodes.map(n => [n.id, `n_${crypto.randomUUID()}`]));
  const nodes = sheet.nodes.map(n => {
    const ai = n.kind === 'ai';
    return {
      id: ids.get(n.id), type: ai ? 'lensReply' : 'prompt',
      x: Number(n.x) || 0, y: Number(n.y) || 0, w: Number(n.w) || 360, h: 160,
      text: String(n.text || ''), status: n.status === 'error' ? 'error' : 'done',
      lensName: ai ? n.lens?.name || 'Lens' : undefined, color: ai ? n.lens?.color || null : null,
      pinned: !!n.pinned, tags: [], legacyId: n.id,
      ...(n.quote ? { quote: String(n.quote) } : {}),
    };
  });
  const edges = sheet.nodes.filter(n => n.parent && ids.has(n.parent)).map(n => ({
    id: `e_${crypto.randomUUID()}`, from: ids.get(n.parent), to: ids.get(n.id),
    label: n.kind === 'ai' ? n.lens?.name || '' : '', kind: n.kind === 'ai' ? 'lens' : 'reply',
  }));
  const title = (page.title || 'Untitled') + (total > 1 ? ` · page ${idx + 1}` : '');
  const v = sheet.view || {};
  const t = Number(page.updated);
  const updatedAt = t > 0 ? new Date(t).toISOString() : undefined;
  return { title, nodes, edges, updatedAt, view: { x: Number(v.x) || 0, y: Number(v.y) || 0, zoom: Number(v.z) || 1 } };
}

export async function start(api) {
  if (api.storage.exists(MARKER)) return;
  const root = path.resolve(api.dir, '..', '..');
  const dirs = [path.join(root, 'data', 'pages'), path.join(root, 'legacy', 'data', 'pages')].filter(d => fs.existsSync(d));
  const imported = [];
  for (const dir of dirs) {
    for (const f of (await fsp.readdir(dir)).filter(n => n.endsWith('.json'))) {
      let page;
      try { page = JSON.parse(await fsp.readFile(path.join(dir, f), 'utf8')); } catch { continue; }
      const sheets = (Array.isArray(page.sheets) ? page.sheets : [{ nodes: page.nodes || [], view: page.view }]).filter(s => s.nodes?.length);
      for (const [i, sheet] of sheets.entries()) {
        const conv = convertSheet(page, sheet, i, sheets.length);
        // The view goes in with create: a patch afterwards would stamp the canvas as edited now.
        const c = await api.canvas.create({ title: conv.title, mode: 'free', nodes: conv.nodes, edges: conv.edges, view: conv.view, updatedAt: conv.updatedAt });
        imported.push({ from: path.join(dir, f), sheet: i, canvasId: c.id });
      }
    }
  }
  await api.storage.writeJson(MARKER, { importedAt: new Date().toISOString(), canvases: imported });
  if (imported.length) api.log(`Imported ${imported.length} canvas(es) from the old app.`);
}
