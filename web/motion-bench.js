// The motion bench (/motion-bench.html): the animations the user picked (2026-12-30), and the app's own components, each
// under a code, so "F1 goes on the task you just added" says exactly what to build. When the user places one, write
// where in PLACED; when it is built into the app, say so there too. Codes are never reused or renumbered.
import './press.js';
import { h, icon, toast, menu, dropdown } from './ui.js';
import { installTheme, theme, setTheme } from './theme.js';
import { installSound, play as sound } from './sound.js';
import { installMoments } from './moments.js';
import { installIconLife } from './icon-life.js';
import { confirmDialog } from './dialog.js';
import { unfoldRow, unfold } from './unfold.js';
import { createMonth } from './calendar-view.js';
import { priorityBadge, LEVEL_NAMES } from './priority-badges.js';
import { colorPicker } from './colorpicker.js';
import { folderSvg, fileSvg } from './folder-art.js';
import { game, screenHead } from './game.js';
import { passing } from './loading.js';
import { textTag } from './text-tag.js';
import { pieLoader } from './pie-loader.js';
import { typer } from './typer.js';
import { installTooltips } from './tooltip.js';
import { mailboxSvg, frames } from './folder-art.js';
import { micro } from './motion-bench-micro.js';
import { guideDemos, wrappedDemo } from './motion-bench-guide.js';

