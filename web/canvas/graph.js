// Graph view (the nodes view), opened with G or the menu: each thought is a shape with a highlight label, linked
// by thin octilinear traces, laid out by a simple force layout. The first thought is a black disc of dots,
// your thoughts blue rings, replies red sparkles, voices their own shapes (see ../shapes.js). Size grows a
// little with connections. Hover lights up a node's neighbours (others dim to 15%). Labels show when zoomed
// in enough, and always for the first thought, the selected node and on hover. Streaming nodes pulse at
// 2 Hz. Dragging a shape pins it; double-click unpins.
import { drawShape, drawLabel, trace } from '../shapes.js';

export const GRAPH_Z = 0.2; // the graph only takes over when you are zoomed far out
const SIZE = { dots: 20, trefoil: 17, star: 16, petal: 16, diamond: 14, sparkle: 13, ring: 10, square: 8 };

export class GraphView {
  constructor(screen, canvasEl) {
    this.s = screen; this.el = canvasEl; this.ctx = canvasEl.getContext('2d');
    this.pos = new Map(); // nodeId → { x, y, vx, vy, pinned }
    this.hover = null; this.active = false; this.heat = 0; this.raf = 0; this.drag = null;
    canvasEl.addEventListener('pointerdown', e => this.down(e));
    canvasEl.addEventListener('pointermove', e => this.move(e));
    canvasEl.addEventListener('pointerup', e => this.up(e));
    canvasEl.addEventListener('pointerleave', () => { if (!this.drag) { this.hover = null; this.request(); } });
    canvasEl.addEventListener('dblclick', e => { const n = this.hit(e); if (n) { this.sync(); this.request(); } });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvasEl);
  }

  destroy() { cancelAnimationFrame(this.raf); this.raf = 0; this.ro.disconnect(); }

  resize() {
    const d = devicePixelRatio || 1, r = this.el.getBoundingClientRect();
    this.el.width = Math.round(r.width * d); this.el.height = Math.round(r.height * d);
    this.request();
  }

  setActive(on) {
    if (on === this.active) return;
    this.active = on;
    if (on) { this.sync(); this.resize(); this.request(); }
    else cancelAnimationFrame(this.raf);
  }

  // Seed new nodes at their canvas position (centre); keep existing physics positions.
  sync() {
    // The graph is the same layout as the canvas, seen from far away: every shape sits at the centre of its card, so moving a shape
    // moves the card, and a card moved in the canvas moves its shape. (No force layout rewrites positions behind your back.)
    const c = this.s.c, seen = new Set();
    for (const n of c.nodes) {
      seen.add(n.id);
      if (this.drag?.n?.id === n.id) continue; // the shape being dragged follows the pointer
      const el = this.s.els?.get(n.id), w = n.w || 320, h = el?.offsetHeight || n.h || 120;
      const x = (n.x || 0) + w / 2, y = (n.y || 0) + h / 2, p0 = this.pos.get(n.id);
      if (p0) { p0.x = x; p0.y = y; p0.vx = p0.vy = 0; } else this.pos.set(n.id, { x, y, vx: 0, vy: 0, pinned: false });
    }
    for (const id of [...this.pos.keys()]) if (!seen.has(id)) this.pos.delete(id);
    this.degree = new Map();
    for (const e of c.edges) { this.degree.set(e.from, (this.degree.get(e.from) || 0) + 1); this.degree.set(e.to, (this.degree.get(e.to) || 0) + 1); }
    this.roots = new Set(c.nodes.filter(n => !c.edges.some(e => e.to === n.id)).map(n => n.id));
    if (this.active) this.request();
  }

  kick() { this.heat = 1; this.request(); }
  request() { if (!this.active || this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; this.frame(); }); }

  look(n) { return this.s.look(n); }
  radius(id) {
    const n = this.s.node(id);
    const base = SIZE[n ? this.look(n).shape : 'ring'] || 10;
    return base + Math.min(6, Math.max(0, (this.degree.get(id) || 0) - 1));
  }

  step() {
    const nodes = this.s.c.nodes, P = this.pos;
    const list = nodes.map(n => [n.id, P.get(n.id)]).filter(([, p]) => p);
    for (let i = 0; i < list.length; i++) {
      const a = list[i][1];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j][1];
        let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
        if (d2 < 1) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = 1; }
        if (d2 > 1e7) continue;
        const f = 70000 / d2, d = Math.sqrt(d2);
        a.vx += f * dx / d; a.vy += f * dy / d; b.vx -= f * dx / d; b.vy -= f * dy / d;
      }
    }
    for (const e of this.s.c.edges) {
      const a = P.get(e.from), b = P.get(e.to);
      if (!a || !b) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - 380) * 0.02;
      a.vx += f * dx / d; a.vy += f * dy / d; b.vx -= f * dx / d; b.vy -= f * dy / d;
    }
    let moved = 0;
    for (const [, p] of list) {
      if (p.pinned) { p.vx = p.vy = 0; continue; }
      p.vx *= 0.6; p.vy *= 0.6;
      const vx = Math.max(-40, Math.min(40, p.vx * this.heat)), vy = Math.max(-40, Math.min(40, p.vy * this.heat));
      p.x += vx; p.y += vy; moved += Math.abs(vx) + Math.abs(vy);
    }
    this.heat *= 0.985;
    return moved;
  }

  toScreen(p) { const v = this.s.view; return { x: v.x + p.x * v.z, y: v.y + p.y * v.z }; }

  frame() {
    try { this.frameInner(); } catch (e) { console.error('graph view', e); this.heat = 0; } // one bad frame must not take the screen down
  }

  frameInner() {
    let moving = false;
    if (this.heat > 0.02) { const m = this.step(); moving = m > 0.3; if (!moving) this.heat = 0; }
    const streaming = this.draw();
    if (moving || streaming || this.drag) this.request();
  }

  draw() {
    const g = this.ctx, d = devicePixelRatio || 1, c = this.s.c, v = this.s.view;
    const css = getComputedStyle(this.el), tok = (k, fb) => css.getPropertyValue(k).trim() || fb;
    const edge = tok('--edge', '#c8c8c8'), edgeHot = tok('--ink-2', '#6f6f6f'), brand = tok('--brand', '#06705A');
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, this.el.width, this.el.height);
    const near = this.hover ? new Set([this.hover.id, ...c.edges.filter(e => e.from === this.hover.id || e.to === this.hover.id).flatMap(e => [e.from, e.to])]) : null;
    const dim = id => near && !near.has(id) ? 0.15 : 1;

    g.lineWidth = 1; g.lineJoin = 'miter';
    for (const e of c.edges) {
      const a = this.pos.get(e.from), b = this.pos.get(e.to);
      if (!a || !b) continue;
      const lit = !near || (near.has(e.from) && near.has(e.to) && (e.from === this.hover.id || e.to === this.hover.id));
      g.globalAlpha = lit ? 1 : 0.15;
      g.strokeStyle = lit && near ? edgeHot : edge;
      g.setLineDash(e.kind === 'lens' || e.kind === 'voice' ? [5, 4] : []);
      const pa = this.toScreen(a), pb = this.toScreen(b);
      g.beginPath();
      trace(pa.x, pa.y, pb.x, pb.y).forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
      g.stroke();
    }
    g.setLineDash([]);

    let streaming = false;
    const t = performance.now();
    for (const n of c.nodes) {
      const p = this.pos.get(n.id); if (!p) continue;
      const s = this.toScreen(p), r = this.radius(n.id), lk = this.look(n);
      g.globalAlpha = dim(n.id);
      drawShape(g, lk.shape, s.x, s.y, r, lk.color);
      
      if (n.status === 'streaming' || n.status === 'queued') {
        streaming = true;
        const k = (t % 500) / 500; // 2 Hz
        g.globalAlpha = (1 - k) * dim(n.id);
        g.strokeStyle = lk.color; g.lineWidth = 1.5;
        g.beginPath(); g.arc(s.x, s.y, r + 3 + k * 9, 0, Math.PI * 2); g.stroke();
      }
      if (this.hover?.id === n.id || this.s.sel === n.id) {
        g.globalAlpha = 1; g.strokeStyle = brand; g.lineWidth = 1.25; g.setLineDash([3, 3]);
        g.beginPath(); g.arc(s.x, s.y, r + 5, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      }
    }

    // Labels never lie on top of each other: the one pointed at and the selected one first, then the first thought; a label
    // that has no room above its shape goes under it, and one with no room at all waits until you point at it.
    const showAll = v.z / GRAPH_Z > 0.6, taken = [];
    const rank = n => (this.hover?.id === n.id ? 0 : n.id === this.s.sel ? 1 : this.roots.has(n.id) ? 2 : 3);
    g.font = '500 11.5px "Chivo", sans-serif';
    for (const n of [...c.nodes].sort((a, b) => rank(a) - rank(b))) {
      if (!(showAll || rank(n) < 3 || near?.has(n.id))) continue;
      const p = this.pos.get(n.id); if (!p) continue;
      const s = this.toScreen(p), r = this.radius(n.id), lk = this.look(n), text = label(n);
      const w = Math.min(180, g.measureText(text).width) + 16, x = s.x - w / 2;
      const free = y => !taken.some(t => x < t.x + t.w && x + w > t.x && y < t.y + 20 && y + 20 > t.y);
      const above = s.y - r - 27, under = s.y + r + 7;
      const y = free(above) ? above : free(under) ? under : rank(n) === 0 ? above : null;
      if (y == null) continue;
      taken.push({ x, y, w });
      g.globalAlpha = dim(n.id);
      const below = y === under;
      drawLabel(g, text, s.x, below ? s.y + r + 9 : s.y - r - 9, { color: lk.color, maxW: 180, below });
    }
    g.globalAlpha = 1;
    return streaming;
  }

  hit(e) {
    const r = this.el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = Infinity;
    for (const n of this.s.c.nodes) {
      const p = this.pos.get(n.id); if (!p) continue;
      const s = this.toScreen(p), d = Math.hypot(s.x - x, s.y - y);
      if (d <= this.radius(n.id) + 5 && d < bd) { best = n; bd = d; }
    }
    return best;
  }

  down(e) {
    if (e.button !== 0) return;
    const n = this.hit(e);
    this.el.setPointerCapture(e.pointerId);
    if (n) { const p = this.pos.get(n.id); this.drag = { kind: 'node', n, p, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y, moved: false }; }
    else this.drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: this.s.view.x, vy: this.s.view.y, moved: false };
    e.stopPropagation();
  }

  move(e) {
    const d = this.drag;
    if (!d) { const n = this.hit(e); if (n?.id !== this.hover?.id) { this.hover = n; this.el.style.cursor = n ? 'var(--cur-pointer)' : 'var(--cur-grab)'; this.request(); } return; }
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    if (d.kind === 'node') { d.p.x = d.ox + dx / this.s.view.z; d.p.y = d.oy + dy / this.s.view.z; this.request(); }
    else { this.s.view.x = d.vx + dx; this.s.view.y = d.vy + dy; this.s.applyView(); }
  }

  up(e) {
    const d = this.drag; this.drag = null;
    if (!d) return;
    if (d.kind === 'node' && !d.moved) this.s.diveTo(d.n);
    if (d.kind === 'node' && d.moved) this.s.moveNodeCentre(d.n, d.p.x, d.p.y); // keep the move: the card is where you left its shape
    if (d.kind === 'pan' && d.moved) this.s.saveViewSoon();
    this.request();
  }
}

function label(n) {
  const t = String(n.text || n.voiceName || n.lensName || n.type).replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();
  return t.length > 80 ? t.slice(0, 79) + '…' : t;
}
