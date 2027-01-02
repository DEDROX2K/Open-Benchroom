// The phone's own bars wear the colour of whatever is against them (user, 2027-01-02: they didn't match, and not always in
// the same way). The ground alone isn't enough: a game screen has a darker top bar, and a dialog lays its veil over
// everything. So the colour at the top edge of the screen is read off the page and given to `theme-color`, which Android's
// status bar (and older iPhones') takes. The gesture area needs nothing from here: the page itself is drawn under it.
const PHONE = '(max-width: 700px), (hover: none) and (pointer: coarse)';
const GAP = 200; // at most one reading this often, however much is changing

/** [r, g, b, a] of a computed colour, "rgb(…)" or "color(srgb …)"; null for anything else. */
export function parse(css) {
  const n = css.match(/[\d.]+(?:e-?\d+)?/g)?.map(Number);
  if (!n) return null;
  if (css.startsWith('rgb')) return [n[0], n[1], n[2], n[3] ?? 1];
  if (css.startsWith('color(srgb')) return [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1];
  return null;
}

/** Colours seen looking down through the page, topmost first, as the one colour they make. */
export function blend(layers, ground) {
  let r = 0, g = 0, b = 0, left = 1; // how much still shows through
  for (const [lr, lg, lb, a] of [...layers, [...ground, 1]]) {
    const k = left * a;
    r += lr * k; g += lg * k; b += lb * k; left -= k;
    if (left <= .001) break;
  }
  return '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function colourAt(x, y, ground) {
  const layers = [];
  for (const el of document.elementsFromPoint(x, y)) {
    const style = getComputedStyle(el), c = parse(style.backgroundColor);
    if (!c || !c[3]) continue;
    layers.push([c[0], c[1], c[2], c[3] * Number(style.opacity)]);
    if (layers.at(-1)[3] >= 1) break;
  }
  return blend(layers, ground);
}

/** The colour along an edge: what two of three places agree on, so one button against it doesn't decide. */
export function edgeColour(y = 1) {
  const ground = parse(getComputedStyle(document.body).backgroundColor) || [237, 237, 239, 1];
  const seen = [3, innerWidth / 2, innerWidth - 4].map(x => colourAt(x, y, ground.slice(0, 3)));
  return seen[1] === seen[2] ? seen[1] : seen[0];
}

export function installSystemBars() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta || !matchMedia(PHONE).matches) return;
  let waiting = 0;
  const read = () => {
    waiting = 0;
    const colour = edgeColour();
    if (meta.content !== colour) meta.content = colour;
  };
  const soon = () => { waiting ||= setTimeout(read, GAP); };
  new MutationObserver(soon).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] });
  for (const name of ['animationend', 'transitionend']) document.addEventListener(name, soon, true);
  for (const name of ['hashchange', 'resize', 'benchroom:theme', 'load']) addEventListener(name, soon);
  soon();
}
