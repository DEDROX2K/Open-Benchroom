// Graph view, shown below 42% zoom: dots and thin links with a simple force layout.
// Root: larger, white fill. Size = base + 2 px per connection, capped at 3× base. Hover lights up a node's
// neighbours (others dim to 15%) with a purple outline. Labels above 60% graph zoom or on hover.
// Streaming nodes pulse at 2 Hz. Dragging a dot pins it; double-click unpins.
export const GRAPH_Z = 0.42;
const BASE = 6, ROOT_BASE = 10;

export class GraphView {
  constructor(screen, canvasEl) {
    this.s = screen; this.el = canvasEl; this.ctx = canvasEl.getContext('2d');
    this.pos = new Map(); // nodeId → { x, y, vx, vy, pinned }
    this.hover = null; this.active = false; this.heat = 0; this.raf = 0; this.drag = null;
    canvasEl.addEventListener('pointerdown', e => this.down(e));
    canvasEl.addEventListener('pointermove', e => this.move(e));
    canvasEl.addEventListener('pointerup', e => this.up(e));
    canvasEl.addEventListener('pointerleave', () => { if (!this.drag) { this.hover = null; this.request(); } });
    canvasEl.addEventListener('dblclick', e => { const n = this.hit(e); if (n) { const p = this.pos.get(n.id); p.pinned = false; this.kick(); } });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvasEl);
  }

  destroy() { cancelAnimationFrame(this.raf); this.ro.disconnect(); }

  resize() {
    const d = devicePixelRatio || 1, r = this.el.getBoundingClientRect();
    this.el.width = Math.round(r.width * d); this.el.height = Math.round(r.height * d);
    this.request();
  }

  setActive(on) {
    if (on === this.active) return;
    this.active = on;
    if (on) { this.sync(); this.resize(); this.kick(); }
    else cancelAnimationFrame(this.raf);
  }

  // Seed new nodes at their canvas position (centre); keep existing physics positions.
  sync() {
    const c = this.s.c, seen = new Set();
    for (const n of c.nodes) {
      seen.add(n.id);
      if (!this.pos.has(n.id)) this.pos.set(n.id, { x: n.x + n.w / 2, y: n.y + (n.h || 120) / 2, vx: 0, vy: 0, pinned: false });
    }
    for (const id of [...this.pos.keys()]) if (!seen.has(id)) this.pos.delete(id);
    this.degree = new Map();
    for (const e of c.edges) { this.degree.set(e.from, (this.degree.get(e.from) || 0) + 1); this.degree.set(e.to, (this.degree.get(e.to) || 0) + 1); }
    this.roots = new Set(c.nodes.filter(n => !c.edges.some(e => e.to === n.id)).map(n => n.id));
    if (this.active) this.kick();
  }

  kick() { this.heat = 1; this.request(); }
  request() { if (!this.active || this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; this.frame(); }); }

  radius(id) {
    const base = this.roots.has(id) ? ROOT_BASE : BASE;
    return Math.min(base * 3, base + 2 * (this.degree.get(id) || 0));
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
        const f = 40000 / d2, d = Math.sqrt(d2);
        a.vx += f * dx / d; a.vy += f * dy / d; b.vx -= f * dx / d; b.vy -= f * dy / d;
      }
    }
    for (const e of this.s.c.edges) {
      const a = P.get(e.from), b = P.get(e.to);
      if (!a || !b) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - 260) * 0.02;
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
    let moving = false;
    if (this.heat > 0.02) { const m = this.step(); moving = m > 0.3; if (!moving) this.heat = 0; }
    const streaming = this.draw();
    if (moving || streaming || this.drag) this.request();
  }

  draw() {
    const g = this.ctx, d = devicePixelRatio || 1, c = this.s.c, v = this.s.view;
    const css = getComputedStyle(this.el);
    const ink = css.getPropertyValue('--ink').trim() || '#0c0f2e', ink2 = css.getPropertyValue('--ink-2').trim() || '#4f5270';
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, this.el.width, this.el.height);
    const near = this.hover ? new Set([this.hover.id, ...c.edges.filter(e => e.from === this.hover.id || e.to === this.hover.id).flatMap(e => [e.from, e.to])]) : null;

    g.lineWidth = 1;
    for (const e of c.edges) {
      const a = this.pos.get(e.from), b = this.pos.get(e.to);
      if (!a || !b) continue;
      const lit = !near || (near.has(e.from) && near.has(e.to) && (e.from === this.hover.id || e.to === this.hover.id));
      g.globalAlpha = lit ? 1 : 0.15;
      g.strokeStyle = lit && near ? '#7c7f99' : '#a7a9bb';
      const pa = this.toScreen(a), pb = this.toScreen(b);
      g.beginPath(); g.moveTo(pa.x, pa.y); g.lineTo(pb.x, pb.y); g.stroke();
    }

    let streaming = false;
    const t = performance.now();
    for (const n of c.nodes) {
      const p = this.pos.get(n.id); if (!p) continue;
      const s = this.toScreen(p), r = this.radius(n.id), root = this.roots.has(n.id);
      g.globalAlpha = near && !near.has(n.id) ? 0.15 : 1;
      g.beginPath(); g.arc(s.x, s.y, r, 0, Math.PI * 2);
      g.fillStyle = root ? '#ffffff' : this.s.colorOf(n); g.fill();
      g.lineWidth = root ? 2 : 1.5; g.strokeStyle = root ? ink : 'rgba(255,255,255,0.9)'; g.stroke();
      if (p.pinned) { g.fillStyle = ink; g.beginPath(); g.arc(s.x, s.y, 1.8, 0, Math.PI * 2); g.fill(); }
      if (n.status === 'streaming' || n.status === 'queued') {
        streaming = true;
        const k = (t % 500) / 500; // 2 Hz
        g.globalAlpha = (1 - k) * (near && !near.has(n.id) ? 0.15 : 1);
        g.strokeStyle = this.s.colorOf(n); g.lineWidth = 2;
        g.beginPath(); g.arc(s.x, s.y, r + 2 + k * 8, 0, Math.PI * 2); g.stroke();
      }
      if (this.hover?.id === n.id) {
        g.globalAlpha = 1; g.strokeStyle = '#7c3aed'; g.lineWidth = 2.5;
        g.beginPath(); g.arc(s.x, s.y, r + 4, 0, Math.PI * 2); g.stroke();
      }
    }

    const showAll = v.z / GRAPH_Z > 0.6;
    g.textAlign = 'center'; g.font = '12px "Cascadia Mono", Consolas, monospace';
    for (const n of c.nodes) {
      if (!(showAll || near?.has(n.id))) continue;
      const p = this.pos.get(n.id); if (!p) continue;
      const s = this.toScreen(p), r = this.radius(n.id);
      g.globalAlpha = near && !near.has(n.id) ? 0.15 : 1;
      g.fillStyle = this.roots.has(n.id) ? ink : ink2;
      g.fillText(label(n), s.x, s.y + r + 15);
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
    if (!d) { const n = this.hit(e); if (n?.id !== this.hover?.id) { this.hover = n; this.el.style.cursor = n ? 'pointer' : 'grab'; this.request(); } return; }
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    if (d.kind === 'node') { d.p.x = d.ox + dx / this.s.view.z; d.p.y = d.oy + dy / this.s.view.z; d.p.pinned = true; this.kick(); }
    else { this.s.view.x = d.vx + dx; this.s.view.y = d.vy + dy; this.s.applyView(); }
  }

  up(e) {
    const d = this.drag; this.drag = null;
    if (!d) return;
    if (d.kind === 'node' && !d.moved) this.s.diveTo(d.n);
    if (d.kind === 'pan' && d.moved) this.s.saveViewSoon();
    this.request();
  }
}

function label(n) {
  const t = String(n.text || n.voiceName || n.lensName || n.type).replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();
  return t.length > 28 ? t.slice(0, 27) + '…' : t;
}
