// Fear (user's pictures, 2026-12-25): record one in three stages, each part showing once the one before it is written,
// then the list of them all. Changed to the user's pictures of 2026-12-27: the rating sits under the last questions.
// Data: fear-data.js. Nothing is sent to the AI.
import { h, icon, toast } from '../ui.js';
import { backButton, sayBack, HOME } from './back.js';
import { ALL_ICONS } from '../icons-all.js';
import { game, late, show, away } from '../game.js';
import { play as sound } from '../sound.js';
import { startDrag } from './drag.js';
import { leftEmpty } from '../rows.js';
import { ARROW } from '../target.js';
import { TYPES, BODY, HEAT, CHAIN, STATES, blankFear, liveFears, draftFear, reached, pickBody, column, stateOf, moveFear } from './fear-data.js';

const STAGES = [['edit', 'Describe the fear'], ['contrast', 'What makes it weaker or stronger'], ['arrow-down', 'What it means to you, and how strong it is']];
const ic = (name, size = 14) => h('span.tc-ic', { html: icon(name, size) });
const NOW = new Date().getFullYear();
// shown in place of a saved word; the word saved stays as it was, so older fears still match
const SHOWN = { Unclear: 'Not sure', 'Brain And Body Freeze': 'Froze up', '-None-': 'None of these' };
const said = name => SHOWN[name] || name;

