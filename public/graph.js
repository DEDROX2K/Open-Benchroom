// Open Benchroom — the zoomed-out graph view (Obsidian-style): dots, thin links, labels that
// fade in as you zoom, and hover that lights up a node's neighbourhood.
'use strict';

const GRAPH_Z = 0.42;
// colours come from the CSS theme tokens, read once per frame
let INK = '#0a0a0a', INK2 = '#555', CARD = '#fff';
function readTheme() {
  const cs = getComputedStyle(document.documentElement);
  INK = cs.getPropertyValue('--ink').trim() || INK;
  INK2 = cs.getPropertyValue('--ink-2').trim() || INK2;
  CARD = cs.getPropertyValue('--card').trim() || CARD;
}
const MONO = '"IBM Plex Mono", "Cascadia Mono", Consolas, monospace';
const graph = { canvas: document.getElementById('graph'), hover: null, needs: false };
const gctx = graph.canvas.getContext('2d');

const inGraph = () => view.z < GRAPH_Z;

function sizeGraph() {
  const d = devicePixelRatio || 1;
  graph.canvas.width = Math.round(innerWidth * d);
  graph.canvas.height = Math.round(innerHeight * d);
  requestDraw();
}
window.addEventListener('resize', sizeGraph);

function requestDraw() {
  if (graph.needs) return;
  graph.needs = true;
  requestAnimationFrame(drawGraph);
}

function nodeColor(n) {
  if (!n.parent) return INK;
  if (n.kind === 'user') return INK2;
  return lensOf(n).color;
}
const degree = n => childrenOf(n.id).length + (n.parent ? 1 : 0);
function dotRadius(n) {
  const base = !n.parent ? 9 : 4 + Math.min(7, Math.sqrt(degree(n)) * 1.7);
  return base * Math.min(1.4, Math.max(0.8, view.z / 0.25));
}
function screenPos(n) {
  const r = rectOf(n);
  return { x: (r.x + r.w / 2) * view.z + view.x, y: (r.y + r.h / 2) * view.z + view.y };
}
const trunc = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
function graphLabel(n) {
  if (n.kind === 'user') return trunc(n.text, 36);
  const l = lensOf(n);
  return n.quote ? `${l.name} · “${trunc(n.quote, 20)}”` : (n.mode === 'reply' ? `${l.name} · reply` : l.name);
}
function neighbourhood(n) {
  const s = new Set([n.id]);
  if (n.parent) s.add(n.parent);
  for (const c of childrenOf(n.id)) s.add(c.id);
  return s;
}

function hitTest(sx, sy) {
  if (!page) return null;
  let best = null, bd = Infinity;
  for (const n of page.nodes) {
    const p = screenPos(n), r = dotRadius(n) + 7;
    const d = Math.hypot(p.x - sx, p.y - sy);
    if (d < r && d < bd) { bd = d; best = n; }
  }
  return best;
}

function drawGraph() {
  graph.needs = false;
  const on = inGraph();
  document.body.classList.toggle('graph-mode', on);
  const d = devicePixelRatio || 1;
  gctx.setTransform(d, 0, 0, d, 0, 0);
  gctx.clearRect(0, 0, innerWidth, innerHeight);
  if (!on || !page) return;
  readTheme();

  const P = new Map(page.nodes.map(n => [n.id, screenPos(n)]));
  const hov = graph.hover && byId(graph.hover);
  const near = hov ? neighbourhood(hov) : null;
  const t = performance.now();

  // links
  for (const n of page.nodes) {
    if (!n.parent || !P.has(n.parent)) continue;
    const a = P.get(n.parent), b = P.get(n.id);
    const lit = hov && (n.id === hov.id || n.parent === hov.id);
    gctx.strokeStyle = INK;
    gctx.globalAlpha = lit ? 1 : (hov ? 0.08 : 0.3);
    gctx.lineWidth = lit ? 2 : 1;
    gctx.beginPath(); gctx.moveTo(a.x, a.y); gctx.lineTo(b.x, b.y); gctx.stroke();
  }

  gctx.globalAlpha = 1;
  // dots: soft round marks with a white rim
  let animating = false;
  const sq = (x, y, r) => gctx.arc(x, y, r, 0, Math.PI * 2);
  for (const n of page.nodes) {
    const p = P.get(n.id), r = dotRadius(n);
    gctx.globalAlpha = near && !near.has(n.id) ? 0.22 : 1;
    gctx.save(); gctx.shadowColor = 'rgba(11,20,196,0.18)'; gctx.shadowBlur = 6; gctx.shadowOffsetY = 1;
    gctx.fillStyle = nodeColor(n);
    gctx.beginPath(); sq(p.x, p.y, r); gctx.fill(); gctx.restore();
    gctx.strokeStyle = CARD; gctx.lineWidth = 2; gctx.stroke();
    if (n.status === 'streaming') {
      animating = true;
      const k = (t % 1400) / 1400;
      gctx.strokeStyle = INK; gctx.globalAlpha *= 1 - k; gctx.lineWidth = 1.5;
      gctx.beginPath(); sq(p.x, p.y, r + 3 + k * 8); gctx.stroke();
    }
    if (hov && n.id === hov.id) {
      gctx.globalAlpha = 1; gctx.strokeStyle = INK2; gctx.lineWidth = 1.5;
      gctx.beginPath(); sq(p.x, p.y, r + 4); gctx.stroke();
    }
  }
  gctx.globalAlpha = 1;

  // labels — fade in as you zoom, always shown for the root and the hovered neighbourhood
  const base = Math.max(0, Math.min(1, (view.z - 0.1) / 0.17));
  gctx.textAlign = 'center';
  for (const n of page.nodes) {
    let la = n.parent ? base : 1;
    if (near) la = near.has(n.id) ? 1 : base * 0.15;
    if (la < 0.03) continue;
    const p = P.get(n.id), r = dotRadius(n);
    gctx.font = `${!n.parent ? 600 : 400} ${!n.parent ? 13 : 12}px ${MONO}`;
    gctx.fillStyle = !n.parent ? INK : INK2; gctx.globalAlpha = la;
    gctx.fillText(graphLabel(n), p.x, n.parent ? p.y + r + 16 : p.y - r - 10);
  }
  gctx.globalAlpha = 1;

  if (animating) requestDraw();
}
