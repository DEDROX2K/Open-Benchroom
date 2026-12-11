// Minimap (bottom right, 180×120): every node as a small block, the visible area as a frame.
// Click or drag on it to move the view there.
const W = 180, H = 120, PAD = 8;

export class Minimap {
  constructor(screen, el) {
    this.s = screen; this.el = el;
    const d = devicePixelRatio || 1;
    el.width = W * d; el.height = H * d;
    this.g = el.getContext('2d');
    this.map = null;
    let dragging = false;
    const go = e => {
      if (!this.map) return;
      const r = el.getBoundingClientRect(), m = this.map;
      const wx = (e.clientX - r.left - m.ox) / m.k, wy = (e.clientY - r.top - m.oy) / m.k;
      this.s.centerOn(wx, wy);
    };
    el.addEventListener('pointerdown', e => { dragging = true; el.setPointerCapture(e.pointerId); go(e); e.stopPropagation(); });
    el.addEventListener('pointermove', e => { if (dragging) go(e); });
    el.addEventListener('pointerup', () => { dragging = false; this.s.saveViewSoon(); });
  }

  draw() {
    const g = this.g, d = devicePixelRatio || 1, s = this.s, c = s.c, v = s.view;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, W, H);
    const sw = s.stage.clientWidth, sh = s.stage.clientHeight;
    const vis = { x0: -v.x / v.z, y0: -v.y / v.z, x1: (sw - v.x) / v.z, y1: (sh - v.y) / v.z };
    let x0 = vis.x0, y0 = vis.y0, x1 = vis.x1, y1 = vis.y1;
    for (const n of c.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + n.w); y1 = Math.max(y1, n.y + (n.h || 120)); }
    for (const f of c.frames) { x0 = Math.min(x0, f.x); y0 = Math.min(y0, f.y); x1 = Math.max(x1, f.x + f.w); y1 = Math.max(y1, f.y + f.h); }
    const k = Math.min((W - PAD * 2) / (x1 - x0 || 1), (H - PAD * 2) / (y1 - y0 || 1));
    const ox = PAD - x0 * k + ((W - PAD * 2) - (x1 - x0) * k) / 2, oy = PAD - y0 * k + ((H - PAD * 2) - (y1 - y0) * k) / 2;
    this.map = { k, ox, oy };
    const css = getComputedStyle(document.documentElement), tok = (n, fb) => css.getPropertyValue(n).trim() || fb;
    const accent = tok('--accent', '#2563eb');
    for (const f of c.frames) { g.strokeStyle = tok('--line-2', '#dcdce0'); g.lineWidth = 1; g.strokeRect(ox + f.x * k, oy + f.y * k, f.w * k, f.h * k); }
    for (const n of c.nodes) {
      g.fillStyle = n.id === s.sel ? accent : s.colorOf(n);
      g.globalAlpha = n.id === s.sel ? 1 : 0.8;
      g.fillRect(ox + n.x * k, oy + n.y * k, Math.max(2, n.w * k), Math.max(2, (n.h || 120) * k));
    }
    g.globalAlpha = 1;
    g.strokeStyle = tok('--ink-2', '#6b6b73'); g.lineWidth = 1.5;
    g.strokeRect(ox + vis.x0 * k, oy + vis.y0 * k, (vis.x1 - vis.x0) * k, (vis.y1 - vis.y0) * k);
  }
}
