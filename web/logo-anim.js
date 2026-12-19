// The Open Benchroom logo as code: five people round a table. Each person is a body and a head; the heads nod and the
// arms sway a little, so the logo can be alive (on the sign-in page, on hover in the bar) and can also be drawn frame by
// frame into a canvas (the ASCII picture on the sign-in page). Shapes are the ones in the logo file; nothing else is invented.
const S = 2.77405, BLUE = '#000DC0';
// bodies: fill path, outline path, and the point they pivot on (their feet)
export const BODIES = [
  { id: 'a', fill: 'M92.2236 61.7988H119.271L148.9 113.119H124.805H108.161H79.0469L92.2236 61.7988Z', line: 'M108.161 113.119H79.0469L92.2236 61.7988H119.271L148.9 113.119H124.805M108.161 113.119V72.895L114.403 69.4275L124.805 113.119M108.161 113.119H124.805', pivot: [112, 113] },
  { id: 'b', fill: 'M59.8527 61.7988H86.8997V83.604L88.4289 82.6492L94.3025 88.1748L86.8997 95.435V113.119H68.8687H56.6936L51.3047 93.7004L59.8527 61.7988Z', line: 'M68.8687 113.119H56.6936L51.3047 93.7004L59.8527 61.7988H86.8997V83.604M68.8687 113.119H86.8997V95.435M86.8997 83.604L88.4289 82.6492L94.3025 88.1748L86.8997 95.435L68.8687 113.119M86.8997 83.604L72.8036 93.7004L67.2555 89.5393', pivot: [70, 113] },
  { id: 'c', fill: 'M210.812 92.3137L202.264 60.4121H186.54L184.346 79.4837L179.897 80.524L180.298 111.732H193.248H205.424L210.812 92.3137Z', line: 'M193.248 111.732H205.424L210.812 92.3137L202.264 60.4121H186.54L184.346 79.4837M184.346 79.4837L179.897 80.524L180.298 111.732H193.248M193.248 111.732L179.897 80.524M196.942 95.7813L186.54 79.137L184.346 79.4837', pivot: [195, 112] },
];
export const TABLE = { d: 'M42.2344 103.594H259.127L259.126 153.452H42.2352L42.2344 103.594Z' };
export const LATE = [ // drawn after the table
  { id: 'd', fill: 'M211.501 80.9789L223.375 60.4121H235.874L248.965 70.1213L245.04 83.9915V103.41H239.544L238.562 106.877L229.373 103.41H201.959L206.39 91.0461L197.289 88.6075L200.148 77.9371L211.501 80.9789Z', line: 'M239.544 103.41L238.562 106.877L229.373 103.41L211.5 96.7601L214.375 86.032L231.627 91.6202L233.708 86.032M239.544 103.41L245.04 83.9915L248.965 70.1213L235.874 60.4121H223.375L211.501 80.9789L200.148 77.9371L197.289 88.6075L206.39 91.0461L201.959 103.41H229.373M245.04 83.9915V103.41H239.544', pivot: [225, 104] },
  { id: 'e', fill: 'M125.508 89.54L134.524 76.3633H164.691L171.626 86.0725L188.617 101.33L175.788 107.571L170.586 102.37H125.508L111.637 108.958L101.234 101.33L125.508 89.54Z', line: 'M170.586 102.37L175.788 107.571L188.617 101.33L171.626 86.0725L164.691 76.3633H134.524L125.508 89.54L101.234 101.33L111.637 108.958L125.508 102.37L134.524 98.5557M125.508 102.37H170.586M170.586 102.37L164.691 96.4752', pivot: [145, 102], arms: true },
];
export const HEADS = [ // [id, x, y]; r is the same for all
  ['b', 75.5775, 52.7839], ['a', 103.32, 54.1706], ['c', 189.312, 54.1706], ['d', 228.156, 54.1706], ['e', 147.702, 62.4928],
];
export const HEAD_R = 13.1767;
export const VIEW = { x: 38, y: 38, w: 225, h: 118 };

/** The logo as an SVG string. Figures are white with blue outlines (the outline matches the blue behind it). */
export function logoSvg({ height = 24, live = false, fill = '#fff', line = BLUE } = {}) {
  const body = b => `<g class="lg-b lg-${b.id}" style="transform-origin:${b.pivot[0]}px ${b.pivot[1]}px"><path d="${b.fill}" fill="${fill}"/><path d="${b.line}" fill="none" stroke="${line}" stroke-width="${S}"/></g>`;
  const head = ([id, x, y]) => `<circle class="lg-h lg-h${id}" cx="${x}" cy="${y}" r="${HEAD_R}" fill="${fill}" stroke="${line}" stroke-width="${S}" style="transform-origin:${x}px ${y + HEAD_R}px"/>`;
  const w = Math.round(height * VIEW.w / VIEW.h);
  return `<svg class="lg${live ? ' live' : ''}" xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}" width="${w}" height="${height}" aria-hidden="true">`
    + BODIES.map(body).join('')
    + `<path d="${TABLE.d}" fill="${fill}" stroke="${line}" stroke-width="${S}"/>`
    + LATE.map(body).join('') + HEADS.map(head).join('') + '</svg>';
}

/** Where each part is at time t (seconds): the same motion the CSS animation shows, for the canvas version. */
export function pose(t) {
  const p = { a: 0.0, b: 1.7, c: 3.1, d: 4.4, e: 2.4 };
  const out = { body: {}, head: {} };
  for (const k of Object.keys(p)) {
    out.head[k] = { dy: Math.sin(t * 2.2 + p[k]) * 2.4, rot: Math.sin(t * 1.3 + p[k]) * 0.07 };
    out.body[k] = { rot: Math.sin(t * 1.6 + p[k]) * 0.018, dx: 0, dy: 0 };
  }
  out.body.e = { rot: Math.sin(t * 2.6) * 0.035, dx: Math.sin(t * 2.6) * 3.2, dy: Math.sin(t * 5.2) * 0.8 };
  return out;
}

/** Draw one frame of the logo into a 2d canvas context, white figures with black outlines on black (for sampling). */
export function drawFrame(ctx, scale, t) {
  const P = pose(t), all = [...BODIES, ...LATE];
  const paths = Object.fromEntries(all.map(b => [b.id, { fill: new Path2D(b.fill), line: new Path2D(b.line), pivot: b.pivot }]));
  ctx.save(); ctx.scale(scale, scale); ctx.translate(-VIEW.x, -VIEW.y);
  ctx.fillStyle = '#000'; ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
  ctx.lineWidth = S; ctx.lineJoin = 'round';
  const body = id => {
    const b = paths[id], m = P.body[id];
    ctx.save(); ctx.translate(b.pivot[0] + m.dx, b.pivot[1] + m.dy); ctx.rotate(m.rot); ctx.translate(-b.pivot[0], -b.pivot[1]);
    ctx.fillStyle = '#fff'; ctx.fill(b.fill); ctx.strokeStyle = '#000'; ctx.stroke(b.line); ctx.restore();
  };
  for (const b of BODIES) body(b.id);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; const tb = new Path2D(TABLE.d); ctx.fill(tb); ctx.stroke(tb);
  for (const b of LATE) body(b.id);
  for (const [id, x, y] of HEADS) {
    const m = P.head[id];
    ctx.save(); ctx.translate(x, y + HEAD_R + m.dy); ctx.rotate(m.rot); ctx.translate(-x, -(y + HEAD_R));
    ctx.beginPath(); ctx.arc(x, y, HEAD_R, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); ctx.restore();
  }
  ctx.restore();
}