// code -> where it goes in the app
const PLACED = {
  A19: 'Loading (not used on a screen yet)',
  S4: 'Every star: Home rows, the left panel and board cards (web/pop-squares.js)',
  ...Object.fromEntries(['T1', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12'].map(c => [c, 'Benchroom to Compass, and to and from Notes, Quotes and Settings, taking turns (web/switch-motion.js)'])),
  H1: 'Compass home: the cards and tiles you go in by, faint (web/focus.js)',
};

// code -> the sound it makes when you replay it, one a press (web/sound.js; hear them all on /sound-bench.html).
// The app's components sound by themselves, as they do in the app.
const IDEA = {};
const SOUND = {
  F1: 'select', F2: 'tick', F4: 'check', F5: 'expand', F6: 'drop',
  T1: 'expand', T4: 'shutter', T5: 'swipe',
  T6: 'select', T7: 'shutter', T8: 'swipe', T9: 'expand', T10: 'receive', T11: 'expand', T12: 'swipe',
  Y2: 'receive', Y7: 'receive', Y8: 'receive', Y9: 'receive', Y10: 'receive', Y11: 'receive', Y12: 'receive', Y13: 'receive', Y14: 'receive', Y15: 'receive', Y16: 'receive',
  G2: 'expand', G3: 'expand', G4: 'expand',
  A9: 'expand', A18: 'notify',
};

applyOnce();
function applyOnce() { installTheme(); installSound({ on() {} }); installMoments(); installIconLife(); installTooltips(); }

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let MS = 80;

/* Every demo is a list of whole frames: frame(i) for i = 0..n-1. Nothing is tweened. */
function run(st, n, frame, every = 1) {
  clearTimeout(st.t);
  if (calm) return frame(n - 1);
  let i = 0;
  (function step() { frame(i); if (++i < n) st.t = setTimeout(step, MS * every); })();
}
const box = (st, css) => { const d = h('div.mb-abs', { style: css }); st.append(d); return d; };
const rect = (el, x, y, w, ht) => Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${ht}px` });
const at = (st, el) => { const a = el.getBoundingClientRect(), b = st.getBoundingClientRect(); return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height }; };
const mid = (st, ...kids) => { const m = h('div.mb-mid', ...kids); st.append(m); return m; };

/* ---------- focus ---------- */
const tiles = st => st.append(h('div.mb-mid', h('div', { style: 'display:grid;grid-template-columns:repeat(3,64px);gap:12px' }, Array.from({ length: 6 }, () => h('div.mb-tile')))));
const spot = st => at(st, st.querySelectorAll('.mb-tile')[4]);
/** Zoom rectangles from one box to another: three outlines chasing each other, the last one stays on the target. */
function zoom(st, outlines, from, to, done, step) {
  run(st, 8, i => {
    // what is changing changes now, in step with the leading rectangle, never after the lines have landed
    const p0 = Math.min(i / 5, 1), lead = (a, b) => a + (b - a) * p0;
    step?.(p0, { x: lead(from.x, to.x), y: lead(from.y, to.y), w: lead(from.w, to.w), h: lead(from.h, to.h) });
    outlines.forEach((e, k) => {
      const p = (i - k) / 5;
      e.style.visibility = p < 0 || p > 1 ? 'hidden' : 'visible';
      const mix = (a, b) => a + (b - a) * p;
      rect(e, mix(from.x, to.x), mix(from.y, to.y), mix(from.w, to.w), mix(from.h, to.h));
    });
    if (i === 7) { outlines[0].style.visibility = 'visible'; rect(outlines[0], to.x, to.y, to.w, to.h); done?.(); }
  });
}
const outlines = st => [0, 1, 2].map(() => box(st, 'border:2px solid var(--mb-ink);border-radius:4px;z-index:3;visibility:hidden'));

const FOCUS = [
  ['F1', 'Corner brackets close in', st => {
    tiles(st);
    const c = [0, 1, 2, 3].map(k => box(st, `width:12px;height:12px;border:0 solid var(--mb-ink);border-width:${k < 2 ? 3 : 0}px ${k % 2 ? 3 : 0}px ${k > 1 ? 3 : 0}px ${k % 2 ? 0 : 3}px`));
    return () => { const s = spot(st); run(st, 5, i => { const g = [48, 30, 16, 4, 6][i]; c.forEach((e, k) => { e.style.left = `${k % 2 ? s.x + s.w + g - 12 : s.x - g}px`; e.style.top = `${k > 1 ? s.y + s.h + g - 12 : s.y - g}px`; }); }); };
  }],
  ['F2', 'Marching ants', st => {
    tiles(st); const e = box(st, '');
    return () => {
      const s = spot(st); rect(e, s.x - 6, s.y - 6, s.w + 12, s.h + 12);
      run(st, 24, i => {
        const o = i * 4 % 16, dash = d => `repeating-linear-gradient(${d}deg,var(--mb-ink) 0 8px,transparent 8px 16px)`;
        e.style.background = `${dash(90)} ${o}px top/200% 2px no-repeat,${dash(90)} ${-o}px bottom/200% 2px no-repeat,${dash(0)} left ${-o}px/2px 200% no-repeat,${dash(0)} right ${o}px/2px 200% no-repeat`;
      }, 2);
    };
  }],
  ['F4', 'Crosshair finds it', st => {
    tiles(st);
    const x = box(st, 'top:0;bottom:0;width:2px;background:#E03C34'), y = box(st, 'left:0;right:0;height:2px;background:#E03C34'), o = box(st, 'border:2px solid #E03C34;border-radius:4px');
    return () => { const s = spot(st), cx = s.x + s.w / 2, cy = s.y + s.h / 2; run(st, 7, i => { const p = [0, .3, .55, .75, .9, 1, 1][i]; x.style.left = `${cx * p}px`; y.style.top = `${cy * p}px`; o.style.visibility = i > 4 ? 'visible' : 'hidden'; rect(o, s.x - 4, s.y - 4, s.w + 8, s.h + 8); }); };
  }],
  ['F5', 'Zoom rectangles', st => {
    tiles(st); const r = outlines(st);
    return () => { const s = spot(st); zoom(st, r, { x: 4, y: 4, w: st.clientWidth - 8, h: st.clientHeight - 8 }, { x: s.x - 4, y: s.y - 4, w: s.w + 8, h: s.h + 8 }); };
  }],
  ['F6', 'Pixel arrow knocks', st => {
    tiles(st);
    const e = box(st, 'width:32px;height:28px;color:var(--mb-ink)');
    e.innerHTML = '<svg width="32" height="28" viewBox="0 0 8 7" shape-rendering="crispEdges" fill="currentColor"><path d="M3 0h1v2h4v3H4v2H3V6H2V5H1V4H0V3h1V2h1V1h1z"/></svg>';
    return () => { const s = spot(st); run(st, 7, i => { e.style.left = `${s.x + s.w + [44, 28, 8, 18, 8, 18, 10][i]}px`; e.style.top = `${s.y + 8}px`; }, 2); };
  }],
];

/* ---------- transitions: one press goes to Compass, the next comes back ---------- */
function screens(st) {
  const a = h('div.mb-scr', h('strong', 'Benchroom'), Array.from({ length: 5 }, () => h('i')));
  const b = h('div.mb-scr.b', h('strong', 'Compass'), h('div', Array.from({ length: 4 }, () => h('i'))));
  b.style.visibility = 'hidden'; st.append(a, b);
  return [a, b];
}
function swap(draw) {
  return st => {
    const [a, b] = screens(st);
    return () => {
      const back = st.back; st.back = !back;
      a.style.cssText = ''; b.style.cssText = '';
      for (const el of [...a.querySelectorAll('*'), ...b.querySelectorAll('*')]) el.removeAttribute('style');
      const from = back ? b : a, to = back ? a : b;
      from.style.zIndex = 1; to.style.zIndex = 2; to.style.visibility = 'hidden';
      draw({ st, from, to, back });
    };
  };
}
/** A clip that shows only what is inside `r` (in the stage's own pixels). */
const clipTo = (st, r) => `inset(${r.y}px ${st.clientWidth - r.x - r.w}px ${st.clientHeight - r.y - r.h}px ${r.x}px round 4px)`;
/** A thing growing into its place while rectangles fly to it: `p` is how far the leading one has got. */
const born = (el, p) => { el.style.visibility = p < .4 ? 'hidden' : 'visible'; el.style.clipPath = p < 1 ? `inset(${(1 - p) * 50}% ${(1 - p) * 30}% round 4px)` : 'none'; };
const whole = st => ({ x: 0, y: 0, w: st.clientWidth, h: st.clientHeight });
const dot = st => ({ x: st.clientWidth - 72, y: 8, w: 64, h: 28 }); // where a button would be

const TRANSITIONS = [
  ['T1', 'Zoom rectangles open it (with F5)', st => {
    const [a, b] = screens(st);
    const button = h('button.ds-btn.sm.mb-go', { type: 'button' }, 'Compass');
    const r = outlines(st);
    st.append(button);
    const play = () => {
      const back = st.back; st.back = !back;
      const small = at(st, button), full = { x: 2, y: 2, w: st.clientWidth - 4, h: st.clientHeight - 4 };
      // Compass is whatever is inside the leading rectangle: it opens out of the button, and folds back into it
      button.textContent = back ? 'Compass' : 'Benchroom';
      b.style.zIndex = 2;
      zoom(st, r, back ? full : small, back ? small : full, () => {
        r.forEach(e => { e.style.visibility = 'hidden'; });
        b.style.clipPath = 'none'; b.style.visibility = back ? 'hidden' : 'visible';
      }, (p, box) => { b.style.visibility = 'visible'; b.style.clipPath = clipTo(st, box); });
    };
    button.addEventListener('click', () => { sound(SOUND.T1); play(); });
    return play;
  }],
  ['T4', 'Venetian blinds', swap(({ st, to }) => run(st, 5, i => {
    const w = [4, 9, 16, 23, 28][i];
    to.style.visibility = 'visible';
    to.style.maskImage = i === 4 ? 'none' : `repeating-linear-gradient(#000 0 ${w}px,transparent ${w}px 28px)`;
  }))],
  ['T5', 'Lift between floors', swap(({ st, from, to, back }) => run(st, 7, i => {
    const p = [0, 8, 30, 62, 88, 104, 100][i], way = back ? -1 : 1; // down to Compass, up on the way back
    to.style.visibility = 'visible';
    from.style.transform = `translateY(${-p * way}%)`;
    to.style.transform = `translateY(${(100 - p) * way}%)`;
  }))],
  ['T6', 'Brackets take the button and stretch (F1 + F5)', st => {
    const marks = [0, 1, 2, 3].map(k => box(st, `width:16px;height:16px;z-index:3;visibility:hidden;border:0 solid var(--mb-ink);border-width:${k < 2 ? 3 : 0}px ${k % 2 ? 3 : 0}px ${k > 1 ? 3 : 0}px ${k % 2 ? 0 : 3}px`));
    return swap(({ to }) => {
      const a = dot(st), z = whole(st);
      run(st, 8, i => {
        const p = [0, 0, .08, .25, .55, .82, 1, 1][i], mix = (m, n) => m + (n - m) * p;
        const r = { x: mix(a.x, z.x), y: mix(a.y, z.y), w: mix(a.w, z.w), h: mix(a.h, z.h) };
        to.style.visibility = i < 2 ? 'hidden' : 'visible';
        to.style.clipPath = i === 7 ? 'none' : clipTo(st, r);
        const out = i === 0 ? 10 : 0;
        marks.forEach((m, k) => {
          m.style.visibility = i === 7 ? 'hidden' : 'visible';
          m.style.left = `${k % 2 ? r.x + r.w - 16 + out : r.x - out}px`;
          m.style.top = `${k > 1 ? r.y + r.h - 16 + out : r.y - out}px`;
        });
      });
    })(st);
  }],
  ['T7', 'Blinds inside the rectangles (T1 + T4)', st => {
    const lines = outlines(st);
    return swap(({ to }) => {
      zoom(st, lines, dot(st), whole(st), () => { lines.forEach(e => { e.style.visibility = 'hidden'; }); to.style.clipPath = 'none'; to.style.maskImage = 'none'; }, (p, r) => {
        const slat = [3, 7, 12, 18, 24, 28][Math.round(p * 5)];
        to.style.visibility = 'visible'; to.style.clipPath = clipTo(st, r);
        to.style.maskImage = `repeating-linear-gradient(#000 0 ${slat}px,transparent ${slat}px 28px)`;
      });
    })(st);
  }],
  ['T8', 'The lift, with ants on its edge (T5 + F2)', st => {
    const edge = box(st, 'z-index:3;visibility:hidden;height:2px;left:0;right:0');
    return swap(({ from, to, back }) => run(st, 9, i => {
      const p = [0, 6, 20, 42, 66, 86, 102, 99, 100][i], way = back ? -1 : 1;
      to.style.visibility = 'visible';
      from.style.transform = `translateY(${-p * way}%)`;
      to.style.transform = `translateY(${(100 - p) * way}%)`;
      edge.style.visibility = i === 8 ? 'hidden' : 'visible';
      edge.style.top = `${(back ? p : 100 - p) / 100 * st.clientHeight}px`;
      edge.style.background = `repeating-linear-gradient(90deg,var(--mb-ink) 0 8px,transparent 8px 16px) ${i * 4 % 16}px 0`;
    }))(st);
  }],
  ['T9', 'A line, then it opens', st => {
    const rules = [0, 1].map(() => box(st, 'left:0;right:0;height:2px;z-index:3;visibility:hidden;background:var(--mb-ink)'));
    return swap(({ to }) => run(st, 8, i => {
      const wide = [46, 30, 8, 0, 0, 0, 0, 0][i], tall = [49, 49, 49, 40, 26, 12, 3, 0][i], H = st.clientHeight;
      to.style.visibility = 'visible';
      to.style.clipPath = i === 7 ? 'none' : `inset(${tall}% ${wide}% round 4px)`;
      rules.forEach((e, k) => {
        e.style.visibility = i === 7 ? 'hidden' : 'visible';
        e.style.top = `${k ? H * (1 - tall / 100) : H * tall / 100 - 2}px`;
        e.style.left = e.style.right = `${wide}%`;
      });
    }))(st);
  }],
  ['T10', 'The old rows leave as the new ones land', swap(({ st, from, to }) => {
    const leaving = [...from.querySelectorAll('strong, i')], coming = [...to.querySelectorAll('strong, i')];
    to.style.background = 'transparent';
    from.style.zIndex = 2; to.style.zIndex = 3;
    run(st, Math.max(leaving.length, coming.length) + 3, i => {
      to.style.visibility = 'visible';
      if (i > 1) { from.style.visibility = 'hidden'; to.style.background = ''; }
      leaving.forEach((e, k) => { e.style.visibility = i > k ? 'hidden' : 'visible'; });
      coming.forEach((e, k) => born(e, Math.min(Math.max(i - k - 1, 0) / 2, 1)));
    });
  })],
  ['T11', 'Each tile flies out of the button', st => {
    const lines = outlines(st);
    return swap(({ to }) => {
      const tiles = [...to.querySelectorAll('i')];
      to.style.visibility = 'visible'; to.style.clipPath = clipTo(st, dot(st));
      tiles.forEach(t => { t.style.visibility = 'hidden'; });
      // the ground opens with the first tile, then the others follow it one after another
      const next = k => {
        if (k === tiles.length) return lines.forEach(e => { e.style.visibility = 'hidden'; });
        zoom(st, lines, dot(st), at(st, tiles[k]), () => next(k + 1), (p, r) => {
          if (!k) to.style.clipPath = p < 1 ? clipTo(st, { x: dot(st).x * (1 - p), y: dot(st).y * (1 - p), w: dot(st).w + (st.clientWidth - dot(st).w) * p, h: dot(st).h + (st.clientHeight - dot(st).h) * p }) : 'none';
          born(tiles[k], p);
        });
      };
      next(0);
    })(st);
  }],
  ['T12', 'Doors part, brackets find what is behind', st => {
    const marks = [0, 1, 2, 3].map(k => box(st, `width:16px;height:16px;z-index:3;visibility:hidden;border:0 solid var(--mb-ink);border-width:${k < 2 ? 3 : 0}px ${k % 2 ? 3 : 0}px ${k > 1 ? 3 : 0}px ${k % 2 ? 0 : 3}px`));
    return swap(({ from, to }) => {
      // two copies of the old screen, one for each door, over the new one
      const doors = [0, 1].map(k => { const d = from.cloneNode(true); d.style.cssText = `z-index:2;visibility:visible;clip-path:inset(0 ${k ? 0 : 50}% 0 ${k ? 50 : 0}%)`; st.append(d); return d; });
      from.style.visibility = 'hidden'; to.style.visibility = 'visible';
      run(st, 7, i => {
        const p = [0, 4, 14, 28, 42, 50, 50][i];
        doors.forEach((d, k) => { d.style.transform = `translateX(${k ? p : -p}%)`; });
        const gap = [40, 30, 22, 16, 10, 5, 5][i];
        marks.forEach((m, k) => {
          m.style.visibility = i === 6 || i < 2 ? 'hidden' : 'visible';
          m.style.left = `${k % 2 ? st.clientWidth - 16 - gap : gap}px`;
          m.style.top = `${k > 1 ? st.clientHeight - 16 - gap : gap}px`;
        });
        if (i === 6) doors.forEach(d => d.remove());
      });
    })(st);
  }],
];