/** `io`: { list(), born(), save(fear, field, text), remove(id), ladder(id), back() }. Returns { el, update(), leave(), destroy() }. */
export function createFear(io) {
  const g = game(), { beat, alive } = g;
  let f = null, stage = 1, seen = 1, busy = false, listing = false;
  const open = new Set(); // cards of the board showing their details

  const back = late(backButton(() => (toTheList() ? toList() : io.back())));
  // back goes to the list from a fear being written; while the list has its own pill beside it, back is the way home
  const toTheList = () => !listing && !fresh() && liveFears(io.list()).length > 0;
  const fresh = () => stage === 1 && !f.title.trim();
  const title = late(h('h2.tc-title'));
  const bar = late(h('p.fr-bar'));
  const main = h('div.fr-main');
  const parts = () => [...main.firstElementChild?.children || []];
  const later = h('button.fr-later', { type: 'button', hidden: true, on: { click: () => toList() } }, h('span', { html: ARROW }), h('span', 'See list of fears'));
  const leaveRecord = () => (liveFears(io.list()).length ? toList() : io.back());
  const steps = h('nav.fr-steps', { 'aria-label': 'Stages' });
  const add = h('button.fr-add', { type: 'button', hidden: true, on: { click: () => start() } }, ic('plus'), h('span', 'Add a fear'), ic('sparkles'));
  const cap = h('i.fr-cap', { hidden: true });
  const el = h('div.tc.lt.fr', h('header.tc-top', back, title, bar, later, add, cap), main, steps);
  const age = h('div.lt-age', { hidden: true });
  document.body.append(age);

  const keep = (field, text) => { f.at = Date.now(); io.save(f, field, text); };

  /** What is on show leaves, then `build` makes the next. */
  async function swap(build) {
    if (busy) return;
    busy = true; el.style.pointerEvents = 'none';
    const undo = await away([['wipe', parts()]]);
    busy = false; el.style.pointerEvents = '';
    if (!alive()) return;
    undo(); build(); main.scrollTop = 0;
  }
  const goStage = n => swap(() => { stage = n; seen = Math.max(seen, n); record(); });
  const toList = () => swap(list);
  function start(fear) {
    f = fear || blankFear(`f${Math.random().toString(36).slice(2, 9)}`);
    stage = 1; seen = f.done ? 3 : 1;
    swap(record);
  }

  // ---------- writing ----------
  /** A box that saves as it is typed in. */
  function write(tag, field, value, set, props) {
    const input = h(tag, { maxlength: 2000, ...props });
    input.value = value;
    input.addEventListener('input', () => { set(input.value); keep(field, input.value); });
    return input;
  }
  const chip = (name, on, run) => h('button.fr-chip', { type: 'button', 'aria-pressed': String(on), on: { click: run } }, said(name));

  /** Show `make()` in `slot` the first time `due` is true. It stays, so nothing vanishes while a word is being rewritten. */
  function reveal(slot, due, make) {
    if (!due || slot.firstChild) return false;
    slot.append(make());
    return true;
  }
  /** A hint says its piece for four seconds, then leaves; pointing at (or tabbing to) its buttons brings it back. */
  function passing(hint, over) {
    let wait = 0;
    const go = () => { clearTimeout(wait); wait = setTimeout(() => hint.classList.add('away'), 4000); };
    const come = () => { clearTimeout(wait); hint.classList.remove('away'); };
    over.addEventListener('pointerenter', come);
    over.addEventListener('pointerleave', () => { if (!over.contains(document.activeElement)) go(); });
    over.addEventListener('focusin', come);
    over.addEventListener('focusout', go);
    go();
  }
  /** Parts that move aside for a new one go in steps, not at once. */
  function slide(node, change) {
    const from = node.getBoundingClientRect().left;
    change();
    const dx = from - node.getBoundingClientRect().left;
    if (dx) node.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 240, easing: 'steps(3, end)' });
  }

  /** Until something is written, the screen can still be put off; after that it is a record. */
  function head() {
    title.textContent = f.done ? 'Edit Fear' : 'New Fear';
    sayBack(back, toTheList() ? 'Fear list' : HOME);
    later.hidden = !fresh(); bar.classList.toggle('before-later', fresh());
    back.classList.toggle('plain', stage === 1 && !fresh());
  }
  /** Back and on, in the corner. */
  const nav = (goBack, label, on) => h('div.fr-nav.fr-in',
    h('button.fr-back', { type: 'button', 'aria-label': 'Back', html: ARROW, on: { click: goBack } }),
    h('button.fr-on', { type: 'button', on: { click: on } }, h('span', label), h('span', { html: ARROW })));

  // ---------- stage 1: the basics ----------
  function basics() {
    const kinds = h('div.fr-slot.fr-kinds'), side = h('div.fr-slot.fr-side'), way = h('div.fr-slot.fr-way');
    const ask = h('p.fr-ask', 'What are you afraid of? Even if it feels vague, write it down.');
    let wait = 0;

    const heading = write('input', 'title', f.title, v => { f.title = v; head(); }, { type: 'text', class: 'fr-name', placeholder: 'e.g. Being laid off', 'aria-label': 'Your fear', maxlength: 120, autocomplete: 'off' });
    const where = write('input', 'where', f.where, v => { f.where = v; fit(); }, { type: 'text', class: 'fr-where', placeholder: 'Where were you when you felt it?', 'aria-label': 'Where were you when you felt it?', maxlength: 120, autocomplete: 'off' });
    const fit = () => { where.size = Math.max(14, (where.value || where.placeholder).length + 1); };
    const story = write('textarea', 'story', f.story, v => { f.story = v; }, { class: 'fr-story', 'aria-label': 'What happened', placeholder: 'Describe the last time you felt this fear. What was happening just before it started?' });
    fit();
    const column = h('div.fr-col.fr-in', ask, heading, where, story, kinds);
    // the question bows out once it has been answered (when a kind is picked, never while typing)
    const paintAsk = () => { ask.hidden = !!(f.story.trim() && f.types.length); };
    function check(quiet) {
      const got = reached(f);
      let came = reveal(kinds, got.kinds, () => {
        const hint = h('span.fr-hint', 'What kind of fear? Pick at least one');
        const row = h('div.fr-row.fr-in', hint,
        TYPES.map(name => chip(name, f.types.includes(name), e => {
          f.types = f.types.includes(name) ? f.types.filter(x => x !== name) : [...f.types, name];
          e.currentTarget.setAttribute('aria-pressed', String(f.types.includes(name)));
          keep('types'); check();
        })));
        passing(hint, row);
        return row;
      });
      if (got.body && !side.firstChild) { slide(column, () => reveal(side, true, bodyAsk)); came = true; }
      came = reveal(way, got.kinds, () => nav(leaveRecord, 'Next', () => goStage(2))) || came;
      if (way.firstChild) way.querySelector('.fr-on').disabled = !got.more;
      paintAsk();
      if (came && !quiet) sound('progress');
    }
    function bodyAsk() {
      const chips = BODY.map(name => chip(name, f.body.includes(name), () => {
        f.body = pickBody(f.body, name);
        chips.forEach((c, i) => c.setAttribute('aria-pressed', String(f.body.includes(BODY[i]))));
        keep('body'); check();
      }));
      return h('div.fr-body.fr-in', h('p', 'Where did you feel it in your body? Pick all that apply.'), h('div.fr-chips', chips));
    }

    // the kinds wait for the heading to be written, not for its first letter
    heading.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(check, 300); });
    heading.addEventListener('change', () => check());
    heading.addEventListener('keydown', e => { if (e.key === 'Enter') { check(); where.focus(); } });
    where.addEventListener('keydown', e => { if (e.key === 'Enter') story.focus(); });
    story.addEventListener('input', () => check());
    paintAsk();
    queueMicrotask(() => { check(true); if (!f.title) heading.focus(); });
    return h('div.fr-one', column, side, way);
  }

  // ---------- stage 2: weaker, stronger ----------
  function details() {
    function many(field, label, cls, hint) {
      const rows = h('div.fr-many'), plus = h('button.fr-plus', { type: 'button', 'aria-label': `Add another: ${label}`, html: icon('plus', 14) });
      const list = f[field];
      for (let i = list.length - 1; i >= 0 && list.length > 1; i--) if (!list[i].trim()) list.splice(i, 1);
      const at = input => [...rows.children].indexOf(input);
      const paint = () => { plus.disabled = !list.at(-1)?.trim() || list.length >= 8; };
      const name = () => [...rows.children].forEach((r, i) => r.setAttribute('aria-label', `${label} ${i + 1}`));
      function make(value) {
        const input = h('input.fr-in', { type: 'text', placeholder: hint, maxlength: 200, autocomplete: 'off' });
        input.value = value;
        input.addEventListener('input', () => { const i = at(input); list[i] = input.value; keep(`${field}${i}`, input.value); paint(); });
        input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (input.value.trim()) after(at(input)); } });
        leftEmpty(input, () => !input.value.trim() && rows.children.length > 1, async () => {
          await away([['wipe', input]]);
          if (!input.isConnected || input.value.trim() || document.activeElement === input || rows.children.length < 2) return input.getAnimations().forEach(a => a.cancel());
          list.splice(at(input), 1); input.remove(); name(); paint(); keep(field);
        });
        return input;
      }
      /** The one underneath: an empty one already there is used, not doubled. */
      function after(i) {
        const next = rows.children[i + 1];
        if (next && !next.value.trim()) return next.focus();
        if (list.length >= 8) return;
        const input = make('');
        list.splice(i + 1, 0, '');
        rows.insertBefore(input, next || null);
        name(); paint(); input.focus();
      }
      plus.addEventListener('click', () => after(list.length - 1));
      rows.append(...list.map(make));
      name(); paint();
      return h(`section.fr-list.${cls}.fr-in`, h('h3', label), rows, plus);
    }
    return h('div.fr-two',
      h('div.fr-three',
        many('weaker', 'What makes this fear weaker?', 'weak', 'e.g. talking to a friend, a walk'),
        many('stronger', 'What makes this fear stronger?', 'strong', 'e.g. late nights, being alone')),
      nav(() => goStage(1), 'Next', () => goStage(3)));
  }

  // ---------- stage 3: downward, then how strong it is ----------
  function deeper() {
    const done = late(h('button.fr-next', { type: 'button', on: { click: () => {
      f.done = true; keep('done'); sound('done'); open.clear(); toList();
    } } }, h('span', f.done ? 'Save changes' : 'Save fear'), ic('sparkles')));
    const boxes = CHAIN.map((q, i) => write('input', `chain${i}`, f.chain[i], v => { f.chain[i] = v; paint(); }, { type: 'text', placeholder: i ? q : 'It would mean…', 'aria-label': q, maxlength: 300, autocomplete: 'off' }));
    const arrows = [1, 2].map(() => h('span.fr-arrow', { 'aria-hidden': 'true', html: `<svg class="ic" viewBox="0 0 14 14" width="21" height="21" fill="currentColor" aria-hidden="true"><path d="${ALL_ICONS['arrow-down']}"/></svg>` }));
    const levels = HEAT.map((color, i) => h('button.fr-level', { type: 'button', style: `--heat:${color}`, 'aria-label': `Strength ${i + 1} of 5`, 'data-sound': 'none', on: { click: () => { f.heat = i + 1; sound('dialog', { transpose: i * 2 }); keep('heat'); paint(); } } }, String(i + 1)));
    const asks = h('p.fr-hint-line', 'How strong is this fear? 1 is mild, 5 is overwhelming.');
    const scale = h('div.fr-levels', { role: 'group', 'aria-label': 'How strong the fear is' }, levels);
    passing(asks, scale);
    // each box waits, faint, until the one above it has something in it
    function paint() {
      boxes.forEach((b, i) => { const on = i === 0 || !!f.chain[i - 1].trim() || !!f.chain[i].trim(); b.disabled = !on; b.classList.toggle('faint', !on); if (i) arrows[i - 1].classList.toggle('faint', !on); });
      levels.forEach((b, i) => { b.setAttribute('aria-pressed', String(f.heat === i + 1)); b.classList.toggle('faded', !!f.heat && f.heat !== i + 1); });
      if ((reached(f).rated || f.done) && done.classList.contains('gm-later')) { show(done); sound('progress'); }
    }
    boxes.forEach((b, i) => b.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (boxes[i + 1] && !boxes[i + 1].disabled) boxes[i + 1].focus(); else done.click(); } }));
    paint();
    return h('div.fr-two',
      h('div.fr-chain.fr-in', h('p.fr-question', CHAIN[0]), boxes[0], arrows[0], boxes[1], arrows[1], boxes[2]),
      h('div.fr-rate.fr-in', asks, scale),
      done);
  }

  function record() {
    listing = false;
    el.classList.add('recording'); el.classList.remove('boarding');
    add.hidden = cap.hidden = true;
    head();
    bar.textContent = '';
    bar.classList.toggle('titled', stage > 1);
    el.dataset.stage = stage;
    // past the basics the fear's name stands in the bar; pressing it goes back to them
    if (stage > 1) bar.replaceChildren(h('i.fr-link'), h('button.fr-pill', { type: 'button', title: 'Go back and edit the fear', on: { click: () => goStage(1) } }, f.title), h('i.fr-rail'));
    main.replaceChildren([basics, details, deeper][stage - 1]());
    steps.hidden = false;
    const y = n => (n === stage ? 18 : 26);
    const line = h('span.fr-line', { 'aria-hidden': 'true', html: `<svg viewBox="0 0 124 44" width="124" height="44"><path d="M18 ${y(1)} L62 ${y(2)} L106 ${y(3)}"/></svg>` });
    steps.replaceChildren(line, ...STAGES.map(([mark, words], i) => { const n = i + 1; return h(`button.fr-step${n === stage ? '.on' : ''}`, { type: 'button', title: words, 'aria-label': `Stage ${n}: ${words}`, 'aria-current': n === stage ? 'step' : null, 'aria-disabled': n > seen ? 'true' : null, html: `<svg class="ic" viewBox="0 0 14 14" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="${ALL_ICONS[mark]}"/></svg>`, on: { click: () => n !== stage && n <= seen && goStage(n) } }); }));
  }

  // ---------- the list: a board of three columns ----------
  function list() {
    listing = true;
    later.hidden = true; bar.classList.remove('titled', 'before-later');
    el.classList.remove('recording'); el.classList.add('boarding');
    back.classList.remove('plain');
    steps.hidden = true;
    add.hidden = cap.hidden = false;
    title.textContent = 'Your Fear List';
    sayBack(back);
    const count = () => { const n = liveFears(io.list()).length; bar.textContent = n === 1 ? '1 fear written down' : `${n} fears written down`; };
    const lanes = STATES.map(([state]) => h('div.fr-cards', { 'data-state': state }));

    /** To a column and a place in it. Keeps the keyboard on the card that moved. */
    function move(id, state, index, keyboard) {
      const x = liveFears(io.list()).find(f => f.id === id);
      const was = x && stateOf(x);
      for (const changed of moveFear(io.list(), id, state, index)) io.save(changed, 'state');
      if (state === 'resolved' && was !== state) sound('achievement');
      paint();
      if (keyboard) el.querySelector(`[data-id="${id}"] .fr-grip`)?.focus();
    }
    function keys(e, x) {
      const col = STATES.findIndex(([s]) => s === stateOf(x)), at = column(io.list(), stateOf(x)).findIndex(f => f.id === x.id);
      const side = { ArrowLeft: -1, ArrowRight: 1 }[e.key], step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (side && STATES[col + side]) move(x.id, STATES[col + side][0], Infinity, true);
      else if (step) move(x.id, stateOf(x), at + step, true);
      else return;
      e.preventDefault(); sound('drop');
    }

    function detail(x) {
      const line = (label, text) => text && h('p', h('b', label), h('span', text));
      return h('div.fr-detail.fr-in',
        line('Where you were', x.where), line('What happened', x.story), line('Kind of fear', x.types.map(said).join(', ')), line('Felt in your body', x.body.map(said).join(', ')),
        line('Five minutes after', x.after), line('Gets weaker with', x.weaker.filter(t => t.trim()).join(', ')), line('Gets stronger with', x.stronger.filter(t => t.trim()).join(', ')),
        line('What it means to you', x.chain.filter(t => t.trim()).join(' → ')),
        h('div.fr-acts',
          h('button.tc-write', { type: 'button', on: { click: () => start(x) } }, ic('edit'), h('span', 'Edit')),
          h('button.tc-write', { type: 'button', on: { click: () => io.ladder(x.id) } }, ic('warning'), h('span', 'Test it')),
          h('button.tc-write', { type: 'button', on: { click: () => {
            const undo = io.remove(x.id); open.delete(x.id); paint(); count();
            toast('Fear deleted', { label: 'Undo', run: () => { undo(); if (listing && alive()) { paint(); count(); } } });
          } } }, ic('trash'), h('span', 'Delete'))));
    }
    function card(x, arriving, i) {
      const shown = open.has(x.id);
      let from = null; // where the press began: a card that was dragged does not also open
      const lift = (e, item) => {
        from = [e.clientX, e.clientY];
        startDrag(e, { item, list: item.parentNode, lists: lanes, scroller: main, host: el, parts: () => [item.querySelector('.fr-card')], onDrop: (index, lane) => move(x.id, lane.dataset.state, index) });
      };
      const toggle = e => {
        if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 4 && e.detail) return;
        open.has(x.id) ? open.delete(x.id) : open.add(x.id); paint(); el.querySelector(`[data-id="${x.id}"] .fr-card`)?.focus();
      };
      const item = h('article', { 'data-id': x.id, 'data-card': '', class: arriving ? 'fr-in' : '', style: `--heat:${HEAT[(x.heat || 1) - 1]};animation-delay:${i * 80}ms` },
        h('button.fr-grip', { type: 'button', 'aria-label': `Move: ${x.title}. Arrow keys move it`, html: icon('grip', 14), on: { pointerdown: e => lift(e, item), keydown: e => keys(e, x) } }),
        h('button.fr-card', { type: 'button', 'aria-expanded': String(shown), on: { pointerdown: e => { from = [e.clientX, e.clientY]; if (e.pointerType === 'mouse') lift(e, item); }, click: toggle } },
          h('span.fr-n', { 'aria-label': `Strength ${x.heat} of 5` }, String(x.heat)),
          h('span.fr-title', h('span', x.title), h('span.fr-open', { 'aria-hidden': 'true', html: icon('chevron-down', 14) }))),
        shown && detail(x));
      return item;
    }
    function paint(arriving) {
      STATES.forEach(([state], n) => lanes[n].replaceChildren(...column(io.list(), state).map((x, i) => card(x, arriving, i + n))));
    }
    const lineEnd = cls => h(`i.fr-line-${cls}`, { 'aria-hidden': 'true' });
    count();
    paint(true);
    main.replaceChildren(h('div.fr-board', STATES.map(([state, name], n) => h('section.fr-lane', { 'aria-label': name },
      n ? [lineEnd('up'), h('i.fr-cross', { 'aria-hidden': 'true' }), lineEnd('down')] : null,
      h('h3.fr-in', { style: `animation-delay:${n * 80}ms` }, name), lineEnd('across'), lanes[n]))));
  }

  async function play() {
    for (const part of [back, title, bar]) { if (!alive()) return; show(part); await beat(); }
    g.showOff(el);
  }

  let started = false;
  return {
    el,
    update() {
      const born = io.born();
      age.hidden = !born; age.textContent = born ? `Age ${NOW - born} · Are you happy now?` : '';
      if (!started) {
        started = true;
        const draft = draftFear(io.list());
        if (draft || !liveFears(io.list()).length) { f = draft || blankFear(`f${Math.random().toString(36).slice(2, 9)}`); record(); } else list();
        play();
      }
    },
    async leave() {
      el.style.pointerEvents = 'none'; age.hidden = true;
      await away([['wipe', [back, title, bar, ...(add.hidden ? [] : [add, cap]), ...(later.hidden ? [] : [later])]], ['wipe', parts()], ['shrink', steps]]);
    },
    destroy() { g.destroy(); age.remove(); el.remove(); },
  };
}
