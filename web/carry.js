// What anything looks like while it is being carried (docs/DESIGN-SYSTEM.md, "Moving things"). Everything that can be
// grabbed uses this, so it all feels the same: the thing's own boxes come along at their own sizes, the one under the hand
// stays under it, the others trail one behind the next, and each has a shadow that follows its shape.
const EASE = 'cubic-bezier(.2, .8, .2, 1)';   // the lift, trail and drop are the one smooth motion
const still = matchMedia('(prefers-reduced-motion: reduce)');
const LIFT = -3, FOLLOW = .38, STATE = ['is-sel', 'is-wave', 'is-placeholder', 'is-colph', 'cm-gap', 'is-collapsed', 'is-new', 'held'];

// A copy of one box that still looks like itself: it keeps a hollow copy of everything it sat inside (up to the host),
// so the same style rules reach it.
function copy(el, r, host, left, top) {
  const box = el.cloneNode(true);
  const from = el.matches('input, textarea') ? [el] : [...el.querySelectorAll('input, textarea')];
  const to = box.matches('input, textarea') ? [box] : [...box.querySelectorAll('input, textarea')];
  to.forEach((x, n) => { x.value = from[n].value; x.tabIndex = -1; });
  box.classList.remove(...STATE);
  box.classList.add('carry-it');
  box.removeAttribute('data-act');
  box.style.cssText += `;left:${r.left - left}px;top:${r.top - top}px;width:${r.width}px;height:${r.height}px;`;
  let out = box;
  for (let up = el.parentElement; up && up !== host && up !== document.body; up = up.parentElement) {
    const shell = up.cloneNode(false);
    for (const a of [...shell.attributes]) if (a.name === 'id' || a.name.startsWith('data-')) shell.removeAttribute(a.name);
    shell.classList.remove(...STATE);
    shell.classList.add('carry-shell');
    shell.append(out);
    out = shell;
  }
  return out;
}

/**
 * pieces: the boxes that make up the carried thing, one list for each part that moves on its own (usually one box each).
 * x, y: where the hand took hold. host: where the copy goes (the screen's own root, so its styles apply).
 * axis 'x': it only moves sideways.
 */
export function carry({ host = document.body, pieces, x, y, axis }) {
  const layer = document.createElement('div');
  layer.className = 'carry';
  const parts = pieces.map(els => els.filter(el => el.offsetWidth && el.offsetHeight)).filter(els => els.length).map(els => {
    const rs = els.map(el => el.getBoundingClientRect());
    const left = Math.min(...rs.map(r => r.left)), top = Math.min(...rs.map(r => r.top));
    const node = document.createElement('div');
    node.className = 'carry-piece';
    els.forEach((el, n) => node.append(copy(el, rs[n], host, left, top)));
    layer.append(node);
    const gap = Math.hypot(Math.max(left - x, 0, x - Math.max(...rs.map(r => r.right))), Math.max(top - y, 0, y - Math.max(...rs.map(r => r.bottom))));
    return { node, left, top, gap, u: 0, v: 0 };
  }).sort((a, b) => a.top - b.top || a.left - b.left);
  const held = parts.reduce((best, p, n) => (p.gap < parts[best].gap ? n : best), 0);
  const at = p => `translate3d(${p.left + p.u}px, ${p.top + p.v}px, 0)`;
  let du = 0, dv = LIFT, raf = 0;
  const paint = () => {
    const k = still.matches ? 1 : FOLLOW;
    const chase = (p, q) => { p.u += (q.u - p.u) * k; p.v += (q.v - p.v) * k; };
    if (parts.length) { parts[held].u = du; parts[held].v = dv; }
    for (let n = held + 1; n < parts.length; n++) chase(parts[n], parts[n - 1]);
    for (let n = held - 1; n >= 0; n--) chase(parts[n], parts[n + 1]);
    for (const p of parts) p.node.style.transform = at(p);
    raf = requestAnimationFrame(paint);
  };
  host.append(layer);
  paint();
  const remove = () => { cancelAnimationFrame(raf); layer.remove(); };
  return {
    move(cx, cy) { du = cx - x; dv = LIFT + (axis === 'x' ? 0 : cy - y); },
    /** Lands shifted by (u, v) from where it was lifted, the held part first, then goes. */
    drop(u = 0, v = 0) {
      cancelAnimationFrame(raf);
      const done = parts.map((p, n) => {
        const from = p.node.style.transform;
        p.u = u; p.v = v;
        return p.node.animate([{ transform: from }, { transform: at(p) }], { duration: 200, delay: still.matches ? 0 : Math.abs(n - held) * 24, easing: EASE, fill: 'both' }).finished;
      });
      return Promise.all(done).then(remove, remove);
    },
    remove,
  };
}
