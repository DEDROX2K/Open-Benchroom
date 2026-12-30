// Motion bench: the guide's dialogue shapes the user liked (G2, G3, G4), each spawning in whole frames, and the
// background that wraps text (Y16). Nothing here is in the app yet.
import { h } from './ui.js';
import { logoSvg } from './logo-anim.js';
import { textTag } from './text-tag.js';

// a thing born from its middle: a dot, a line, the whole of it
const OPEN = ['inset(48% 48% round 4px)', 'inset(46% 0 round 4px)', 'none'];
/** Frame `i` of something born at frame `from`. */
const born = (el, i, from) => {
  el.style.visibility = i < from ? 'hidden' : 'visible';
  el.style.clipPath = i < from ? 'none' : OPEN[Math.min(i - from, 2)];
};
const head = px => { const el = h('span.gd-head', { 'aria-hidden': 'true' }); el.innerHTML = logoSvg({ height: px }); return el; };
/** The head coming up, in three steps. */
const rise = (el, i, from) => { el.firstChild.style.transform = `translateY(${[100, 55, 18, 0][Math.min(Math.max(i - from, 0), 3)]}%)`; };
const next = () => h('button.gd-next', { type: 'button' }, 'Next');
/** The first `count` words of the line, said so far. */
const said = (tag, line, count) => { const t = line.split(' ').slice(0, Math.max(count, 0)).join(' '); if (tag.text.textContent !== t) tag.text.textContent = t; tag.style.visibility = t ? 'visible' : 'hidden'; };
/** A line whose words can land one at a time without moving each other. */
const words = line => { const all = line.split(' ').map(w => h('span', w)); return [h('span.gd-say', all.flatMap(w => [w, ' '])), all]; };
const land = (all, i, from) => all.forEach((w, k) => { w.style.visibility = i >= from + k ? 'visible' : 'hidden'; });

function scene(st) {
  const veil = h('div.gd-veil'), lit = h('div.gd-lit', 'Create a new file');
  st.append(veil, lit);
  return i => { veil.style.opacity = [0.4, 0.75, 1][Math.min(i, 2)]; lit.style.visibility = i < 1 ? 'hidden' : 'visible'; };
}

export function guideDemos({ run }) {
  const G2 = st => {
    const line = 'Make a plan, a task list or a board from here.';
    const back = scene(st), face = head(44), tag = textTag(), go = next();
    tag.classList.add('gd-say');
    st.append(h('div.gd-at.gd-g2', face, h('div.gd-col', tag, go)));
    const n = line.split(' ').length;
    return () => run(st, n + 8, i => { back(i); face.style.visibility = i < 1 ? 'hidden' : 'visible'; rise(face, i, 1); said(tag, line, i - 3); born(go, i, n + 4); });
  };
  const G3 = st => {
    const back = scene(st), face = head(24), go = next();
    const [say, all] = words('Make one from here.');
    const card = h('div.gd-card', say, go);
    const root = h('div.gd-at.gd-g3', card);
    root.insertAdjacentHTML('afterbegin', '<svg class="gd-point" width="20" height="12" shape-rendering="crispEdges" aria-hidden="true"><path d="M8 0h4v4h4v4h4v4H0V8h4V4h4z"/></svg>');
    const point = root.firstChild;
    root.append(face); st.append(root);
    return () => run(st, 12, i => {
      back(i);
      point.style.visibility = i < 2 ? 'hidden' : 'visible';
      born(card, i, 3); born(face, i, 5);
      land(all, i, 6);
      born(go, i, 9);
    });
  };
  const G4 = st => {
    const back = scene(st), face = head(48), go = next();
    const [say, all] = words('Make a plan or a board from here.');
    const strip = h('div.gd-at.gd-g4', face, say, go);
    st.append(strip);
    const n = all.length;
    return () => run(st, n + 11, i => {
      back(i);
      strip.style.visibility = i < 2 ? 'hidden' : 'visible';
      strip.style.transform = `translateY(${[100, 100, 100, 50, 0][Math.min(i, 4)]}%)`;
      born(face, i, 5); rise(face, i, 6);
      land(all, i, 8);
      born(go, i, n + 8);
    });
  };
  return [
    ['G2', 'Words only, for telling short texts', G2],
    ['G3', 'Tag on the thing, for quick ones', G3],
    ['G4', 'Bottom strip, the head in its own box', G4],
  ];
}

/** Y16: the background follows the words, as a selected file name's does. */
export function wrappedDemo({ run, mid }) {
  return st => {
    const lines = ['Screenshot of the launch plan 2026', 'You can type in me and the shape follows the words'];
    const tags = lines.map((line, i) => {
      const tag = textTag(line);
      tag.classList.add('gd-name');
      if (i) tag.classList.add('left');
      tag.style.maxWidth = i ? '224px' : '180px';
      tag.text.setAttribute('contenteditable', 'plaintext-only');
      tag.text.setAttribute('spellcheck', 'false');
      tag.text.setAttribute('aria-label', 'Name');
      return tag;
    });
    mid(st, ...tags);
    return () => run(st, Math.max(...lines.map(l => l.split(' ').length)) + 1, i => tags.forEach((tag, k) => said(tag, lines[k], i)), 2);
  };
}
