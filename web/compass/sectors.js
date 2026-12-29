// The Sector grid (the user's "Life sector audit" page, 2026-12-24): eight parts of life, each written and rated now and as
// you want it five years out, with one step for the week. Played one part at a time; the board of squares on the right
// fills as you rate. After the last one, the whole grid: the widest gaps and the steps. Look shared with calibrate.js.
import { h, icon, toast } from '../ui.js';
import { game, late, show, away } from '../game.js';
import { SECTORS, written, gaps, asText } from './sectors-data.js';

const SECTOR_ICONS = { h: 'health', w: 'work', m: 'money', l: 'love', f: 'family', c: 'friends', o: 'surroundings', x: 'mind' };

const SIDES = [
  { text: 'now', rate: 'nr', head: 'Current situation', label: 'Today' },
  { text: 'ideal', rate: 'ir', head: 'Ideal future, five years out', label: 'Wanted' },
];

/** `io`: { rows(), change(sector, field, value), back() }. Returns { el, update(), destroy() }. */
export function createSectors(io) {
  const g = game(), { beat, alive } = g;
  const row = id => io.rows()[id] || {};
  let at = Math.max(0, SECTORS.findIndex(s => !written(row(s.id)))), whole = SECTORS.every(s => written(row(s.id))), turn = 0;

  const back = late(h('button.tc-home', { type: 'button', 'aria-label': 'Back to Compass', html: icon('chevron-left', 16), on: { click: () => io.back() } }));
  const title = late(h('h2.tc-title', 'Sector grid'));
  const pixels = h('div.tc-pixels', { 'aria-hidden': 'true' }, Array.from({ length: 24 }, (_, i) => h('i' + ('110011001100001100110011'[i] === '1' ? '' : '.no'), { style: `animation-delay:${(i * 7 % 11) * 320}ms` })));

  // the board: a column for each part, ten squares high
  const columns = SECTORS.map((s, i) => late(h('button.sg-col', { type: 'button', style: `--tc:${s.color}`, on: { click: () => goTo(i) } }, Array.from({ length: 10 }, () => h('i')))));
  const board = h('div.sg-board', h('div.sg-cols', columns), h('p.sg-key', h('span', h('i.sg-solid'), 'Today'), h('span', h('i.sg-pale'), 'Wanted')));
  const main = h('div.tc-main');
  const el = h('div.tc', h('header.tc-top', back, title, pixels), h('div.tc-stage', main, board));

  function paintBoard() {
    SECTORS.forEach((s, i) => {
      const { nr = 0, ir = 0 } = row(s.id), col = columns[i];
      // counted from the bottom: solid up to today, pale on to what is wanted
      [...col.children].forEach((cell, k) => { const n = 10 - k; cell.className = n <= nr ? 'on' : n <= ir ? 'want' : ''; });
      col.classList.toggle('here', !whole && i === at);
      const says = `${s.name}: today ${nr || 'not rated'}, wanted ${ir || 'not rated'}`;
      col.title = says; col.setAttribute('aria-label', says);
    });
  }

  /** What is on show leaves, then `build` makes the next. Asked again meanwhile, the latest wins. */
  let going = null;
  function swap(build) {
    const busy = going;
    going = build;
    if (busy) return;
    main.style.pointerEvents = 'none';
    away([['wipe', main.firstElementChild]]).then(() => {
      if (!alive()) return;
      const next = going;
      going = null; main.style.pointerEvents = '';
      next();
    });
  }
  function goTo(i) { at = i; whole = false; swap(sector); }
  const seeAll = () => { whole = true; swap(overview); };
  const arrow = (name, label, run, off) => h('button', { type: 'button', 'aria-label': label, title: label, disabled: off, html: icon(name, 16), on: { click: run } });
  const word = (iconName, label, run) => h('button.tc-write', { type: 'button', on: { click: run } }, h('span.tc-ic', { html: icon(iconName, 14) }), h('span', label));

  function side(s, p) {
    const ta = h('textarea', { 'aria-label': p.head, placeholder: s[p.text], maxlength: 3000 });
    ta.value = row(s.id)[p.text] || ''; ta.dataset.field = p.text;
    ta.addEventListener('input', () => io.change(s.id, p.text, ta.value));
    const out = h('b');
    const squares = h('div.sg-rate', { role: 'group', 'aria-label': `${p.label}, 1 to 10` }, Array.from({ length: 10 }, (_, i) => h('button', { type: 'button', 'data-sound': 'progress', 'aria-label': `${p.label}: ${i + 1} of 10`, on: { click: () => { io.change(s.id, p.rate, i + 1); paintRates(); paintBoard(); } } })));
    squares.dataset.rate = p.rate;
    return h(`div.sg-side.sg-${p.text}`, h('h4', p.head), ta, h('p.sg-label', h('span', p.label), out), squares);
  }
  function paintRates() {
    const r = row(SECTORS[at].id);
    main.querySelectorAll('.sg-rate').forEach(group => {
      const v = r[group.dataset.rate] || 0;
      [...group.children].forEach((b, i) => { b.classList.toggle('on', i < v); b.setAttribute('aria-pressed', String(i === v - 1)); });
      group.previousElementSibling.lastChild.textContent = `${v || '–'} / 10`;
    });
  }

  async function sector() {
    const mine = ++turn, s = SECTORS[at], ask = g.say('p.sg-ask', s.ask), last = at === SECTORS.length - 1;
    el.style.setProperty('--tc', s.color);
    const step = h('input', { type: 'text', 'aria-label': 'One step this week', placeholder: 'A single action you could finish by Sunday', maxlength: 200, value: row(s.id).step || '' });
    step.dataset.field = 'step';
    step.addEventListener('input', () => io.change(s.id, 'step', step.value));
    main.replaceChildren(h('div.sg-ask-screen',
      h('div.tc-arrows', arrow('back', 'Previous part', () => goTo(at - 1), at === 0), arrow('right', last ? 'See the whole grid' : 'Next part', () => (last ? seeAll() : goTo(at + 1)))),
      h('div.tc-head', h('h3', h('span.sg-ic', { html: icon(SECTOR_ICONS[s.id], 21) }), `${s.name} //`), h('span', { 'aria-label': `Part ${at + 1} of ${SECTORS.length}` }, String(at + 1))),
      ask,
      h('div.sg-sides', SIDES.map(p => side(s, p))),
      h('label.sg-step', h('span', 'One step this week'), step),
      h('div.tc-acts', word('grid', 'See the whole grid', seeAll))));
    paintRates(); paintBoard();
    await beat(2);
    if (mine === turn) ask.enter();
  }

  function overview() {
    ++turn;
    el.style.setProperty('--tc', '#0F0F0A');
    paintBoard();
    const rows = io.rows(), wide = gaps(rows), steps = SECTORS.filter(s => row(s.id).step?.trim());
    const count = SECTORS.filter(s => written(row(s.id))).length;
    main.replaceChildren(h('div.tc-report',
      h('h3', 'The whole grid //'), h('p.tc-fine', `${count} of ${SECTORS.length} parts written.`),
      h('div.sg-top',
        h('article', h('b', 'Widest gaps'), wide.length ? wide.map(s => h('p', h('i', { style: `background:${s.color}` }), `${s.name}: ${s.gap} apart`)) : h('p', 'Rate both sides to see gaps.')),
        h('article', h('b', 'Next steps'), steps.length ? steps.map(s => h('p', h('i', { style: `background:${s.color}` }), `${s.name}: ${row(s.id).step.trim()}`)) : h('p', 'No steps yet.'))),
      SECTORS.map((s, i) => {
        const r = row(s.id);
        return h('button.sg-line', { type: 'button', style: `--tc:${s.color}`, on: { click: () => goTo(i) } },
          h('i'), h('b', s.name), h('span', `${r.nr || '–'} → ${r.ir || '–'}`),
          h('small', h('em', 'Now'), r.now?.trim() || 'Not written yet'), h('small', h('em', 'Ideal'), r.ideal?.trim() || 'Not written yet'));
      }),
      h('div.tc-acts',
        word('back', 'Change answers', () => goTo(0)),
        word('check', 'Copy summary', () => navigator.clipboard.writeText(asText(io.rows())).then(() => toast('Summary copied.'), () => toast('Copying was blocked here.'))))));
  }

  function keys(e) {
    if (whole || !el.isConnected || !el.offsetParent || e.target.closest?.('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!document.body.classList.contains('compass-open')) return;
    if (e.key === 'ArrowRight') at < SECTORS.length - 1 ? goTo(at + 1) : seeAll();
    else if (e.key === 'ArrowLeft' && at) goTo(at - 1);
    else return;
    e.preventDefault();
  }
  addEventListener('keydown', keys);
  g.onEnd(() => removeEventListener('keydown', keys));

  async function play() {
    for (const part of [back, title, ...columns]) { if (!alive()) return; show(part); await beat(); }
    g.showOff(el);
  }

  let started = false;
  return {
    el,
    /** Called once it is on the page, and again whenever the data may have changed elsewhere. */
    update() {
      if (!started) { started = true; whole ? overview() : sector(); play(); return; }
      if (going) return;
      if (whole) return paintBoard();
      for (const box of main.querySelectorAll('[data-field]')) if (box !== document.activeElement) box.value = row(SECTORS[at].id)[box.dataset.field] || '';
      paintRates(); paintBoard();
    },
    async leave() {
      el.style.pointerEvents = 'none';
      await away([['wipe', [back, title]], ['roll', columns], ['wipe', [main.firstElementChild, board.querySelector('.sg-key')]]]);
    },
    destroy() { g.destroy(); el.remove(); },
  };
}
