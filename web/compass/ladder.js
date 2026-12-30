// The Worst-Case Ladder: "Test your fears against what is true". One thing at a time: name the worry, climb down one
// "and then what?" at a time to the worst of it, check each rung against the facts, then say what you would do at the
// bottom. What is kept is the ladder, how far the facts go, and how strong it felt before and after. A fear from the
// Fear list can be carried over. Data: ladder-data.js. Nothing is sent to the AI.
import { h, icon, toast } from '../ui.js';
import { backButton, sayBack, HOME } from './back.js';
import { game, late, show, away } from '../game.js';
import { play as sound } from '../sound.js';
import { leftEmpty } from '../rows.js';
import { HEAT, liveFears } from './fear-data.js';
import { ODDS, MIN_RUNGS, MAX_RUNGS, lines, blankRung, blankLadder, fromFear, liveLadders, draftLadder, ladderOf, written, checked, reach, verdict, resume } from './ladder-data.js';

const STAGES = { name: 'The worry', climb: 'Climb down', test: 'Check each rung', bottom: 'At the bottom' };
const said = t => !!String(t ?? '').trim();
const ic = (name, size = 14) => h('span.tc-ic', { html: icon(name, size) });
const newId = () => `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** `io`: { list(), fears(), save(ladder, field, text), remove(id) -> undo, back() }. `fearId` is a fear sent over to be
 * tested. Returns { el, update(), leave(), destroy() }. */
export function createLadder(io, fearId = '') {
  const g = game(), { beat, alive } = g;
  let l = null, stage = '', rung = 0, busy = false;

  const back = late(backButton(() => (stage !== 'list' && liveLadders(io.list()).length ? swap(list) : io.back())));
  const title = late(h('h2.tc-title', 'Worst-Case Ladder'));
  const pixels = h('div.tc-pixels', { 'aria-hidden': 'true' }, Array.from({ length: 24 }, (_, i) => h('i' + ('110011001100001100110011'[i] === '1' ? '' : '.no'), { style: `animation-delay:${(i * 7 % 11) * 320}ms` })));
  const main = h('div.tc-main.wl-main');
  const el = h('div.tc.wl', h('header.tc-top', back, title, pixels), main);

  const keep = (field, text) => { l.at = Date.now(); io.save(l, field, text); };

  /** What is on show leaves, then `build` makes the next. */
  async function swap(build) {
    if (busy) return;
    busy = true; el.style.pointerEvents = 'none';
    const undo = await away([['wipe', [...main.firstElementChild?.children || []]]]);
    busy = false; el.style.pointerEvents = '';
    if (!alive()) return;
    undo(); build(); main.scrollTop = 0;
  }
  const to = (next, at = 0) => swap(() => { stage = next; rung = at; record(); });
  function start(ladder) {
    l = ladder;
    ({ stage, rung } = l.done ? { stage: 'climb', rung: 0 } : resume(l));
    swap(record);
  }

  // ---------- parts ----------
  function input(value, set, props) {
    const box = h('input', { type: 'text', autocomplete: 'off', maxlength: 200, ...props });
    box.value = value;
    box.addEventListener('input', () => set(box.value));
    return box;
  }
  const onEnter = (box, run) => box.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(); } });
  /** Show `node` once `due`; it stays, so nothing vanishes while a word is being rewritten. */
  function reveal(node, due, quiet) {
    if (!due || !node.hidden) return;
    node.hidden = false; node.classList.add('wl-in');
    if (!quiet) sound('progress');
  }
  /** A row of five squares: how strong it feels. */
  function strength(field, ask, after) {
    const squares = HEAT.map((color, i) => h('button.wl-level', { type: 'button', style: `--heat:${color}`, 'aria-label': `${ask} ${i + 1} of 5`, 'data-sound': 'none', on: { click: () => {
      l[field] = i + 1; sound('dialog', { transpose: i * 2 }); keep(field); paint(); after();
    } } }, String(i + 1)));
    const paint = () => squares.forEach((b, i) => b.setAttribute('aria-pressed', String(l[field] === i + 1)));
    paint();
    return h('div.wl-rate', h('p.wl-ask', ask), h('div.wl-levels', { role: 'group', 'aria-label': ask }, squares), h('p.wl-fine', '1 is mild, 5 is overwhelming.'));
  }
  /** Lines you add one under another (docs/DESIGN-SYSTEM.md, "Rows you add"). `list` is changed in place. */
  function many(list, field, label, hint, after) {
    const rows = h('div.wl-many'), plus = h('button.wl-plus', { type: 'button', 'aria-label': `Add another: ${label}`, html: icon('plus', 14) });
    if (!list.length) list.push('');
    for (let i = list.length - 1; i >= 0 && list.length > 1; i--) if (!list[i].trim()) list.splice(i, 1);
    const at = node => [...rows.children].indexOf(node);
    const paint = () => { plus.disabled = !list.at(-1)?.trim() || list.length >= 8; };
    const name = () => [...rows.children].forEach((r, i) => r.setAttribute('aria-label', `${label} ${i + 1}`));
    function make(value) {
      const box = input(value, v => { list[at(box)] = v; keep(`${field}${at(box)}`, v); paint(); after(); }, { class: 'wl-in', placeholder: hint });
      onEnter(box, () => { if (box.value.trim()) under(at(box)); });
      leftEmpty(box, () => !box.value.trim() && rows.children.length > 1, async () => {
        await away([['wipe', box]]);
        if (!box.isConnected || box.value.trim() || document.activeElement === box || rows.children.length < 2) return box.getAnimations().forEach(a => a.cancel());
        list.splice(at(box), 1); box.remove(); name(); paint(); keep(field);
      });
      return box;
    }
    function under(i) {
      const next = rows.children[i + 1];
      if (next && !next.value.trim()) return next.focus();
      if (list.length >= 8) return;
      const box = make('');
      list.splice(i + 1, 0, '');
      rows.insertBefore(box, next || null);
      name(); paint(); sound('add'); box.focus();
    }
    plus.addEventListener('click', () => under(list.length - 1));
    rows.append(...list.map(make));
    name(); paint();
    return h('section.wl-list', h('h4', label), rows, plus);
  }
  /** The step before on the left, on to the next on the right. */
  const nav = (before, label, run) => h('div.wl-nav.wl-in',
    before ? h('button.wl-back', { type: 'button', on: { click: before } }, ic('back'), h('span', 'Back')) : h('span'),
    h('button.wl-on', { type: 'button', on: { click: run } }, h('span', label), ic('right')));
  const chip = (n, of) => h('p.wl-step', `Step ${n} of 4 // ${of}`);

  // ---------- 1: the worry ----------
  function nameIt() {
    const rate = strength('before', 'How strong does it feel?', () => check());
    const on = nav(null, 'Next', () => to('climb'));
    rate.hidden = on.hidden = true;
    const box = input(l.title, v => { l.title = v; keep('title', v); check(); }, { class: 'wl-name', placeholder: 'e.g. I will mess up the presentation', 'aria-label': 'What you are afraid will happen', maxlength: 160 });
    onEnter(box, () => { check(); rate.querySelector('button')?.focus(); });
    box.addEventListener('change', () => check());
    let wait = 0;
    box.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(() => check(false, true), 400); });

    // fears already written down, and not yet on a ladder, can be carried over while the box is empty
    const fears = liveFears(io.fears()).filter(f => !ladderOf(io.list(), f.id));
    const bring = fears.length ? h('div.wl-bring', h('p.wl-fine', 'Or bring one over from your Fear list.'),
      h('div.wl-chips', fears.map(f => h('button.wl-fear', { type: 'button', on: { click: () => start(fromFear(newId(), f)) } }, f.title)))) : null;

    function check(quiet, typing) {
      if (bring) bring.hidden = said(l.title);
      // the rating waits for a pause in the typing, not for the first letter
      if (!typing || l.title.trim().length > 3) reveal(rate, said(l.title), quiet);
      reveal(on, said(l.title) && !!l.before, true);
      on.querySelector('.wl-on').disabled = !(said(l.title) && l.before);
    }
    queueMicrotask(() => { check(true); if (!l.title) box.focus(); });
    return h('div.wl-col', chip(1, STAGES.name), h('h3.wl-q', 'What are you afraid will happen?'), box, bring, rate, on);
  }

  // ---------- 2: climb down ----------
  function climb() {
    if (!l.rungs.length) l.rungs.push(blankRung());
    const rungs = l.rungs;
    const stack = h('div.wl-rungs'), more = h('button.wl-plus.wl-more', { type: 'button', 'aria-label': 'Add another rung' }, ic('plus'), h('span', 'And then what?'));
    const on = nav(() => to('name'), 'Check the rungs', () => to('test', 0));
    const hint = h('p.wl-fine');
    const at = node => [...stack.children].indexOf(node);
    function paint() {
      const n = written(l).length;
      [...stack.children].forEach((row, i) => {
        row.firstChild.textContent = String(i + 1);
        row.lastChild.setAttribute('aria-label', `Rung ${i + 1}`);
      });
      more.disabled = !rungs.at(-1)?.t.trim() || rungs.length >= MAX_RUNGS;
      on.querySelector('.wl-on').disabled = n < MIN_RUNGS;
      hint.textContent = n < MIN_RUNGS ? 'At least two rungs. The last one is the worst of it.' : rungs.length >= MAX_RUNGS ? 'That is as far as this ladder goes.' : 'The last one is the worst of it. Stop when you get there.';
    }
    function make(r) {
      const box = input(r.t, v => { r.t = v; keep(`rung${rungs.indexOf(r)}`, v); paint(); }, { placeholder: rungs.indexOf(r) ? 'And then what?' : 'If it happens, what comes first?' });
      const row = h('div.wl-rung.wl-in', h('b', { 'aria-hidden': 'true' }), box);
      onEnter(box, () => { if (box.value.trim()) under(at(row)); });
      // a rung left empty goes, unless facts were already written against it
      leftEmpty(row, () => !box.value.trim() && !checked(r) && stack.children.length > 1, async () => {
        await away([['wipe', row]]);
        if (!row.isConnected || box.value.trim() || row.contains(document.activeElement) || stack.children.length < 2) return row.getAnimations().forEach(a => a.cancel());
        rungs.splice(at(row), 1); row.remove(); paint(); keep('rungs');
      });
      return row;
    }
    function under(i) {
      const next = stack.children[i + 1];
      if (next && !next.lastChild.value.trim()) return next.lastChild.focus();
      if (rungs.length >= MAX_RUNGS) return;
      const r = blankRung();
      rungs.splice(i + 1, 0, r);
      const row = make(r);
      stack.insertBefore(row, next || null);
      paint(); sound('add'); row.lastChild.focus();
    }
    more.addEventListener('click', () => under(rungs.length - 1));
    for (const r of rungs) stack.append(make(r));
    paint();
    queueMicrotask(() => { if (!rungs[0].t) stack.querySelector('input')?.focus(); });
    return h('div.wl-col', chip(2, STAGES.climb), h('h3.wl-q', 'And then what?'),
      h('div.wl-ladder', h('p.wl-top', l.title), stack), more, hint, on);
  }

  // ---------- 3: check each rung ----------
  function test() {
    const rungs = written(l);
    rung = Math.min(Math.max(rung, 0), rungs.length - 1);
    const r = rungs[rung], n = l.rungs.indexOf(r), last = rung === rungs.length - 1;
    const map = h('nav.wl-map.wl-in', { 'aria-label': 'Rungs' }, rungs.map((x, i) => h(`button${i === rung ? '.on' : ''}`, {
      type: 'button', style: x.odds ? `--heat:${ODDS[x.odds - 1][1]}` : null, class: x.odds ? 'rated' : '', 'aria-current': i === rung ? 'step' : null,
      'aria-label': `Rung ${i + 1}: ${x.t}`, on: { click: () => i !== rung && to('test', i) },
    }, h('b', String(i + 1)), h('span', x.t))));
    const judge = h('div.wl-judge', h('p.wl-ask', 'On those facts, how likely is this step?'));
    const on = nav(() => (rung ? to('test', rung - 1) : to('climb')), last ? 'To the bottom' : 'Next rung', () => (last ? to('bottom') : to('test', rung + 1)));
    const chips = ODDS.map(([word, color], i) => h('button.wl-odds', { type: 'button', style: `--heat:${color}`, 'data-sound': 'none', on: { click: () => {
      r.odds = i + 1; keep('odds'); sound('dialog', { transpose: i * 2 }); paint();
    } } }, word));
    judge.append(h('div.wl-chips', { role: 'group', 'aria-label': 'How likely' }, chips));
    judge.hidden = true;
    function paint(quiet) {
      chips.forEach((c, i) => c.setAttribute('aria-pressed', String(r.odds === i + 1)));
      const dot = map.children[rung];
      dot.classList.toggle('rated', !!r.odds);
      if (r.odds) dot.style.setProperty('--heat', ODDS[r.odds - 1][1]);
      reveal(judge, checked(r) || !!r.odds, quiet);
      on.querySelector('.wl-on').disabled = !r.odds;
    }
    const lists = h('div.wl-two.wl-in',
      many(r.for, `for${n}-`, 'What says it would happen', 'e.g. it has happened before', () => paint()),
      many(r.against, `against${n}-`, 'What says it might not', 'e.g. I have got through this before', () => paint()));
    paint(true);
    return h('div.wl-test', chip(3, STAGES.test), map,
      h('div.wl-card.wl-in', h('small', `Rung ${rung + 1} of ${rungs.length}`), h('p', r.t)),
      h('p.wl-fine', 'Only what you know to be true. A feeling is not a fact.'), lists, judge, on);
  }

  // ---------- 4: the bottom ----------
  function bottom() {
    const rungs = written(l), worst = rungs.at(-1);
    const truthBox = input(l.truth, v => { l.truth = v; keep('truth', v); check(); }, { class: 'wl-line', 'aria-label': 'What you now think is most likely', placeholder: 'e.g. A rough ten minutes, then it is over', maxlength: 240 });
    const truth = h('div.wl-rate', h('p.wl-ask', 'Knowing all that, what do you think is most likely?'), truthBox);
    const rate = strength('after', 'How strong does it feel now?', () => check());
    const save = h('button.wl-save', { type: 'button', 'data-sound': 'none', on: { click: () => {
      l.plan = lines(l.plan);
      l.done = true; keep('done'); sound('done'); swap(() => view(l));
    } } }, ic('check'), h('span', l.done ? 'Save changes' : 'Keep this ladder'));
    truth.hidden = rate.hidden = save.hidden = true;
    function check(quiet) {
      reveal(truth, lines(l.plan).length > 0 || said(l.truth), quiet);
      reveal(rate, said(l.truth) || !!l.after, true);
      const ready = lines(l.plan).length > 0 && !!l.after;
      reveal(save, ready || l.done, quiet);
      save.disabled = !ready;
    }
    onEnter(truthBox, () => rate.querySelector('button')?.focus());
    const plan = many(l.plan, 'plan', 'What you would do, and who you would call', 'e.g. tell Sam the same evening', () => check());
    check(true);
    return h('div.wl-col', chip(4, STAGES.bottom), h('h3.wl-q', 'Say it did happen.'),
      h('div.wl-card.worst', h('small', 'The worst of it'), h('p', worst?.t || l.title)),
      plan, truth, rate, save,
      h('div.wl-nav', h('button.wl-back', { type: 'button', on: { click: () => to('test', rungs.length - 1) } }, ic('back'), h('span', 'Back'))));
  }

  function record() {
    sayBack(back, liveLadders(io.list()).length ? 'Your ladders' : HOME);
    main.replaceChildren({ name: nameIt, climb, test, bottom }[stage]());
  }

  // ---------- a kept ladder, standing ----------
  function view(ladder) {
    l = ladder; stage = 'view';
    sayBack(back, 'Your ladders');
    const rungs = written(l), holds = reach(l);
    const facts = (label, list) => lines(list).length ? h('div.wl-facts', h('b', label), h('ul', lines(list).map(t => h('li', t)))) : null;
    const stack = rungs.flatMap((r, i) => [
      // where the facts stop: a line across the ladder
      i === holds && holds > 0 ? h('p.wl-stop.wl-in', 'The facts hold up to here') : null,
      h('article.wl-kept.wl-in', { style: `--heat:${r.odds ? ODDS[r.odds - 1][1] : '#D9D9D9'};animation-delay:${Math.min(i, 8) * 80}ms` },
        h('header', h('b', String(i + 1)), h('p', r.t), h('em', r.odds ? ODDS[r.odds - 1][0] : 'Not judged')),
        facts('Says it would', r.for), facts('Says it might not', r.against)),
    ]);
    const felt = l.before && l.after ? h('div.wl-felt', h('span', 'How strong it felt'), h('b', { style: `--heat:${HEAT[l.before - 1]}` }, String(l.before)), ic('right'), h('b', { style: `--heat:${HEAT[l.after - 1]}` }, String(l.after))) : null;
    main.replaceChildren(h('div.wl-col',
      h('h3.wl-q', l.title),
      h('p.wl-verdict.wl-in', verdict(l)),
      h('div.wl-ladder', stack),
      lines(l.plan).length ? h('div.wl-keep.wl-in', h('b', 'If it happens'), h('ul', lines(l.plan).map(t => h('li', t)))) : null,
      said(l.truth) ? h('div.wl-keep.wl-in', h('b', 'Most likely'), h('p', l.truth)) : null,
      felt,
      h('div.tc-acts.wl-acts',
        h('button.tc-write', { type: 'button', on: { click: () => to('climb') } }, ic('edit'), h('span', 'Go over it again')),
        h('button.tc-write', { type: 'button', 'data-sound': 'delete', on: { click: () => {
          const gone = l, undo = io.remove(gone.id);
          swap(list);
          toast('Ladder deleted', { label: 'Undo', run: () => { undo(); if (stage === 'list' && alive()) list(); } });
        } } }, ic('trash'), h('span', 'Delete')))));
  }

  // ---------- the ones kept ----------
  function list() {
    stage = 'list'; l = null;
    sayBack(back);
    const all = liveLadders(io.list()), draft = draftLadder(io.list());
    main.replaceChildren(h('div.wl-col',
      h('h3.wl-q', 'Your ladders'),
      h('button.wl-add.wl-in', { type: 'button', on: { click: () => start(blankLadder(newId())) } }, ic('plus'), h('span', 'Test another fear')),
      draft ? h('button.wl-item.draft.wl-in', { type: 'button', on: { click: () => start(draft) } }, h('b', draft.title), h('small', 'Not finished. Carry on.')) : null,
      all.slice().reverse().map((x, i) => h('button.wl-item.wl-in', { type: 'button', style: `--heat:${HEAT[(x.after || 1) - 1]};animation-delay:${Math.min(i, 8) * 80}ms`, on: { click: () => swap(() => view(x)) } },
        h('b', x.title), h('small', verdict(x)),
        x.before && x.after ? h('span', { 'aria-label': `Strength went from ${x.before} to ${x.after} of 5` }, `${x.before} → ${x.after}`) : null))));
  }

  /** The first screen: the fear sent over, else what was left half done, else the kept ones. */
  function open() {
    const sent = fearId && liveFears(io.fears()).find(f => f.id === fearId);
    if (sent) {
      const had = ladderOf(io.list(), sent.id);
      if (had?.done) return view(had);
      l = had || fromFear(newId(), sent);
    } else if (draftLadder(io.list())) l = draftLadder(io.list());
    else if (liveLadders(io.list()).length) return list();
    else l = blankLadder(newId());
    ({ stage, rung } = resume(l));
    record();
  }

  async function play() {
    for (const part of [back, title]) { if (!alive()) return; show(part); await beat(); }
    g.showOff(el);
  }

  let started = false;
  return {
    el,
    /** Called once it is on the page, and again whenever the data may have changed elsewhere. */
    update() {
      if (!started) { started = true; open(); play(); return; }
      // never pull the page from under a word being written
      if (stage === 'list' && !busy) list();
    },
    async leave() {
      el.style.pointerEvents = 'none';
      await away([['wipe', [back, title]], ['wipe', [...main.firstElementChild?.children || []]]]);
    },
    destroy() { g.destroy(); el.remove(); },
  };
}
