// Small diagrams drawn by the model, as plain SVG. The model gives a spec ({ title, nodes, edges }); this file checks it,
// lays it out top to bottom (layers, with the nodes in each layer ordered to keep the lines from crossing) and draws it:
// serif words, thin curved lines, one arrowhead each. No boxes, no colour: it should look like it was drawn on the page.
// Pure functions only, so they run under node --test.

export const MAX_NODES = 12;
const SERIF = `Georgia, 'Iowan Old Style', 'Times New Roman', serif`;
const SANS = `Inter, 'Segoe UI', system-ui, sans-serif`;
const INK = '#1d1d22', SOFT = '#8b8b95', LINE = '#2b2b33';

const str = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, max) : '');
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Check a spec from the model. Returns { title, nodes, edges } or null when there is nothing worth drawing. */
export function cleanDiagram(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.nodes)) return null;
  const seen = new Set(), nodes = [];
  for (const n of raw.nodes) {
    if (!n || typeof n !== 'object') continue;
    const id = str(n.id ?? n.label, 40), label = str(n.label ?? n.id, 40);
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    nodes.push({ id, label, tag: str(n.tag, 30), sub: str(n.sub, 44) });
    if (nodes.length >= MAX_NODES) break;
  }
  if (nodes.length < 2) return null;
  const pair = new Set(), edges = [];
  for (const e of Array.isArray(raw.edges) ? raw.edges : []) {
    const from = str(e?.from, 40), to = str(e?.to, 40), k = `${from}>${to}`;
    if (!seen.has(from) || !seen.has(to) || from === to || pair.has(k)) continue;
    pair.add(k); edges.push({ from, to, label: str(e.label, 24) });
  }
  return { title: str(raw.title, 90), nodes, edges };
}

const textW = (s, px) => Math.ceil(String(s).length * px * 0.5);

/** Positions for every node and a path for every edge. */
export function layoutDiagram(spec) {
  const { nodes, edges } = spec;
  const byId = new Map(nodes.map((n, i) => [n.id, { ...n, i, w: 0, h: 0, layer: 0, x: 0, y: 0 }]));
  for (const n of byId.values()) {
    n.w = Math.max(textW(n.label, 17), n.sub ? textW(n.sub, 12) : 0, n.tag ? textW(n.tag, 12) : 0, 40);
    n.h = 22 + (n.tag ? 16 : 0) + (n.sub ? 18 : 0);
  }
  // Drop edges that point back up (cycles) while choosing layers, so every node has a layer.
  const out = new Map(nodes.map(n => [n.id, []])), state = new Map(), forward = [];
  const visit = id => {
    state.set(id, 1);
    for (const e of edges) {
      if (e.from !== id) continue;
      const s = state.get(e.to);
      if (s === 1) continue;                  // a back edge: it is drawn, but doesn't decide layers
      forward.push(e); out.get(id).push(e.to);
      if (!s) visit(e.to);
    }
    state.set(id, 2);
  };
  for (const n of nodes) if (!state.get(n.id)) visit(n.id);
  const incoming = new Map(nodes.map(n => [n.id, []]));
  for (const e of forward) incoming.get(e.to).push(e.from);
  const layerOf = new Map(), depth = id => {
    if (layerOf.has(id)) return layerOf.get(id);
    layerOf.set(id, 0);
    const l = incoming.get(id).reduce((m, p) => Math.max(m, depth(p) + 1), 0);
    layerOf.set(id, l); return l;
  };
  for (const n of nodes) byId.get(n.id).layer = depth(n.id);
  const layers = [];
  for (const n of byId.values()) (layers[n.layer] ||= []).push(n);
  for (let i = 0; i < layers.length; i++) layers[i] ||= [];
  // Order each layer by the average position of its neighbours, a few sweeps down and up.
  const pos = new Map(); const index = () => layers.forEach(l => l.forEach((n, k) => pos.set(n.id, k)));
  index();
  const sweep = (down) => {
    const order = down ? layers.map((_, i) => i).slice(1) : layers.map((_, i) => i).slice(0, -1).reverse();
    for (const li of order) {
      const nb = n => forward.filter(e => (down ? e.to === n.id : e.from === n.id)).map(e => pos.get(down ? e.from : e.to));
      const bary = n => { const p = nb(n); return p.length ? p.reduce((a, b) => a + b, 0) / p.length : pos.get(n.id); };
      layers[li].sort((a, b) => bary(a) - bary(b) || a.i - b.i); index();
    }
  };
  for (let k = 0; k < 3; k++) { sweep(true); sweep(false); }

  const GAP = 56, PAD = 12, TITLE = spec.title ? 44 : 0;
  const rowW = l => l.reduce((s, n) => s + n.w, 0) + GAP * Math.max(0, l.length - 1);
  const width = Math.max(260, ...layers.map(rowW)) + PAD * 2;
  let y = PAD + TITLE;
  layers.forEach((l, li) => {
    let x = (width - rowW(l)) / 2;
    const h = Math.max(0, ...l.map(n => n.h));
    for (const n of l) { n.x = x + n.w / 2; n.y = y; x += n.w + GAP; }
    const labelled = edges.some(e => e.label && byId.get(e.from)?.layer === li);
    y += h + (labelled ? 92 : 74);
  });
  const height = y - 74 + PAD;
  const paths = edges.map(e => {
    const a = byId.get(e.from), b = byId.get(e.to);
    const down = b.y > a.y || (b.y === a.y && b.x >= a.x);
    const x1 = a.x, y1 = down ? a.y + a.h + 6 : a.y - 6, x2 = b.x, y2 = down ? b.y - (b.tag ? 2 : 8) + (b.tag ? 0 : 0) : b.y + b.h + 6;
    const m = (y1 + y2) / 2;
    return { ...e, x1, y1, x2, y2, c1x: x1, c1y: m, c2x: x2, c2y: m };
  });
  return { width: Math.ceil(width), height: Math.ceil(height), nodes: [...byId.values()], paths, title: spec.title };
}

