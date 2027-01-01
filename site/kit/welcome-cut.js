// The welcome cut (user's four frames, 2027-01-01): the screen you are on shrinks into the middle with a black square in
// each corner, carries on up into a grey band, lime blocks slide in from both sides around "Welcome to ...", and the new
// screen opens from the middle. It is the website's way in (site/kit/ holds the copy; test/site-sound.test.js) and the
// switch between Benchroom and Compass. Whole 80ms frames, nothing tweened. Styles in welcome-cut.css.
import { h } from './ui.js';
import { BEAT, still } from './game.js';

// the faint drawing behind the words: long rounded runs, each turning back into the next
const DRAWING = `<svg viewBox="0 0 800 280" preserveAspectRatio="none" aria-hidden="true"><path fill="none" vector-effect="non-scaling-stroke" stroke-width="12" stroke-linejoin="round" d="M90 10H8Q0 10 0 20T8 30H792Q800 30 800 40T792 50H8Q0 50 0 60T8 70H792Q800 70 800 80T792 90H8Q0 90 0 100T8 110H680Q692 110 692 120T704 130H792Q800 130 800 140T792 150H8Q0 150 0 160T8 170H792Q800 170 800 180T792 190H8Q0 190 0 200T8 210H792Q800 210 800 220T792 230H8Q0 230 0 240T8 250H90M800 250V278M800 30V2"/></svg>`;

/** The middle of the cut: the drawing, the four blocks and the words. `slide(p)` puts the blocks p of the way in. */
export function welcomeStage(name) {
  const blocks = ['tl', 'tr', 'bl', 'br'].map(at => h(`i.wc-block.${at}`));
  const word = h('p.wc-word', name);
  const art = h('div.wc-drawing', { html: DRAWING });
  const el = h('div.wc-stage', art, blocks, h('div.wc-middle', word));
  const slide = p => {
    el.style.visibility = p > 0 ? '' : 'hidden';
    blocks.forEach((b, i) => { b.style.translate = `${(i % 2 ? 1 : -1) * Math.round((1 - p) * 100)}% 0`; });
    word.style.visibility = p >= .6 ? '' : 'hidden';
    art.style.visibility = p >= 1 ? '' : 'hidden';
  };
  slide(0);
  return { el, slide };
}

// frame by frame: how big the old picture is (1 the whole screen, 0 in the band), how far the blocks are in, and how
// much of the new screen is open
const OLD = [.66, .36, 0];
const IN = [.25, .65, 1];
const HOLD = 6; // frames the words are up
const OPENED = [38, 18, 0]; // per cent still shut at each side

let running = false;

/** Make the `change` behind the cut. Where the browser can't hold a picture of the screen, it is simply made. */
export function welcomeCut(change, { name }) {
  if (running || still() || !document.startViewTransition || document.hidden) return change();
  running = true;
  const root = document.documentElement;
  const stage = welcomeStage(name);
  const marks = [0, 1, 2, 3].map(i => h(`i.wc-mark.m${i}`));
  // the top band is in two halves, leaving room between them for the small picture
  const bands = [h('i.wc-band.l'), h('i.wc-band.r'), h('i.wc-band.b')];
  const el = h('div.wc', { 'aria-hidden': 'true' }, bands, stage.el, marks);
  const sheet = h('style', { 'data-theme-own': '' }); // it holds no colours
  el.style.setProperty('--wc-ratio', String(innerWidth / innerHeight));
  const done = () => { el.remove(); sheet.remove(); root.classList.remove('wc-switching'); running = false; };
  const band = () => bands.forEach(b => { b.style.visibility = ''; });
  root.classList.add('wc-switching');
  bands.forEach(b => { b.style.visibility = 'hidden'; });

  const transition = document.startViewTransition(() => {
    const made = change();
    document.body.append(el); // only in the new picture, so it is drawn live
    // a screen that has to fetch is waited for a moment only: the window holds still until then
    return made?.then ? Promise.race([made, new Promise(r => setTimeout(r, 600))]) : undefined;
  });
  transition.ready.then(() => {
    const tall = bands[2].offsetHeight || 48, small = tall / innerHeight;
    const frames = [];
    for (const p of OLD) frames.push({ o: p, slide: 0, shut: 50 });
    for (const p of IN) frames.push({ o: 0, slide: p, shut: 50 });
    for (let i = 0; i < HOLD; i++) frames.push({ o: 0, slide: 1, shut: 50 });
    for (const p of [...IN].reverse().slice(1)) frames.push({ o: null, slide: p, shut: 50 });
    for (const s of OPENED) frames.push({ o: null, slide: 0, shut: s });
    // an animation that does nothing keeps the pictures up while the frames are drawn
    root.animate([{ visibility: 'visible' }, { visibility: 'visible' }], { duration: BEAT * frames.length, pseudoElement: '::view-transition-new(root)' });
    document.head.append(sheet);
    let i = 0;
    (function draw() {
      const f = frames[i];
      let old = 'opacity:0';
      if (f.o !== null) {
        const size = f.o || small, up = f.o ? 0 : -(innerHeight - tall) / 2;
        old = `transform:translateY(${up}px) scale(${size})`;
      }
      const open = f.shut < 50 ? `clip-path:inset(${f.shut}% ${f.shut}% round 4px)` : 'opacity:0';
      sheet.textContent = `html.wc-switching::view-transition-old(root){${old}}html.wc-switching::view-transition-new(root){${open}}`;
      stage.slide(f.slide);
      // once the new screen opens, the band and squares are gone
      if (i === 2) band();
      el.classList.toggle('opening', f.shut < 50);
      el.classList.toggle('banded', i >= 2);
      if (++i < frames.length && running) setTimeout(draw, BEAT);
    })();
  }).catch(() => {});
  transition.finished.then(done, done);
}
