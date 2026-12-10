// Open Benchroom — radial placement + force layout.
// Positions: n.x = centre x, n.y = top y (so cards grow downward while streaming).
// Roots and pinned nodes never move; everything else is pulled toward its parent,
// pushed away from everything else, and never allowed to overlap.
'use strict';

const LINK_PAD = 70, COLLIDE_PAD = 30;
const sim = { alpha: 0, running: false, frames: 0 };

const nodeRadius = r => 0.5 * Math.hypot(r.w, r.h) * 0.78;
const centerOf = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const movable = n => !!n.parent && !n.pinned && !n._held;

function reheat(a = 0.4) {
  sim.alpha = Math.max(sim.alpha, a);
  sim.frames = 0;
  if (!sim.running) { sim.running = true; requestAnimationFrame(simStep); }
}

// ---------- placement: where should new children of `p` go? ----------
const DEG = Math.PI / 180;
function angleOf(from, to) { return Math.atan2(to.y - from.y, to.x - from.x); }
function angDist(a, b) { let d = Math.abs(a - b) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; }

function slotAngles(p, count) {
  const pc = centerOf(rectOf(p));
  const gp = p.parent && byId(p.parent);
  const occupied = childrenOf(p.id).map(c => angleOf(pc, centerOf(rectOf(c))));
  if (gp) occupied.push(angleOf(pc, centerOf(rectOf(gp)))); // don't grow back toward the parent

  // A fresh root: spread evenly, Against on the left and Beyond on the right.
  if (!gp && !childrenOf(p.id).length) {
    const even = Array.from({ length: count }, (_, i) => Math.PI + i * 2 * Math.PI / count);
    if (count > 2) { const right = even.reduce((b, a) => angDist(a, 0) < angDist(b, 0) ? a : b); even.splice(even.indexOf(right), 1); even.splice(1, 0, right); }
    return even;
  }

  // Otherwise: an arc pointing away from the grandparent (or the full circle for a root).
  const base = gp ? angleOf(centerOf(rectOf(gp)), pc) : -Math.PI / 2;
  const arc = gp ? 160 * DEG : 2 * Math.PI;
  const steps = gp ? 17 : 36;
  const cands = Array.from({ length: steps }, (_, i) => gp ? base - arc / 2 + i * arc / (steps - 1) : base + i * arc / steps);
  const out = [];
  for (let k = 0; k < count; k++) {
    let best = cands[0], bestScore = -Infinity;
    for (const c of cands) {
      const near = occupied.length ? Math.min(...occupied.map(o => angDist(o, c))) : Math.PI;
      const score = near - angDist(c, base) * 0.15; // prefer space, then pointing outward
      if (score > bestScore) { bestScore = score; best = c; }
    }
    out.push(best); occupied.push(best);
  }
  return out;
}

function placeAt(p, angle, w, h) {
  const pr = rectOf(p), pc = centerOf(pr);
  const L = nodeRadius(pr) + nodeRadius({ w, h }) + LINK_PAD;
  return { x: pc.x + Math.cos(angle) * L, y: pc.y + Math.sin(angle) * L - h / 2 };
}

// ---------- the simulation ----------
function simStep() {
  if (!page || !page.nodes.length) { sim.running = false; return; }
  const ns = page.nodes, a = sim.alpha;
  const R = new Map(ns.map(n => [n.id, rectOf(n)]));
  for (const n of ns) { n._vx = n._vx || 0; n._vy = n._vy || 0; }

  // Springs: each node wants to sit at a comfortable distance from its parent.
  for (const n of ns) {
    const p = n.parent && byId(n.parent); if (!p) continue;
    const pr = R.get(p.id), nr = R.get(n.id), pc = centerOf(pr), nc = centerOf(nr);
    const dx = nc.x - pc.x, dy = nc.y - pc.y, d = Math.hypot(dx, dy) || 1;
    const f = (d - (nodeRadius(pr) + nodeRadius(nr) + LINK_PAD)) / d * 0.07 * a;
    const mn = movable(n), mp = movable(p);
    if (mn) { const s = mp ? 0.65 : 1; n._vx -= dx * f * s; n._vy -= dy * f * s; }
    if (mp) { const s = mn ? 0.35 : 1; p._vx += dx * f * s; p._vy += dy * f * s; }
  }

  // Repulsion: everything gently pushes everything else apart.
  for (let i = 0; i < ns.length; i++) {
    const A = ns[i], ca = centerOf(R.get(A.id));
    for (let j = i + 1; j < ns.length; j++) {
      const B = ns[j], cb = centerOf(R.get(B.id));
      const dx = cb.x - ca.x, dy = cb.y - ca.y, d2 = dx * dx + dy * dy;
      if (d2 > 2400 * 2400) continue;
      const d = Math.sqrt(d2) || 1, f = 320000 * a / Math.max(d2, 3600);
      const ux = dx / d * f, uy = dy / d * f;
      if (movable(A)) { A._vx -= ux; A._vy -= uy; }
      if (movable(B)) { B._vx += ux; B._vy += uy; }
    }
  }

  // Integrate.
  let moving = 0;
  for (const n of ns) {
    if (!movable(n)) { n._vx = n._vy = 0; continue; }
    n._vx *= 0.6; n._vy *= 0.6;
    const sp = Math.hypot(n._vx, n._vy); if (sp > 40) { n._vx *= 40 / sp; n._vy *= 40 / sp; }
    n.x += n._vx; n.y += n._vy;
    if (sp > 0.15) moving++;
    const r = R.get(n.id); r.x = n.x - r.w / 2; r.y = n.y;
  }

  // Collisions: hard, not cooled — cards must never overlap.
  let overlaps = 0;
  for (let i = 0; i < ns.length; i++) {
    const A = ns[i], ra = R.get(A.id);
    for (let j = i + 1; j < ns.length; j++) {
      const B = ns[j], rb = R.get(B.id);
      const ox = Math.min(ra.x + ra.w, rb.x + rb.w) - Math.max(ra.x, rb.x) + COLLIDE_PAD;
      const oy = Math.min(ra.y + ra.h, rb.y + rb.h) - Math.max(ra.y, rb.y) + COLLIDE_PAD;
      if (ox <= 0 || oy <= 0) continue;
      const ma = movable(A), mb = movable(B);
      if (!ma && !mb) continue;
      overlaps++;
      const ca = centerOf(ra), cb = centerOf(rb);
      const share = ma && mb ? 0.5 : 1, k = 0.5;
      if (ox < oy) {
        const s = Math.sign(cb.x - ca.x) || 1, m = ox * k * share;
        if (ma) { A.x -= s * m; ra.x -= s * m; }
        if (mb) { B.x += s * m; rb.x += s * m; }
      } else {
        const s = Math.sign(cb.y - ca.y) || 1, m = oy * k * share;
        if (ma) { A.y -= s * m; ra.y -= s * m; }
        if (mb) { B.y += s * m; rb.y += s * m; }
      }
    }
  }

  layoutChanged();
  sim.alpha *= 0.975;
  if (streams.size) sim.alpha = Math.max(sim.alpha, 0.04);
  sim.frames++;
  const settled = sim.alpha < 0.012 && !moving && !overlaps;
  if (settled || sim.frames > 2400) { sim.running = false; sim.alpha = 0; scheduleSave(); return; }
  requestAnimationFrame(simStep);
}