/** SVG markup for a spec, or null. */
export function diagramSvg(raw) {
  const spec = cleanDiagram(raw);
  if (!spec) return null;
  const L = layoutDiagram(spec);
  const f = n => Math.round(n * 10) / 10;
  let body = '';
  if (L.title) body += `<text x="12" y="26" font-family="${SERIF}" font-size="18" fill="${INK}">${esc(L.title)}</text>`;
  for (const p of L.paths) {
    const straight = Math.abs(p.x1 - p.x2) < 1;
    body += `<path d="M${f(p.x1)} ${f(p.y1)} ${straight ? `L${f(p.x2)} ${f(p.y2)}` : `C${f(p.c1x)} ${f(p.c1y)} ${f(p.c2x)} ${f(p.c2y)} ${f(p.x2)} ${f(p.y2)}`}" fill="none" stroke="${LINE}" stroke-width="1.3" stroke-linecap="round"/>`;
    const dir = p.y2 >= p.y1 ? 1 : -1, ax = 5.5, ay = 7 * dir; // the arrowhead points along the end of the line, which is vertical
    body += `<path d="M${f(p.x2 - ax)} ${f(p.y2 - ay)} L${f(p.x2)} ${f(p.y2)} L${f(p.x2 + ax)} ${f(p.y2 - ay)}" fill="none" stroke="${LINE}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (p.label) body += `<text x="${f((p.x1 + p.x2) / 2 + 8)}" y="${f((p.y1 + p.y2) / 2 + 4)}" font-family="${SANS}" font-size="12" fill="${SOFT}">${esc(p.label)}</text>`;
  }
  for (const n of L.nodes) {
    let y = n.y;
    if (n.tag) { body += `<text x="${f(n.x)}" y="${f(y + 11)}" text-anchor="middle" font-family="${SANS}" font-size="12" fill="${SOFT}">${esc(n.tag)}</text>`; y += 16; }
    body += `<text x="${f(n.x)}" y="${f(y + 17)}" text-anchor="middle" font-family="${SERIF}" font-size="17" fill="${INK}">${esc(n.label)}</text>`;
    if (n.sub) body += `<text x="${f(n.x)}" y="${f(y + 36)}" text-anchor="middle" font-family="${SANS}" font-size="12" fill="${SOFT}">${esc(n.sub)}</text>`;
  }
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L.width} ${L.height}" width="${L.width}" height="${L.height}">${body}</svg>`, width: L.width, height: L.height, title: L.title };
}
