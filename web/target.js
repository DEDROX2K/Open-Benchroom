// Drawings the designed screens share: the long arrow, and the mark.
export const ARROW = '<svg class="si-arrow" viewBox="0 0 172 117" aria-hidden="true"><path d="M56 9L9 58.5L56 108M12 58.5H164" fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 58.5L46 20V97Z" fill="currentColor"/></svg>';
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
