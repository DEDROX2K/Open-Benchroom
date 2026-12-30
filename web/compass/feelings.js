// The Feeling Ladder: you stand on "okay" and climb, one rung for each answer, to the exact feeling; then the list of
// the words you have reached. The ladder stands on the bottom of the screen and grows upwards, so nothing already
// answered moves. Data: feelings-data.js. Nothing is sent to the AI.
import { h, icon, toast } from '../ui.js';
import { backButton } from './back.js';
import { game, late, show, away } from '../game.js';
import { play as sound } from '../sound.js';
import { HEAT } from './fear-data.js';
import { LEANS, familiesOf, wordsOf, meaningOf, colorOf, blankClimb, arrivedAt, trail, step, liveClimbs, draftClimb, namedWords } from './feelings-data.js';

const ic = name => h('span.tc-ic', { html: icon(name, 14) });
const when = ms => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const newId = () => `e${Math.random().toString(36).slice(2, 9)}`;

/** `io`: { list(), save(climb, field, text), remove(id) → undo, back() }. Returns { el, update(), leave(), destroy() }. */
export function createFeelings(io) {
  const g = game(), { beat, alive } = g;
  let c = null, listing = false, started = false, busy = false;
  const open = new Set(); // cards of the list showing what was written

  const back = late(backButton(() => io.back()));
  const title = late(h('h2.tc-title', 'Feeling Ladder'));
  const bar = late(h('p.fr-bar', { role: 'status' }));
  const other = late(h('button.fl-other', { type: 'button', on: { click: () => (listing ? start() : swap(list)) } }));
  const main = h('div.fr-main.fl-main');
  const el = h('div.tc.lt.fl', h('header.tc-top', back, title, bar, other), main);

  const keep = (field, text) => { c.at = Date.now(); io.save(c, field, text); };
  const parts = () => [...main.firstElementChild?.children || []];

  async function swap(build) {
    if (busy) return;
    busy = true; el.style.pointerEvents = 'none';
    const undo = await away([['wipe', parts()]]);
    busy = false; el.style.pointerEvents = '';
    if (!alive()) return;
    undo(); build();
  }
  function start(climb) {
    c = climb || blankClimb(newId());
    swap(ladder);
  }

  /** The bar says the way taken so far; the button beside it leads to the other half of the screen. */
  function head() {
    const n = liveClimbs(io.list()).length, words = namedWords(io.list());
    bar.textContent = listing
      ? `${n} ${n === 1 ? 'climb' : 'climbs'}, ${words} different ${words === 1 ? 'word' : 'words'}`
      : trail(c).join(' › ');
    other.replaceChildren(ic(listing ? 'plus' : 'list'), h('span', listing ? 'Climb again' : 'Your words'));
    other.hidden = !listing && !n;
  }

  // ---------- the ladder ----------
  const RUNGS = ['lean', 'family', 'word', 'top'];
  let ladderEl = null;

  /** A word to stand on. It opens after the one before it. */
  const chip = (name, i, run, extra = {}) => h('button.fl-chip.fr-in', { type: 'button', style: `animation-delay:${Math.min(i, 8) * 80}ms`, 'data-name': name, on: { click: run }, ...extra }, name);
  function press(row, name) {
    row.classList.toggle('chosen', !!name);
    for (const b of row.querySelectorAll('.fl-chip')) b.setAttribute('aria-pressed', String(b.dataset.name === name));
  }
  const rung = (name, question, ...rows) => h('section.fl-rung.fr-in', { 'data-rung': name, 'aria-label': question }, h('p.fl-ask', question), ...rows);

  /** Take away everything above a rung. */
  function cut(name) {
    const from = RUNGS.indexOf(name);
    for (const node of [...ladderEl.querySelectorAll('.fl-rung')]) if (RUNGS.indexOf(node.dataset.rung) > from) node.remove();
  }
  /** Put a rung on top, and bring it into view. */
  function add(node, quiet) {
    ladderEl.prepend(node);
    el.style.setProperty('--fl', colorOf(c.lean));
    if (!quiet) { main.scrollTop = 0; sound('progress'); }
  }

  function leanRung() {
    const row = h('div.fl-row');
    row.append(...LEANS.map(([name, color], i) => chip(name, i, () => {
      if (c.lean === name) return;
      step(c, 'lean', name); press(row, name); cut('lean'); add(familyRung()); head();
    }, { style: `--fl:${color};animation-delay:${i * 80}ms` })));
    press(row, c.lean);
    return rung('lean', '“Okay” can hide a lot. Which way does it lean?', row);
  }

  function familyRung() {
    const row = h('div.fl-row');
    row.append(...familiesOf(c.lean).map((name, i) => chip(name, i, () => {
      if (c.family === name) return;
      step(c, 'family', name); press(row, name); cut('family'); add(wordRung()); keep('family'); head();
    })));
    press(row, c.family);
    return rung('family', LEANS.find(([n]) => n === c.lean)[2], row);
  }

  function wordRung() {
    const row = h('div.fl-row');
    const means = h('p.fl-means', { role: 'status' });
    const own = h('input.fl-own', { type: 'text', maxlength: 60, autocomplete: 'off', placeholder: 'Or your own word', 'aria-label': 'Your own word for it' });
    own.value = c.own;
    // an exact word, the family as it is, or one of your own: one of the three
    const paint = () => {
      press(row, c.own.trim() ? '' : c.word || (c.near ? 'Close enough' : ''));
      means.textContent = c.own.trim() || !c.word ? '' : meaningOf(c.lean, c.family, c.word);
      const there = !!arrivedAt(c), top = ladderEl.querySelector('[data-rung="top"]');
      if (there && !top) add(topRung());
      else if (!there && top) top.remove();
      head();
    };
    const pick = (word, near) => { Object.assign(c, { word, near, own: '' }); own.value = ''; paint(); keep('word'); };
    const words = wordsOf(c.lean, c.family);
    row.append(...words.map(([word, meaning], i) => chip(word, i, () => pick(word, false), { title: meaning })),
      chip('Close enough', words.length, () => pick('', true), { title: `Keep it as ${c.family.toLowerCase()}` }));
    own.addEventListener('input', () => { c.own = own.value; keep('own', own.value); });
    own.addEventListener('change', () => { if (c.own.trim()) { c.word = ''; c.near = false; } paint(); });
    own.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); own.dispatchEvent(new Event('change')); ladderEl.querySelector('.fl-why')?.focus(); } });
    const node = rung('word', 'Which word is closest?', row, means, own);
    press(row, c.own.trim() ? '' : c.word || (c.near ? 'Close enough' : ''));
    means.textContent = c.word ? meaningOf(c.lean, c.family, c.word) : '';
    return node;
  }

  /** The top: how much of it, what set it off, what it asks for. All of it can be left empty. */
  function topRung() {
    const levels = HEAT.map((color, i) => h('button.fl-level', { type: 'button', style: `--heat:${color}`, 'aria-label': `${i + 1} of 5`, 'data-sound': 'none', on: { click: () => {
      c.heat = c.heat === i + 1 ? 0 : i + 1; sound('dialog', { transpose: i * 2 }); paint(); keep('heat');
    } } }, String(i + 1)));
    const paint = () => levels.forEach((b, i) => { b.setAttribute('aria-pressed', String(c.heat === i + 1)); b.classList.toggle('faded', !!c.heat && c.heat !== i + 1); });
    const line = (field, cls, label) => {
      const input = h(`input.${cls}`, { type: 'text', maxlength: 300, autocomplete: 'off', placeholder: label, 'aria-label': label });
      input.value = c[field];
      input.addEventListener('input', () => { c[field] = input.value; keep(field, input.value); });
      return input;
    };
    const why = line('why', 'fl-why', 'What set it off?'), need = line('need', 'fl-need', 'What does it want you to do?');
    const done = h('button.fl-keep', { type: 'button', on: { click: () => {
      c.done = true; keep('done'); sound('done'); open.clear(); swap(list);
    } } }, ic('check'), h('span', c.done ? 'Save changes' : 'Keep this word'));
    why.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); need.focus(); } });
    need.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); done.click(); } });
    paint();
    return rung('top', 'How much of it is there?', h('div.fl-row', { role: 'group', 'aria-label': 'How strong it is, 1 to 5' }, levels), why, need, done);
  }

  function ladder() {
    listing = false;
    el.style.setProperty('--fl', colorOf(c.lean));
    ladderEl = h('div.fl-ladder', h('p.fl-ground.fr-in', 'You said: okay.'));
    main.replaceChildren(ladderEl);
    ladderEl.prepend(leanRung());
    if (c.lean) add(familyRung(), true);
    if (c.family) add(wordRung(), true);
    if (arrivedAt(c)) add(topRung(), true);
    main.scrollTop = 0;
    head();
  }

  // ---------- the words reached ----------
  function list() {
    listing = true;
    const cards = h('div.fl-cards');
    const line = (label, text) => text?.trim() && h('p', h('b', label), h('span', text));
    function card(x, i) {
      const shown = open.has(x.id);
      return h('article.fl-card.fr-in', { 'data-id': x.id, style: `--fl:${colorOf(x.lean)};animation-delay:${Math.min(i, 8) * 80}ms` },
        h('button.fl-face', { type: 'button', 'aria-expanded': String(shown), on: { click: () => { shown ? open.delete(x.id) : open.add(x.id); paint(); cards.querySelector(`[data-id="${x.id}"] .fl-face`)?.focus(); } } },
          h('i.fl-dot', { 'aria-hidden': 'true' }),
          h('span.fl-word', arrivedAt(x)),
          h('small', `${trail(x).slice(1, 3).join(' › ')} · ${when(x.made)}`),
          x.heat ? h('span.fl-heat', { style: `--heat:${HEAT[x.heat - 1]}`, 'aria-label': `${x.heat} of 5` }, String(x.heat)) : null),
        shown ? h('div.fl-detail.fr-in',
          line('What it means', x.own?.trim() ? '' : meaningOf(x.lean, x.family, x.word)),
          line('What set it off', x.why), line('What it wants you to do', x.need),
          h('div.fl-acts',
            h('button.tc-write', { type: 'button', on: { click: () => start(x) } }, ic('edit'), h('span', 'Change')),
            h('button.tc-write', { type: 'button', on: { click: () => {
              const undo = io.remove(x.id); open.delete(x.id); paint(); head();
              toast('Feeling deleted', { label: 'Undo', run: () => { undo(); if (listing && alive()) { paint(); head(); } } });
            } } }, ic('trash'), h('span', 'Delete')))) : null);
    }
    function paint() {
      const kept = liveClimbs(io.list());
      cards.replaceChildren(...(kept.length ? kept.map(card) : [h('p.fl-ground', 'No words yet.')]));
    }
    paint();
    main.replaceChildren(cards);
    main.scrollTop = 0;
    head();
  }

  async function play() {
    for (const part of [back, title, bar, other]) { if (!alive()) return; show(part); await beat(); }
    g.showOff(el);
  }

  return {
    el,
    update() {
      if (started) return;
      started = true;
      c = draftClimb(io.list()) || blankClimb(newId());
      ladder();
      play();
    },
    async leave() {
      el.style.pointerEvents = 'none';
      await away([['wipe', [back, title, bar, ...(other.hidden ? [] : [other])]], ['wipe', parts()]]);
    },
    destroy() { g.destroy(); el.remove(); },
  };
}
