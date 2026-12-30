// The Sector grid (the user's "Life sector audit" page, 2026-12-24): eight parts of life, each written and rated now and as
// you want it five years out, with one step for the week. All eight are named down the side with their two scores, and
// pressing one goes to it at once (user, 2026-12-30). After the last one, the whole grid: the widest gaps and the steps.
import { h, icon, toast } from '../ui.js';
import { backButton } from './back.js';
import { game, late, show, away } from '../game.js';
import { inkOn } from '../notes-model.js';
import { SECTORS, SHORT, written, gaps, asText } from './sectors-data.js';

const SECTOR_ICONS = { h: 'health', w: 'work', m: 'money', l: 'love', f: 'family', c: 'friends', o: 'surroundings', x: 'mind' };

const SIDES = [
  { text: 'now', rate: 'nr', head: 'Today', ask: 'How is it now?', label: 'Your score today, 1 to 10' },
  { text: 'ideal', rate: 'ir', head: 'In five years', ask: 'How would you like it to be?', label: 'The score you want, 1 to 10' },
];

/** `io`: { rows(), change(sector, field, value), back() }. Returns { el, update(), destroy() }. */
export function createSectors(io) {
  const g = game(), { beat, alive } = g;
  const row = id => io.rows()[id] || {};
  let at = Math.max(0, SECTORS.findIndex(s => !written(row(s.id)))), whole = SECTORS.every(s => written(row(s.id)));

  const back = late(backButton(() => io.back()));
  const title = late(h('h2.tc-title', 'Sector grid'));
  const pixels = h('div.tc-pixels', { 'aria-hidden': 'true' }, Array.from({ length: 24 }, (_, i) => h('i' + ('110011001100001100110011'[i] === '1' ? '' : '.no'), { style: `animation-delay:${(i * 7 % 11) * 320}ms` })));

  // the eight parts, named, each with how it is and how you want it: what you read, and what you press to switch
  const tabs = SECTORS.map((s, i) => late(h('button.sg-tab', { type: 'button', 'data-sound': 'progress', style: `--tc:${s.color}`, on: { click: () => goTo(i) } },
    h('span.sg-tab-ic', { html: icon(SECTOR_ICONS[s.id], 14) }), h('span.sg-tab-name', s.name), h('span.sg-tab-short', SHORT[s.id]), h('b'),
    h('span.sg-meter', { 'aria-hidden': 'true' }, Array.from({ length: 10 }, () => h('i'))))));
  const nav = h('nav.sg-nav', { 'aria-label': 'The eight parts' }, tabs, h('p.sg-key', h('span', h('i.sg-solid'), 'Today'), h('span', h('i.sg-pale'), 'Wanted')));
  const main = h('div.tc-main');
  const el = h('div.tc', h('header.tc-top', back, title, pixels), h('div.tc-stage', nav, main));

  function paintNav() {
    SECTORS.forEach((s, i) => {
      const { nr = 0, ir = 0 } = row(s.id), tab = tabs[i];
      // solid up to today, pale on to what is wanted
      [...tab.querySelector('.sg-meter').children].forEach((cell, k) => { cell.className = k < nr ? 'on' : k < ir ? 'want' : ''; });
      tab.querySelector('b').textContent = `${nr || '–'} → ${ir || '–'}`;
      const here = !whole && i === at;
      tab.classList.toggle('here', here);
      if (here) tab.setAttribute('aria-current', 'true'); else tab.removeAttribute('aria-current');
      tab.setAttribute('aria-label', `${s.name}: today ${nr || 'not rated'}, wanted ${ir || 'not rated'}`);
    });
  }

  /** Switching is at once: what is on show is replaced, with nothing to wait for. */
  function goTo(i) { at = i; whole = false; main.classList.add('sg-quick'); sector(); main.scrollTop = 0; }
  const seeAll = () => { whole = true; main.classList.add('sg-quick'); overview(); main.scrollTop = 0; };
  const word = (iconName, label, run) => h('button.tc-write', { type: 'button', on: { click: run } }, h('span.tc-ic', { html: icon(iconName, 14) }), h('span', label));

  function side(s, p) {
    const ta = h('textarea', { 'aria-label': `${p.head}: ${p.ask}`, placeholder: s[p.text], maxlength: 3000 });
    ta.value = row(s.id)[p.text] || ''; ta.dataset.field = p.text;
    ta.addEventListener('input', () => io.change(s.id, p.text, ta.value));
    const squares = h('div.sg-rate', { role: 'group', 'aria-label': `${p.label}, 1 to 10` }, Array.from({ length: 10 }, (_, i) => h('button', { type: 'button', 'data-sound': 'progress', 'aria-label': `${p.label}: ${i + 1} of 10`, on: { click: () => { io.change(s.id, p.rate, i + 1); paintRates(); paintNav(); } } }, String(i + 1))));
    squares.dataset.rate = p.rate;
    return h(`div.sg-side.sg-${p.text}`, h('h4', p.head), h('p.sg-label', p.ask), ta, h('p.sg-label', p.label), squares);
  }
  function paintRates() {
    const r = row(SECTORS[at].id);
    main.querySelectorAll('.sg-rate').forEach(group => {
      const v = r[group.dataset.rate] || 0;
      [...group.children].forEach((b, i) => { b.classList.toggle('on', i < v); b.setAttribute('aria-pressed', String(i === v - 1)); });
    });
  }

  function sector() {
    const s = SECTORS[at], last = at === SECTORS.length - 1;
    el.style.setProperty('--tc', s.color); el.style.setProperty('--tc-ink', inkOn(s.color));
    const step = h('input', { type: 'text', 'aria-label': 'One thing to do this week', placeholder: 'Something you could finish by Sunday', maxlength: 200, value: row(s.id).step || '' });
    step.dataset.field = 'step';
    step.addEventListener('input', () => io.change(s.id, 'step', step.value));
    main.replaceChildren(h('div.sg-ask-screen',
      h('div.tc-head', h('h3', h('span.sg-ic', { html: icon(SECTOR_ICONS[s.id], 21) }), s.name), h('span', `${at + 1} of ${SECTORS.length}`)),
      h('p.sg-ask', s.ask),
      h('div.sg-sides', SIDES.map(p => side(s, p))),
      h('label.sg-step', h('span', 'One thing to do this week'), step),
      h('div.tc-acts.sg-acts',
        at ? word('back', SECTORS[at - 1].name, () => goTo(at - 1)) : null,
        word('right', last ? 'See everything' : `Next: ${SECTORS[at + 1].name}`, () => (last ? seeAll() : goTo(at + 1))),
        last ? null : word('grid', 'See everything', seeAll))));
    paintRates(); paintNav();
  }

  function overview() {
    el.style.setProperty('--tc', '#0F0F0A');
    paintNav();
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
    for (const part of [back, title, ...tabs]) { if (!alive()) return; show(part); await beat(); }
    g.showOff(el);
  }

  let started = false;
  return {
    el,
    /** Called once it is on the page, and again whenever the data may have changed elsewhere. */
    update() {
      if (!started) { started = true; whole ? overview() : sector(); play(); return; }
      if (whole) return paintNav();
      for (const box of main.querySelectorAll('[data-field]')) if (box !== document.activeElement) box.value = row(SECTORS[at].id)[box.dataset.field] || '';
      paintRates(); paintNav();
    },
    async leave() {
      el.style.pointerEvents = 'none';
      await away([['wipe', [back, title]], ['roll', tabs], ['wipe', [main.firstElementChild, nav.querySelector('.sg-key')]]]);
    },
    destroy() { g.destroy(); el.remove(); },
  };
}
