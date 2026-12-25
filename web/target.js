// The mark that sits on a place on the body: rings of rounded squares, a star, a dashed circle. Styled as .tc-target.
const STAR = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 46 : 88;
  return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`;
}).join(' ');
export const TARGET = `<svg viewBox="-130 -130 260 260" aria-hidden="true">
  <circle class="tc-orbit" r="118" />
  ${[[190, 72], [140, 46], [100, 28], [70, 16], [52, 10], [36, 6]].map(([s, r], i) => `<rect class="tc-ring" style="animation-delay:${(5 - i) * 160}ms" x="${-s / 2}" y="${-s / 2}" width="${s}" height="${s}" rx="${r}" />`).join('')}
  <polygon class="tc-burst" points="${STAR}" />
</svg>`;
