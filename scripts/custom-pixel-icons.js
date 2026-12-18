// Icons drawn for this app because the pixelarticons versions were too thin: a close X and three dots, in the same
// pixel style (24 grid, 2-unit pixels, filled with currentColor). Each picture is text: # is one pixel.
const X = [
  '##......##',
  '###....###',
  '.###..###.',
  '..######..',
  '...####...',
  '...####...',
  '..######..',
  '.###..###.',
  '###....###',
  '##......##',
];
const MORE = [
  '###.###.###',
  '###.###.###',
  '###.###.###',
];

function svg(rows, unit = 2) {
  const w = Math.max(...rows.map(r => r.length)), h = rows.length;
  const ox = (24 - w * unit) / 2, oy = (24 - h * unit) / 2;
  const parts = [];
  rows.forEach((row, y) => {
    for (const m of row.matchAll(/#+/g)) parts.push(`M${ox + m.index * unit} ${oy + y * unit}h${m[0].length * unit}v${unit}h-${m[0].length * unit}z`);
  });
  return `<svg focusable="false" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="currentColor" viewBox="0 0 24 24"><path d="${parts.join('')}"/></svg>`;
}

export const CUSTOM = { x: svg(X), more: svg(MORE) };