/* ---------- typing: a word lands as a block ---------- */
const LINE = 'You finished three things today. One is still waiting.';
const WORDS = LINE.split(' ');
/** Each frame says how every word looks: '' plain, 'gone' not there yet, or a class. */
function typing(frames, look, every = 2) {
  return st => {
    const words = WORDS.map(w => h('span', w));
    st.append(h('div.mb-paper', { 'aria-label': LINE }, words.flatMap(w => [w, ' '])));
    return () => run(st, frames, i => words.forEach((w, k) => {
      const l = i === frames - 1 ? '' : look(k, i);
      w.className = l === 'gone' ? 'mb-ghost' : l;
    }), every);
  };
}
const after = (k, i) => i - k; // how many frames ago word k arrived
const n = WORDS.length;
const SHUFFLED = [4, 0, 7, 2, 8, 5, 1, 9, 3, 6]; // a fixed order, so it replays the same

const TYPING = [
  ['Y2', 'Word lands as a block', typing(n + 1, (k, i) => after(k, i) < 0 ? 'gone' : after(k, i) === 0 ? 'mb-ink' : '')],
  ['Y7', 'Green block with the writing square (the app\'s replies today)', st => {
    const p = h('div.mb-paper'); st.append(p);
    let t = null;
    return () => { t?.stop(); p.textContent = ''; t = typer(p, s => s); t.finish(LINE); };
  }],
  ['Y8', 'All blocks first, then they open in order', typing(n + 4, (k, i) => i < 3 ? (k <= i * 4 ? 'mb-blank' : 'gone') : i - 3 < k ? 'mb-blank' : '', 1.5)],
  ['Y9', 'Blank, black, then read', typing(n + 2, (k, i) => after(k, i) < 0 ? 'gone' : after(k, i) === 0 ? 'mb-blank' : after(k, i) === 1 ? 'mb-ink' : '')],
  ['Y10', 'A trail: black, grey, plain', typing(n + 2, (k, i) => after(k, i) < 0 ? 'gone' : after(k, i) === 0 ? 'mb-ink' : after(k, i) === 1 ? 'mb-grey' : '')],
  ['Y11', 'Two or three words as one block', typing(5, (k, i) => { const g = [0, 0, 1, 1, 1, 2, 2, 3, 3, 3][k]; return g > i ? 'gone' : g === i ? 'mb-ink' : ''; }, 3)],
  ['Y12', 'Blocks land out of order', typing(n + 1, (k, i) => { const d = i - SHUFFLED[k]; return d < 0 ? 'gone' : d === 0 ? 'mb-ink' : ''; })],
  ['Y13', 'The next block waits in line', typing(n + 1, (k, i) => after(k, i) < -1 ? 'gone' : after(k, i) === -1 ? 'mb-blank' : after(k, i) === 0 ? 'mb-ink' : '')],
  ['Y14', 'A sentence lands, then turns to words', typing(5, (k, i) => { const s = k < 5 ? 0 : 1, d = i - s * 2; return d < 0 ? 'gone' : d === 0 ? 'mb-blank' : d === 1 ? 'mb-ink' : ''; }, 3)],
  ['Y15', 'Only the words that matter land green', typing(n + 1, (k, i) => after(k, i) < 0 ? 'gone' : after(k, i) === 0 ? 'mb-ink' : [2, 3, 8, 9].includes(k) ? 'mb-green' : '')],
];

