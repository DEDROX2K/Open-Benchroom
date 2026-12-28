// The two screens before the trait calibration (user's designs, 2026-12-25): the body in the middle, a note wired to a
// place on it. The first says why; Next brings the rest, the face-down promise and "Indulge". Styles in compass.css (.ci-).
import { h, icon } from '../ui.js';
import { game, late, show, away, still } from '../game.js';
import { ARROW } from '../target.js';

const W = 704, H = 1995; // body.png
// where each square sits on body.png, and its colour
const SPOTS = { why: [345, 219, '#DF3A34'], how: [594, 478, '#E6E22E'], what: [347, 992, '#3A7FD5'], more: [110, 480, '#00CC0E'] };

/** `onExit()` leaves Calibration; `onStart()` goes on to the statements. Returns { el, leave(), destroy() }. */
export function calibrationIntro({ onExit, onStart }) {
  const g = game(), { beat, alive } = g;
  let step = 1, turn = 0, ready = false, wired = [];

  const spots = Object.fromEntries(Object.entries(SPOTS).map(([key, [x, y, colour]]) =>
    [key, late(h('i.ci-spot', { style: `left:${x / W * 100}%;top:${y / H * 100}%;background:${colour}` }))]));
  const figure = late(h('img.ci-figure', { src: new URL('./body.png', import.meta.url).href, alt: '', width: W, height: H }));
  const body = h('div.ci-body', { 'aria-hidden': 'true' }, h('div.ci-man', figure, Object.values(spots)));
  const wires = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  wires.setAttribute('class', 'ci-wires'); wires.setAttribute('aria-hidden', 'true');

  const texts = [];
  const words = (tag, text) => { const el = g.say(tag, text); texts.push(el); return el; };
  const card = (key, name, ...kids) => late(h(`div.ci-card.${key}`, name ? h('h3', name) : null, kids));
  const name = late(h('div.ci-name', 'Know your temperament.'));
  const why = card('why', 'Why', words('p', 'Widely researched psychology questionnaire that scores where you sit on five broad personality spectrums rather than putting you into rigid “types”.'));
  const what = card('what', 'What', words('p', 'Sixty statements across five traits, each trait built from six narrower facets. A self-report, not a diagnosis.'));
  const how = card('how', 'How', words('p', 'Go with your first reaction, not who you would like to be. Keys 1 to 7 work, or tap. It is long on purpose: 15 to 20 minutes, in five stops of twelve. Stop after any of them and pick it up later.'));
  const backed = card('more', null, words('p', 'It’s backed by decades of cross-cultural research and captures degrees of a trait, which usually fits real people better than binary labels.'));
  const time = late(h('div.ci-time', h('i', { 'aria-hidden': 'true' }), 'Will take about 10 mins'));
  const more = h('div.ci-more', backed, time);

  const button = (cls, label, run, extra = {}) => late(h(`button.${cls}`, { type: 'button', on: { click: run }, ...extra }, label));
  const arrow = () => h('span.ci-arrow', { html: ARROW });
  const exit = button('ci-back', [arrow(), h('span', 'Exit')], () => onExit());
  const next = button('ci-go', [h('span', 'Next'), arrow()], () => forward());
  const nav = h('div.ci-nav', exit, next);

  const box = h('span.ci-box', { 'aria-hidden': 'true' });
  const check = button('ci-check', [box, h('span', 'My Phone is face down - in another room')], () => tick(!ready), { role: 'checkbox', 'aria-checked': 'false' });
  const prev = button('ci-back', arrow(), () => backward(), { 'aria-label': 'Back' });
  const indulge = button('ci-go', [h('span', 'Indulge'), arrow()], () => leave(onStart), { disabled: true });
  const bar = h('div.ci-bar', check, h('div.ci-nav', prev, indulge));
  function tick(on) {
    ready = on;
    check.setAttribute('aria-checked', String(on));
    box.innerHTML = on ? icon('check', 16) : '';
    indulge.disabled = !on;
  }

  const note = h('div.ci-note', '// Do not optimize your answers. react.');
  document.body.append(note); // over the top bar, which this screen's own stacking can't reach
  g.onEnd(() => note.remove());
  const el = h('div.ci', body, wires, h('div.ci-left', name, why, nav), what, how, more, bar);

  /** The line from a note to its square. Numbers are the design's, 2000 wide. */
  const PATHS = {
    why: (r, s, u) => `M${r.right} ${r.cy} H${r.right + 75 * u} L${r.right + 162 * u} ${s.cy} H${s.cx}`,
    how: (r, s, u) => `M${r.left} ${r.top + 145 * u} H${r.left - 45 * u} L${r.left - 65 * u} ${s.cy} H${s.cx}`,
    what: (r, s, u) => `M${r.right} ${r.cy} H${r.right + 80 * u} L${s.cx} ${s.cy}`,
    more: (r, s, u) => `M${r.left} ${r.cy} H${r.left - 27 * u} L${s.cx + 126 * u} ${s.cy + 81 * u} H${s.cx + 54 * u} L${s.cx} ${s.cy + 52 * u} V${s.cy}`,
  };
  const anchors = { why: name, how, what, more: backed };
  // narrower than the design (compass.css): one column, so each line goes out to a side and down it to its note
  const SIDES = { why: ['right', 8], how: ['right', 3], what: ['left', 8], more: ['left', 3] };
  const narrow = matchMedia('(max-width: 1100px)');
  /** Where something sits in the scrolled column, whatever it is being scaled by as it arrives. */
  const place = node => { let x = 0, y = 0; for (let n = node; n && n !== el; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; } return { x, y }; };
  function edge(key) {
    const [side, inset] = SIDES[key], note = anchors[key], a = place(note), b = place(spots[key]);
    const lane = side === 'left' ? inset : el.clientWidth - inset;
    return `M${b.x} ${b.y} H${lane} V${a.y + 24} H${side === 'left' ? a.x : a.x + note.offsetWidth}`;
  }
  function draw() {
    if (!el.isConnected || !el.offsetWidth) return;
    wires.style.height = narrow.matches ? '0' : '';
    if (narrow.matches) wires.style.height = `${el.scrollHeight}px`;
    const o = el.getBoundingClientRect(), u = o.width / 2000;
    const at = e => { const b = e.getBoundingClientRect(), left = b.left - o.left, top = b.top - o.top; return { left, top, right: left + b.width, cx: left + b.width / 2, cy: top + b.height / 2 }; };
    for (const key of wired) {
      let line = wires.querySelector(`[data-key="${key}"]`);
      if (!line) {
        line = wires.appendChild(document.createElementNS(wires.namespaceURI, 'path'));
        line.dataset.key = key;
        line.setAttribute('pathLength', '1');
        line.setAttribute('stroke', SPOTS[key][2]);
      }
      line.setAttribute('d', narrow.matches ? edge(key) : PATHS[key](at(anchors[key]), at(spots[key]), u));
    }
  }
  const watcher = new ResizeObserver(draw);
  [el, why, how, what, backed].forEach(e => watcher.observe(e));
  g.onEnd(() => watcher.disconnect());

  async function form(text) { if (still()) return [...text.children].forEach(show); await text.enter(); }
  /** One note arrives: its square, its line, the card, then the words. */
  async function bring(key, parts, text, mine) {
    show(spots[key]); await beat(); if (mine !== turn || !alive()) return;
    parts.forEach(show); wired.push(key); draw(); await beat(2); if (mine !== turn || !alive()) return;
    form(text);
  }

  async function first() {
    const mine = ++turn;
    show(figure); await beat(3); if (mine !== turn || !alive()) return;
    for (const spot of Object.values(spots)) { show(spot); await beat(); }
    await bring('why', [name, why], texts[0], mine); if (mine !== turn || !alive()) return;
    await beat(2); show(exit); show(next); g.showOff(nav);
  }
  async function forward() {
    if (step === 2) return;
    step = 2;
    const mine = ++turn;
    [...texts[0].children].forEach(show);
    const undo = await away([['shrink', [exit, next]]]);
    if (mine !== turn || !alive()) return;
    late(exit); late(next); undo();
    el.classList.add('second');
    await bring('how', [how], texts[2], mine); if (mine !== turn) return;
    await beat(3); await bring('what', [what], texts[1], mine); if (mine !== turn) return;
    await beat(3); await bring('more', [backed, time], texts[3], mine); if (mine !== turn || !alive()) return;
    await beat(3); show(check); show(prev); show(indulge); g.showOff(bar);
  }
  async function backward() {
    step = 1;
    const mine = ++turn, gone = [how, what, backed, time, check, prev, indulge], lines = () => wired.filter(k => k !== 'why').map(k => wires.querySelector(`[data-key="${k}"]`));
    const undo = await away([['wipe', lines()], ['wipe', gone]]);
    if (mine !== turn || !alive()) return;
    lines().forEach(l => l?.remove()); wired = ['why'];
    gone.forEach(late); undo();
    texts.slice(1).forEach(t => [...t.children].forEach(late));
    el.classList.remove('second');
    show(exit); show(next);
  }

  async function leave(then) {
    ++turn;
    el.style.pointerEvents = 'none';
    await away([['wipe', figure], ['shrink', Object.values(spots)], ['wipe', [name, why, what, how, backed, time, wires]], ['shrink', [check, prev, indulge]]]);
    if (alive()) then?.();
  }

  first();
  return { el, leave: () => leave(), destroy() { g.destroy(); el.remove(); } };
}
