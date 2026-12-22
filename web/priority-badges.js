// The five priority badges: Critical, High, Medium, Low, Chill. Redrawn as vectors from the design "status level" (2026-12-22).
// Every badge is a few layers: a shell that turns like a gear (pb-a), sometimes a second gear inside it that turns the other way (pb-b),
// and a core with the symbol (pb-c). Nothing here moves sideways: workbench.css only scales and rotates the layers, and the
// more urgent the level, the bigger and quicker the turn (see --rot, --sc and --dur per level there).

const BADGES = [
  { // 0 Critical: a red seven-point star behind a black diamond with two chevrons
    vb: [0, 0, 67, 63],
    body: `<g class="pb-a"><path d="M33.5 61.8L25.26 46.52L8.17 49.6L14.98 33.63L1.91 22.19L18.65 17.55L19.44 0.21L33.5 10.4L47.56 0.21L48.35 17.55L65.09 22.19L52.02 33.63L58.83 49.6L41.74 46.52Z" fill="#DF3A34" stroke="#DF3A34" stroke-width="2.6" stroke-linejoin="round"/></g>
<rect x="15.3" y="10.9" width="36.4" height="36.4" rx="6" fill="#0F100B" transform="rotate(45 33.5 29.1)"/>
<g class="pb-c"><path d="M21.9 30.2L31.9 20.4H35.3L45.3 30.2" fill="none" stroke="#FAFAFA" stroke-width="2.9" stroke-linecap="butt" stroke-linejoin="miter"/><path d="M21.9 37.4L31.9 27.6H35.3L45.3 37.4" fill="none" stroke="#FAFAFA" stroke-width="2.9" stroke-linecap="butt" stroke-linejoin="miter"/></g>` },
  { // 1 High: a violet hexagon that turns, a black disc with one chevron
    vb: [11, 66, 45, 41],
    body: `<g class="pb-a"><path d="M12.6 86.5L22.8 68.4H44.2L54.4 86.5L44.2 104.6H22.8Z" fill="#7000FF" stroke="#7000FF" stroke-width="3.2" stroke-linejoin="round"/></g>
<circle cx="33.5" cy="86.5" r="17.4" fill="#0F100B"/>
<g class="pb-c"><path d="M25.4 93L32.5 80.9H34.7L41.8 93" fill="none" stroke="#FAFAFA" stroke-width="3.2" stroke-linecap="butt" stroke-linejoin="miter"/></g>` },
  { // 2 Medium: a grey four-petal shell, a white disc with a minus
    vb: [7.5, 116, 52, 52],
    body: `<g class="pb-a"><path d="M33.5 116.6C37.5 116.6 39.5 119 41 122.5L43.5 128.4C44.5 130.7 44.8 131 47.1 132L53 134.5C56.5 136 58.9 138 58.9 142C58.9 146 56.5 148 53 149.5L47.1 152C44.8 153 44.5 153.3 43.5 155.6L41 161.5C39.5 165 37.5 167.4 33.5 167.4C29.5 167.4 27.5 165 26 161.5L23.5 155.6C22.5 153.3 22.2 153 19.9 152L14 149.5C10.5 148 8.1 146 8.1 142C8.1 138 10.5 136 14 134.5L19.9 132C22.2 131 22.5 130.7 23.5 128.4L26 122.5C27.5 119 29.5 116.6 33.5 116.6Z" fill="#DEDEDF"/></g>
<g class="pb-c"><circle cx="33.5" cy="142" r="11.3" fill="#FAFAFA"/><path d="M27 142.6Q33.7 141.4 40.6 142.6" fill="none" stroke="#000" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>` },
  { // 3 Low: a lime flower and a green one turning against each other, a white disc with a smile
    vb: [9, 177, 49, 46],
    body: `<g class="pb-a"><circle cx="33.5" cy="200" r="17" fill="#D2F58A"/><circle cx="50.9" cy="200" r="7" fill="#D2F58A"/><circle cx="42.2" cy="215.07" r="7" fill="#D2F58A"/><circle cx="24.8" cy="215.07" r="7" fill="#D2F58A"/><circle cx="16.1" cy="200" r="7" fill="#D2F58A"/><circle cx="24.8" cy="184.93" r="7" fill="#D2F58A"/><circle cx="42.2" cy="184.93" r="7" fill="#D2F58A"/></g>
<g class="pb-b"><circle cx="33.5" cy="200" r="17" fill="#9EEC70"/><circle cx="46.49" cy="207.5" r="7.2" fill="#9EEC70"/><circle cx="33.5" cy="215" r="7.2" fill="#9EEC70"/><circle cx="20.51" cy="207.5" r="7.2" fill="#9EEC70"/><circle cx="20.51" cy="192.5" r="7.2" fill="#9EEC70"/><circle cx="33.5" cy="185" r="7.2" fill="#9EEC70"/><circle cx="46.49" cy="192.5" r="7.2" fill="#9EEC70"/></g>
<g class="pb-c"><circle cx="33.5" cy="200.4" r="13.6" fill="#FAFAFA"/><path d="M27 200.2Q33.5 206.6 40.4 200.2" fill="none" stroke="#000" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></g>` },
  { // 4 Chill: a soft pink five-petal flower with a double smile
    vb: [14, 234.5, 40, 39],
    body: `<g class="pb-a"><circle cx="34" cy="254.6" r="13.5" fill="#FFCDFC"/><circle cx="34" cy="243.8" r="9.2" fill="#FFCDFC"/><circle cx="44.27" cy="251.26" r="9.2" fill="#FFCDFC"/><circle cx="40.35" cy="263.34" r="9.2" fill="#FFCDFC"/><circle cx="27.65" cy="263.34" r="9.2" fill="#FFCDFC"/><circle cx="23.73" cy="251.26" r="9.2" fill="#FFCDFC"/></g>
<g class="pb-b"><circle cx="34" cy="254.6" r="11" fill="#FFE9FD"/><circle cx="34" cy="245" r="7" fill="#FFE9FD"/><circle cx="43.13" cy="251.63" r="7" fill="#FFE9FD"/><circle cx="39.64" cy="262.37" r="7" fill="#FFE9FD"/><circle cx="28.36" cy="262.37" r="7" fill="#FFE9FD"/><circle cx="24.87" cy="251.63" r="7" fill="#FFE9FD"/></g>
<g class="pb-c"><path d="M30.2 251.6Q34.2 257 38.4 251.6" fill="none" stroke="#B89AB8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M27.6 257.8Q34 265 41 257.8" fill="none" stroke="#B89AB8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>` },
];

export const LEVEL_NAMES = ['Critical', 'High', 'Medium', 'Low', 'Chill'];

/** The badge as an inline SVG string. The size comes from CSS (--pbs is the size of one drawing unit in px). */
export function priorityBadge(level) {
  const lv = Math.max(0, Math.min(4, level | 0)), b = BADGES[lv], [x, y, w, h] = b.vb;
  return `<svg class="pb pb-${lv}" viewBox="${x} ${y} ${w} ${h}" style="--w:${w};--h:${h}" aria-hidden="true" focusable="false">${b.body}</svg>`;
}