/* ---------- the app's own components: the real code, so what is here is what the app has ---------- */
const button = (cls, label, run) => h(`button.ds-btn${cls}`, { type: 'button', ...(run ? { on: { click: run } } : {}) }, label);
const check = (type, on, label, name) => h('label.mb-line', h('input', { type, ...(on ? { checked: true } : {}), ...(name ? { name } : {}) }), label);
const still = () => () => {}; // nothing to replay: it answers the pointer

const APP = [
  ['A1', 'Buttons', 'web/ds.css', st => { mid(st, h('div.mb-line', button('.primary', 'Primary'), button('', 'Default'), button('.outline', 'Outline')), h('div.mb-line', button('.ghost', 'Ghost'), button('.sm', 'Small'), button('.lg', 'Large'))); return still(); }],
  ['A2', 'Checkbox and radio', 'web/ds.css, web/moments.js', st => { mid(st, check('checkbox', false, 'Tick me'), check('checkbox', true, 'Done'), check('radio', true, 'This week', 'mb-r'), check('radio', false, 'Later', 'mb-r')); return still(); }],
  ['A3', 'Task row and title bar', 'web/ds.css (tk-)', st => {
    mid(st, h('div.mb-wide',
      h('div.tk-bar', h('h3.tk-title', 'Today'), h('div.tk-long', '2 left')),
      h('div.tk-row', h('button.tk-cell', { type: 'button', 'aria-label': 'Open', html: icon('check', 14) }), h('button.tk-name', { type: 'button' }, h('span.tk-text', 'Send the notes')), h('span.tk-gap'), h('span.tk-date', '30 Dec'))));
    return still();
  }],
  ['A4', 'A button opens into rows', 'web/unfold.js', st => {
    const rows = [['New page', '#55CDDA'], ['New task list', '#FFAC2F'], ['New board', '#D98BC9'], ['New plan', '#57DB87']].map(([label, colour]) => unfoldRow({ label, colour, run: () => toast(`${label} picked`) }));
    const list = unfold(rows);
    mid(st, h('div', { style: 'width:200px;display:flex;flex-direction:column;gap:4px' }, rows));
    return () => (list.isOpen ? list.close() : list.open());
  }],
  ['A5', 'Menu and dropdown', 'web/ui.js', st => {
    const more = button('', 'More', () => menu(more, [{ label: 'Rename', icon: 'edit', run() {} }, { label: 'Copy', icon: 'copy', run() {} }, '-', { label: 'Delete', icon: 'trash', danger: true, run() {} }]));
    mid(st, more, dropdown({ value: 'w', options: [{ value: 'd', label: 'Day' }, { value: 'w', label: 'Week' }, { value: 'm', label: 'Month' }] }));
    return still();
  }],
  ['A6', 'Message and question', 'web/ui.js, web/dialog.js', st => {
    mid(st, button('', 'Show a message', () => toast('Saved')), button('', 'Ask first', () => confirmDialog({ title: 'Delete this page?', message: 'It goes to the bin.', confirm: 'Delete', danger: true })));
    return still();
  }],
  ['A7', 'Month', 'web/calendar-view.js', st => {
    st.classList.add('tall');
    let picked = '';
    const month = createMonth({ marks: () => ({ tag: picked }), onPick: d => { picked = d; month.paint(); } });
    mid(st, month.el);
    return still();
  }],
  ['A8', 'Priority badges', 'web/priority-badges.js', st => { mid(st, h('div.mb-line', LEVEL_NAMES.map((name, i) => h('span.pb-host', { title: name, html: priorityBadge(i) }))), h('span', LEVEL_NAMES.join(' · '))); return still(); }],
  ['A9', 'Screen head and squares', 'web/game.js', st => {
    st.classList.add('tall');
    st.closest('.mb-card').classList.add('mb-full'); // across the whole bench
    const g = game(), squares = g.squares({ width: Math.min(900, st.clientWidth - 32) });
    mid(st, h('div.mb-wide', screenHead('Today')), squares.el);
    return () => squares.pattern().then(() => squares.fill());
  }],
  ['A10', 'Loading', 'web/loading.js', st => {
    const room = h('div.mb-load'); st.append(room);
    return () => passing(room, () => new Promise(done => setTimeout(done, 1800)));
  }],
  ['A11', 'Folders and files', 'web/folder-art.js', st => {
    // press one: a folder opening, a sheet of paper (docs/SOUNDS.md)
    const art = (name, label, html) => h('button.btn.ghost', { type: 'button', 'aria-label': label, style: 'height:auto;padding:4px', html, on: { click: () => sound(name) } });
    mid(st, h('div.mb-line', art('refresh', 'Yellow folder', folderSvg({ colour: 'yellow' })), art('refresh', 'Pink folder', folderSvg({ colour: 'pink', open: 2 }))), h('div.mb-line', ['page', 'workbench', 'canvas', 'plan'].map(kind => art('swipe', kind, fileSvg({ kind, cell: 2 })))));
    return still();
  }],
  ['A12', 'Colour picker', 'web/colorpicker.js', st => { st.classList.add('tall'); const p = colorPicker({ value: '#AEF25F' }); mid(st, p.el || p); return still(); }],
  ['A13', 'On and off', 'web/settings.js', st => {
    const flip = (label, on) => {
      const b = h('button.tk-block.set-toggle', { type: 'button', role: 'switch', 'aria-label': label });
      const paint = v => { b.setAttribute('aria-checked', String(v)); b.textContent = v ? 'On' : 'Off'; };
      b.addEventListener('click', () => paint(b.getAttribute('aria-checked') !== 'true'));
      paint(on);
      return h('div.tk-row.set-row', h('span.tk-name', h('span.tk-text', label)), h('span.tk-gap'), b);
    };
    mid(st, h('div.mb-wide', flip('Dark mode', false), flip('Sound', true)));
    return still();
  }],
  ['A14', 'One of a few', 'web/calendar-view.js, web/chrome.js', st => {
    const group = (cls, labels, paint) => {
      const all = labels.map((label, i) => h(cls, { type: 'button', on: { click: () => pick(i) } }, label));
      const pick = n => all.forEach((b, i) => { b.setAttribute('aria-pressed', String(i === n)); paint?.(b, i === n); });
      pick(0);
      return all;
    };
    mid(st,
      h('div.kal', { style: 'display:contents' }, h('div.kal-tabs', group('button.kal-tab', ['Day', 'Week', 'Month'], (b, on) => b.classList.toggle('on', on)))),
      h('div.nv-views', { style: 'width:220px' }, group('button.nv-view', ['Recent', 'Folders'])),
      h('div.cal-seg', group('button.btn.sm', ['Never', 'Daily', 'Weekly'], (b, on) => b.classList.toggle('on', on))));
    return still();
  }],
  ['A15', 'Stays pressed', 'web/suggest.js (Pages)', st => {
    const b = h('button.btn.sm.sg-toggle', { type: 'button', 'aria-pressed': 'false', on: { click: () => b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')) } },
      h('span', { html: icon('suggest', 14) }), h('span', 'Suggest'), h('i.sg-led'));
    mid(st, h('div.mb-host', h('div.screen.doc', h('div.pg-bar', b))));
    return still();
  }],
  ['A16', 'Hover hint', 'web/tooltip.js', st => { mid(st, h('button.ds-btn', { type: 'button', title: 'The app\'s own bubble, never the browser\'s', 'aria-label': 'Hint', html: icon('help', 16) })); return still(); }],
  ['A17', 'Field and slider', 'web/ds.css', st => { mid(st, h('input.tk-input', { type: 'text', placeholder: 'Find a file', 'aria-label': 'Find a file' }), h('input', { type: 'range', min: 0, max: 10, value: 6, 'aria-label': 'Volume' })); return still(); }],
  ['A18', 'Mailbox', 'web/folder-art.js', st => {
    const bell = h('span', { html: mailboxSvg({ flag: 2, cell: 4 }) }); mid(st, bell);
    return () => frames(bell, [0, 1, 2].map(flag => mailboxSvg({ flag, cell: 4 })), 160);
  }],
  ['A19', 'Loading: the turning line', 'web/pie-loader.js · pieLoader(size)', st => { mid(st, pieLoader(96), pieLoader(48), pieLoader(24)); return still(); }],
  ['A20', 'Words on a background', 'web/text-tag.js · textTag(words)', st => { mid(st, h('div', { style: 'width:220px' }, textTag('A hint or a message wraps each line of its words.'))); return still(); }],
  ['A21', 'Selected: marching ants', 'web/ds.css · .march', st => { mid(st, h('div.mb-chip.mb-row.march', 'Chosen card'), h('div.mb-chip.mb-row', 'Not chosen')); return still(); }],
  ['A22', 'Background wall', 'web/wall.css · .bg-wall', st => { mid(st, h('div.bg-wall', { style: 'width:100%;background:#D9D9D9', 'aria-hidden': 'true' })); st.closest('.mb-card').classList.add('mb-full'); st.classList.add('tall'); return still(); }],
];

const { HOVER, CHANGE, SWITCH } = micro({ run, box, rect, at, mid, zoom, outlines, hoverSound: () => document.getElementById('hover').getAttribute('aria-pressed') === 'true' });
// an idea: its sound is its own (it plays it itself), and it says where it could go until the user places it
const ideas = list => list.map(([code, name, idea, noise, make]) => { IDEA[code] = [idea, noise]; return [code, name, make]; });

const GUIDE = guideDemos({ run });
TYPING.push(['Y16', 'Background wraps the words, line by line (type in it)', wrappedDemo({ run, mid })]);

const SHELVES = [
  ['Guide', 'The logo head telling you something. Press Replay to watch it spawn.', GUIDE],
  ['Hover', 'Point at the things inside (on a phone, press them). Quiet unless Hover sounds is on.', ideas(HOVER)],
  ['Something changed', 'Press the button inside each one.', ideas(CHANGE)],
  ['On and off', 'Flip it, and flip it back.', ideas(SWITCH)],
  ['Focus', 'Ways to say "look here". Press Replay to watch it land on the middle tile.', FOCUS],
  ['Transition', 'Benchroom to Compass. Press Replay again to come back.', TRANSITIONS],
  ['Text typing', 'A word lands as a block: Y2 and its family.', TYPING],
];

// the badges' own rules live in the task list's stylesheet (its shadow root): just those are borrowed
fetch('workbench.css').then(r => r.text()).then(css => document.head.append(h('style', css.split('\n').filter(l => /^(\.pb|@keyframes pb)/.test(l)).join('\n'))));

// the other page: the app's own parts, by what they are for
const part = code => APP.find(p => p[0] === code);
const PARTS = [
  ['Buttons and choices', 'Press them: they are the app\'s own.', ['A1', 'A13', 'A14', 'A15', 'A2']],
  ['Rows and fields', 'What screens are built from.', ['A3', 'A17', 'A21']],
  ['Menus, messages and hints', 'What opens over a screen.', ['A4', 'A5', 'A6', 'A16', 'A20']],
  ['Loading', 'While something is on its way.', ['A19', 'A10']],
  ['Pictures and marks', 'Art, badges and colour.', ['A8', 'A11', 'A18', 'A12']],
  ['Whole pieces', 'A month and a screen\'s head.', ['A7', 'A9', 'A22']],
].map(([title, note, codes]) => [title, note, codes.map(part)]);

let players = [];
function build(room, shelves, into) {
  for (const [title, note, demos] of shelves) {
    const shelf = h('div.mb-shelf');
    room.append(h('section', h('h2', title), h('p', note), shelf));
    for (const [code, name, a, b] of demos) {
      const make = b || a, source = b ? a : '';
      const st = h('div.mb-stage');
      const replay = button('.sm', 'Replay');
      shelf.append(h('article.mb-card',
        h('div.mb-cap', h('b', code), h('h3', name), replay),
        st,
        h('p.mb-where', (PLACED[code] ? `Goes: ${PLACED[code]}` : IDEA[code] ? `Idea: ${IDEA[code][0]}` : 'Not placed yet') + (SOUND[code] || IDEA[code] ? ` · Sound: ${SOUND[code] || IDEA[code][1]}` : '') + (source ? ` · ${source}` : ''))));
      try {
        const play = make(st);
        replay.addEventListener('click', () => { if (SOUND[code]) sound(SOUND[code]); play(); });
        replay.hidden = String(play) === '() => {}';
        into.push({ play, waits: title === 'Transition' || code === 'A4' || !!IDEA[code] || code === 'A18' });
      } catch (e) { console.error(code, e); st.textContent = `${code} failed: ${e.message}`; }
    }
  }
}

// each page is made the first time it is looked at, so what measures itself has room to
const PAGES = { motion: ['Motion bench', SHELVES], components: ['Components', PARTS] }, made = {};
function show(view) {
  const [title, shelves] = PAGES[view];
  document.title = title; document.getElementById('title').textContent = title;
  for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === view));
  document.getElementById('speed').hidden = document.getElementById('hover').hidden = view !== 'motion';
  for (const m of Object.values(made)) m.room.hidden = true;
  if (!made[view]) {
    const m = made[view] = { room: h('div'), players: [] };
    document.getElementById('main').append(m.room);
    build(m.room, shelves, m.players);
    // first look: everything in its finished state; transitions and the opening list wait for a press
    setTimeout(() => m.players.filter(p => !p.waits).forEach(p => p.play()), 300);
  }
  made[view].room.hidden = false;
  players = made[view].players;
}
for (const b of document.querySelectorAll('[data-view]')) b.addEventListener('click', () => { location.hash = b.dataset.view; });
const viewNow = () => (PAGES[location.hash.slice(1)] ? location.hash.slice(1) : 'motion');
addEventListener('hashchange', () => { show(viewNow()); scrollTo(0, 0); });

const playAll = () => players.forEach(p => p.play());
const draw = (id, name) => { document.getElementById(id).innerHTML = icon(name, 14); };
const themeIcon = () => draw('theme', theme() === 'dark' ? 'theme-light' : 'theme-dark');
addEventListener('benchroom:theme', themeIcon);
themeIcon(); draw('hover', 'mute'); draw('all', 'refresh');
for (const b of document.querySelectorAll('[data-view]')) b.innerHTML = icon(b.dataset.view === 'motion' ? 'step' : 'grid', 14);
document.getElementById('all').addEventListener('click', playAll);
document.getElementById('hover').addEventListener('click', e => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(on)); e.currentTarget.classList.toggle('primary', on); draw('hover', on ? 'sound' : 'mute'); });
const speed = ms => { MS = ms; for (const b of document.querySelectorAll('[data-ms]')) b.classList.toggle('primary', +b.dataset.ms === ms); };
for (const b of document.querySelectorAll('[data-ms]')) b.addEventListener('click', () => { speed(+b.dataset.ms); playAll(); });
speed(80);
document.getElementById('theme').addEventListener('click', () => setTheme(theme() === 'dark' ? 'light' : 'dark'));
show(viewNow());
