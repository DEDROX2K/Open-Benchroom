// The Benchroom face at twice the grid, for where it is shown large (user, 2026-12-27): on 7x7 the round eye was a
// square and it read as a "P". 14x14, one pixel a unit. The eye closes by filling in from above.
// traced from web/logo.svg: a domed head, a big round eye high on the right, a step at the chin and at the neck
const HEAD = [
  '...#######....', '..##########..', '.############.',
  '##############', '##############', '##############', '##############', '##############',
  '############..', '############..', '############..',
  '######........', '######........', '######........',
];
const OPEN = { 2: [8, 10], 3: [7, 11], 4: [6, 12], 5: [6, 12], 6: [7, 11], 7: [8, 10] };
const HALF = { 4: [6, 12], 5: [6, 12], 6: [7, 11], 7: [8, 10] };
const SHUT = { 5: [6, 12] };
const path = holes => HEAD.map((row, y) => {
  const on = [...row].map((c, x) => c === '#' && !(holes[y] && x >= holes[y][0] && x < holes[y][1]));
  let d = '';
  for (let x = 0; x < 14; x++) if (on[x] && !on[x - 1]) { let end = x; while (on[end]) end++; d += `M${x} ${y}H${end}V${y + 1}H${x}Z`; }
  return d;
}).join('');
export const FACE = path(OPEN);
export const FACE_BLINK = [[160, 160, 160, 160], [path(HALF), path(SHUT), path(HALF), FACE], '0 0 14 14'];
export const faceSvg = `<svg focusable="false" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 14 14" fill="currentColor"><path d="${FACE}"/></svg>`;
