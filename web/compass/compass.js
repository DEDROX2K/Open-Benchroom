// Blindspot: the second side of the app. It slides in beside Benchroom under the same top bar, and keeps its own place,
// so going back and forth loses nothing on either side.
import { h, icon, dropdown, toast } from '../ui.js';
import { clip } from '../icon-life.js';
import { confirmDialog } from '../dialog.js';
import { tune } from '../sound.js';
import { logoSvg } from '../logo-anim.js';
import { typer } from '../typer.js';
import { addNoticeSource, pokeNotify, remindersOn } from '../notify.js';
import * as auth from '../auth.js';
import * as store from './store.js';
import { aiReady, followUp, moreQuestions, rehearse, suggestLinks } from './ai.js';
import { createRehearsal } from './rehearse.js';
import { emptyRehearse } from './rehearse-data.js';
import { STAGES, STAGE_NAMES, STAGE_LINES, PERIODS, PERIOD_PARTS, REQUIRED, LIBRARY, CHECKIN_REQUIRED, CHECKIN_OPTIONAL } from './questions.js';
import { createReview } from './review.js';
import { createLetters } from './letters.js';
import { waiting as unopened } from './letters-data.js';
import { createCompare } from './compare.js';
import { emptyCompare } from './compare-data.js';
import { hasCycle, keepCycle, keepWeek, passedWeeks, latest } from './review-data.js';
import { newCycle, currentCycle, cycleEnd, nextStartOf, phaseOf, liveLoops, weekStates, dueCheckin, nextCheckin, wordCount, ymd, fromYmd, addDays } from './model.js';
import { crisisCount, hasCrisis, crisisLine } from './safety.js';
import { startDrag } from './drag.js';
import { startOnboarding } from './onboard.js';
import { createHome } from './home.js';
import { createLoopMap } from './loopmap.js';
import { createCalibration } from './calibrate.js';
import { createFear } from './fear.js';
import { liveFears } from './fear-data.js';
import { createFeelings } from './feelings.js';
import { liveClimbs } from './feelings-data.js';
import { createLadder } from './ladder.js';
import { liveLadders } from './ladder-data.js';
import { createSides } from './sides.js';
import { createEnergy } from './energy.js';
import { STATEMENTS, emptyCalibration, complete, scores, calibrated } from './traits.js';
import { createSectors } from './sectors.js';
import { SECTORS, emptySectors } from './sectors-data.js';
import { createLife } from './life.js';
import { emptyTimeline } from './life-data.js';
import { createMap } from './map.js';
import { emptyMap, flowList, FIRST } from './map-data.js';
import { createFlows } from './map-home.js';
import { waiting } from '../loading.js';
import { hoverBrackets } from '../focus.js';
import { welcomeCut } from '../welcome-cut.js';

const SIDE = 'benchroom.side', VIEW = 'benchroom.compass.view', HOLD = 'benchroom.compass.hold', NAME = 'benchroom.compass.name', REMINDED = 'benchroom.compass.reminded';
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const S = store.state;
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const day = s => fromYmd(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const when = d => `${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export function installCompass(host) {
  let view = { screen: 'home', cycle: '', week: '', library: false, ...read(VIEW, {}) };
  let open = false, started = false, renderSeq = 0;
  let intro = null, introDone = false; // the way in starts from the home's Start button, once each time the app is loaded
  const scrolls = {}, seen = new Map(), timers = new Map(), openPeriods = new Set([1]), proposals = { list: [], busy: false };

  const status = h('span.cm-status');
  const nav = h('nav.cm-nav', { 'aria-label': 'Blindspot screens' });
  const pauseBtn = h('button.btn.sm.ghost', { type: 'button', on: { click: () => { S.data.paused = !S.data.paused; store.saveSettings(); pokeNotify(); render(); } } });
  const body = h('div.cm-body');
  // the way back on the plain screens: to Blindspot home, and from there to Benchroom
  const headBack = h('button.btn.sm.ghost.cm-back', { type: 'button', on: { click: () => (atTop() ? toBenchroom() : go('home', { cycle: '' })) } }, h('span', { html: icon('chevron-left', 14) }), h('span', 'Blindspot home'));
  const atTop = () => view.screen === 'home' || !!S.data.paused;
  const scroller = h('div.cm-scroll', h('div.cm-col',
    h('header.cm-head',
      headBack,
      h('h1', 'Blindspot'), status, pauseBtn),
    nav, body));
  const drawer = h('aside.cm-lib', { 'aria-label': 'Card library', hidden: true });
  const safety = h('div.cm-safety', { role: 'alertdialog', 'aria-modal': 'true', 'aria-label': 'Blindspot is paused', hidden: true });
  const side = h('div.cm-side', { inert: true }, scroller, drawer, safety);
  // the styles need to know a file is open; asked of :has() it slowed every page in the app
  new MutationObserver(() => document.body.classList.toggle('cm-tc', !!side.querySelector('.tc'))).observe(side, { childList: true, subtree: true });
  document.body.append(side);
  hoverBrackets(side, '.cmb-card, .cmh-tile, .cmh-review'); // the ways in are taken hold of, faintly
  // the switch between the two sides (user, 2026-12-31): both are always there to see, the one you are on lit
  const side_ = (name, pic, go) => h('button.cm-side-btn', { type: 'button', title: name, 'aria-label': name, on: { click: go } },
    h('span.cm-side-pic', { 'aria-hidden': 'true', html: pic }));
  const toBench = side_('Benchroom', logoSvg({ height: 14, fill: 'currentColor' }), () => { if (open) toBenchroom(); });
  const toCompass = side_('Blindspot', icon('compass', 14), () => { if (!open) enterCompass(); });
  const toggle = h('div.cm-toggle', { role: 'group', 'aria-label': 'Benchroom or Blindspot' }, toBench, toCompass);
  document.querySelector('header.chrome .bell')?.before(toggle);
  // the house goes home on whichever side you are: on Blindspot's, it is Blindspot's home (asked before the bar's own handler)
  document.querySelector('header.chrome .bar-mark')?.addEventListener('click', e => {
    if (!open) return;
    e.stopImmediatePropagation();
    endIntro(); go('home', { cycle: '' }); scroller.scrollTop = 0;
  }, true);

  // a question the model has just asked is written out; an older one is simply there
  let justAsked = '';
  const asked = text => {
    const p = h('p', text);
    if (text === justAsked) { justAsked = ''; typer(p, t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')).finish(text); }
    return p;
  };
  const saveView = () => localStorage.setItem(VIEW, JSON.stringify(view));
  const paintToggle = () => {
    toBench.setAttribute('aria-pressed', String(!open)); toCompass.setAttribute('aria-pressed', String(open));
  };
  paintToggle();
  const paintStatus = () => { status.textContent = S.status; };

  function endIntro() {
    intro?.destroy(); intro = null; scroller.inert = false; document.body.classList.remove('cm-game');
  }
  function playIntro() {
    if (intro || introDone) return;
    intro = startOnboarding({ name: localStorage.getItem(NAME) || '', onNo: () => leaveIntro(), onName: name => localStorage.setItem(NAME, name), onDone: () => { introDone = true; endIntro(); go('map', { cycle: '' }); } });
    side.append(intro.el); scroller.inert = true; document.body.classList.add('cm-game');
  }
  addEventListener('keydown', e => { if (e.key === 'Escape' && open && intro) leaveIntro(); });

  // "No", or Escape, on the way in: back to the home it was started from
  function leaveIntro() { endIntro(); render(); }
  // the Blindspot button always lands on the home; a notification or a reload keeps its own screen
  function enterCompass() { view = { ...view, screen: 'home', cycle: '' }; saveView(); home?.el.remove(); tune('Settle'); show(toCompass); } // taken off so it arrives afresh
  // `from`: the button pressed, if one was: the switch is then made behind the welcome cut; without one it is simply there
  async function show(from) {
    open = true; localStorage.setItem(SIDE, 'compass');
    const arrive = () => {
      document.body.classList.add('compass-open'); side.inert = false; document.getElementById('app').inert = true; paintToggle();
      render();
    };
    if (from) welcomeCut(arrive, { name: 'Welcome to Blindspot' }); else arrive();
    store.refreshDocs();
    if (!started) load().catch(e => { if (!(e instanceof auth.AuthError)) toast(`Blindspot couldn’t load: ${e.message}`); });
    hold(view.screen);
  }
  // Blindspot's files are read once. A screen opened before they are here waits for them behind the loading screen.
  let arriving = null;
  function load() {
    started = true;
    arriving = store.load().catch(e => { started = false; throw e; }).finally(() => { arriving = null; snapshotWords(); });
    return arriving;
  }
  const TITLES = { home: 'Blindspot', loop: 'Loop Map', calibration: 'Calibration', fear: 'Fear', feelings: 'Feeling Ladder', ladder: 'Worst-Case Ladder', sides: 'Light and shadow', energy: 'Energy Ledger', sectors: 'Sector Grid', life: 'Life Timeline', review: 'Review', letter: 'Letters', map: 'Throughline', compare: 'Comparison Trace', rehearse: 'Rehearsal Room', timeline: 'Dates', checkin: 'Check-in', ...STAGE_NAMES };
  const hold = screen => { if (arriving && !intro) waiting(TITLES[screen] || 'Blindspot', arriving, { back: () => close() }).catch(() => {}); };
  const toBenchroom = () => close(toBench);
  function close(from) {
    if (!open) return;
    open = false; localStorage.setItem(SIDE, 'app');
    const leave = () => {
      endIntro(); document.body.classList.remove('compass-open'); side.inert = true; document.getElementById('app').inert = false; paintToggle();
    };
    if (from instanceof Element) welcomeCut(leave, { name: 'Welcome to Benchroom' }); else leave();
    store.flush();
  }
  // the screen on show leaves before the next one comes; a second choice made meanwhile replaces the first
  let pending = null;
  function go(screen, more = {}) {
    if (pending) { pending = [screen, more]; return; }
    const from = open && screen !== view.screen && [home, loops, calibration, sectors, life, fear, feelings, ladder, sides, energy, review, letters, map, compare, rehearsal].find(x => x?.el.isConnected);
    if (!from) return enter(screen, more);
    pending = [screen, more];
    hold(screen);
    from.leave().then(() => { const to = pending; pending = null; enter(...to); });
  }
  function enter(screen, more) {
    scrolls[view.screen] = scroller.scrollTop;
    view = { ...view, library: false, ...more, screen }; saveView(); proposals.list = [];
    render();
    scroller.scrollTop = scrolls[screen] || 0;
  }

  // The cycle on screen: the current one, or an earlier one picked from the history.
  const shown = () => S.data.cycles.find(c => c.id === view.cycle) || currentCycle(S.data);
  const changed = c => { store.save(c); pokeNotify(); };

  // ---------- safety ----------
  function showSafety() {
    const line = crisisLine(Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.language);
    localStorage.setItem(HOLD, '1');
    safety.replaceChildren(h('div.cm-safety-box',
      h('h2', 'Let’s stop here for a moment.'),
      h('p', 'What you have written is saved. Nothing is lost.'),
      h('p', 'If you are thinking about hurting yourself or about not going on, please talk to a person now.'),
      h('p.cm-line', h('b', line.name), h('span', line.number)),
      h('p', 'If you are in immediate danger, call your local emergency number.'),
      h('div.cm-acts',
        h('button.btn', { type: 'button', on: { click: () => close() } }, 'Leave Blindspot'),
        h('button.btn.ghost', { type: 'button', on: { click: () => { localStorage.removeItem(HOLD); safety.hidden = true; } } }, 'I want to carry on'))));
    safety.hidden = false;
  }
  function watch(key, text) {
    clearTimeout(timers.get(key));
    timers.set(key, setTimeout(() => { const n = crisisCount(text), before = seen.get(key) || 0; seen.set(key, n); if (n > before) { showSafety(); render(); } }, 700));
  }

  // ---------- a writing box ----------
  const grow = ta => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight + 2}px`; };
  function box(c, kind, d, heading, label, { rows = 3, onText } = {}) {
    const ta = h('textarea.field.cm-text', { rows, 'aria-label': label, placeholder: 'Write here', disabled: !d.doc });
    ta.value = store.answer(d, heading);
    const key = `${c.id}/${kind}/${heading}`;
    if (d.doc && !seen.has(key)) seen.set(key, crisisCount(ta.value));
    ta.addEventListener('input', () => { grow(ta); const page = c.docs[kind]; if (page && !location.hash.includes(encodeURIComponent(page))) host.dropView('page', page); /* an open copy in Pages is read again */ store.write(c, kind, d, heading, ta.value.trim() ? ta.value : ''); watch(key, ta.value); onText?.(); });
    requestAnimationFrame(() => grow(ta));
    return ta;
  }

  // ---------- cards ----------
  const cardsOf = (c, stage) => (c.cards[stage] ||= { picked: [], order: [], aside: [], follow: {} });
  const allQuestions = () => [...STAGES.flatMap(s => [...REQUIRED[s], ...LIBRARY[s]]), ...(S.data.own || [])];
  const stageCards = (c, stage) => {
    const k = cardsOf(c, stage), by = new Map(allQuestions().map(q => [q.id, q]));
    const ids = [...REQUIRED[stage].map(q => q.id), ...k.picked].filter(id => by.has(id));
    return [...k.order.filter(id => ids.includes(id)), ...ids.filter(id => !k.order.includes(id))].map(id => by.get(id));
  };
  const headingsFor = (c, stage) => [...allQuestions().map(q => q.text), 'Reflection',
    ...Array.from({ length: PERIODS }, (_, i) => [['name', 'Name'], ...PERIOD_PARTS].map(([, l]) => `Period ${i + 1}: ${l}`)).flat(),
    ...Object.values(cardsOf(c, stage).follow).flat().map(q => `Follow-up: ${q}`)];
  const headingsOfCard = (c, stage, q) => [
    ...(q.id === 'past.life' ? Array.from({ length: PERIODS }, (_, i) => PERIOD_PARTS.map(([, l]) => `Period ${i + 1}: ${l}`)).flat() : [q.text]),
    ...(cardsOf(c, stage).follow[q.id] || []).map(f => `Follow-up: ${f}`)];

  function pick(c, stage, id, index) {
    const k = cardsOf(c, stage);
    if (!REQUIRED[stage].some(q => q.id === id) && !k.picked.includes(id)) k.picked.push(id);
    k.aside = k.aside.filter(x => x !== id);
    if (index != null) {
      const order = stageCards(c, stage).map(q => q.id).filter(x => x !== id), live = order.filter(x => !k.aside.includes(x));
      const before = live[index];
      order.splice(before ? order.indexOf(before) : order.length, 0, id);
      k.order = order;
    }
    changed(c); render();
  }

  function periods(c, stage, d, onText) {
    return Array.from({ length: PERIODS }, (_, i) => {
      const n = i + 1, has = PERIOD_PARTS.some(([, l]) => store.answer(d, `Period ${n}: ${l}`));
      const name = h('input.field.cm-pname', { type: 'text', 'aria-label': `Name of period ${n}`, placeholder: 'Name it (optional)', value: store.answer(d, `Period ${n}: Name`), disabled: !d.doc });
      name.addEventListener('input', () => { store.write(c, stage, d, `Period ${n}: Name`, name.value); watch(`${c.id}/p${n}`, name.value); });
      const open_ = openPeriods.has(n);
      return h('div.cm-period',
        h('div.cm-period-head',
          h('button.cm-fold', { type: 'button', 'aria-expanded': String(open_), on: { click: () => { open_ ? openPeriods.delete(n) : openPeriods.add(n); render(); } } },
            h('span', { html: icon(open_ ? 'chevron-down' : 'chevron-right', 14) }), `Period ${n}`, has ? h('span.cm-mark', { title: 'Has writing', html: icon('check', 14) }) : null),
          name),
        open_ ? PERIOD_PARTS.map(([, label]) => h('label.cm-field', h('span', label), box(c, stage, d, `Period ${n}: ${label}`, `Period ${n}: ${label}`, { rows: 2, onText }))) : null);
    });
  }

  function card(c, stage, d, q, list, onText) {
    const k = cardsOf(c, stage), required = REQUIRED[stage].some(x => x.id === q.id), aside = k.aside.includes(q.id);
    const el = h('article.cm-card', { 'data-card': q.id });
    const act = (label, run, title) => h('button.btn.sm.ghost', { type: 'button', title, on: { click: run } }, label);
    const tools = h('div.cm-card-tools',
      aside ? act('Bring back', () => { k.aside = k.aside.filter(x => x !== q.id); changed(c); render(); }, 'Put it back with the others')
        : act('Set aside', () => { k.aside.push(q.id); changed(c); render(); }, 'Come back to it later'),
      required ? null : act('Put down', () => { k.picked = k.picked.filter(x => x !== q.id); k.aside = k.aside.filter(x => x !== q.id); changed(c); render(); }, 'Take it off the desk. Anything written stays in the page.'));
    const head = h('div.cm-card-head',
      aside ? null : h('button.cm-grip', { type: 'button', title: 'Drag to move', 'aria-label': 'Move this card', html: icon('grip', 14), on: { pointerdown: e => startDrag(e, { item: el, list, scroller, host: side, onDrop: index => pick(c, stage, q.id, index) }) } }),
      h('h3', q.text), tools);
    el.append(head);
    if (aside) return el;
    el.append(...(q.id === 'past.life' ? periods(c, stage, d, onText) : [box(c, stage, d, q.text, q.text, { onText })]));

    const follows = k.follow[q.id] || [];
    for (const f of follows) {
      el.append(h('div.cm-follow',
        asked(f), h('small', 'Asked by the AI model on this computer. It is software, not a person.'),
        box(c, stage, d, `Follow-up: ${f}`, f, { rows: 2, onText: () => { onText?.(); paintAsk(); } }),
        store.answer(d, `Follow-up: ${f}`) ? null : act('Discard question', () => { k.follow[q.id] = follows.filter(x => x !== f); changed(c); render(); })));
    }
    // one follow-up at a time, only once something is written, never on a text that mentions self-harm
    const askSlot = h('div.cm-ask');
    function paintAsk() {
      const written = headingsOfCard(c, stage, q).map(x => store.answer(d, x)).join('\n');
      const waiting = (k.follow[q.id] || []).some(f => !store.answer(d, `Follow-up: ${f}`));
      if (!aiReady(host) || S.data.paused || waiting || !written.trim() || hasCrisis(written)) return askSlot.replaceChildren();
      if (askSlot.firstChild) return;
      const b = h('button.btn.sm', { type: 'button', 'data-ai': true }, h('span', { html: icon('sparkles', 14) }), 'Ask me a follow-up');
      b.addEventListener('click', async () => {
        b.disabled = true; b.firstChild.innerHTML = clip('ai-thinking', { size: 14, loop: true }); b.lastChild.textContent = 'Thinking…';
        try {
          const now = headingsOfCard(c, stage, q).map(x => store.answer(d, x)).filter(Boolean).join('\n\n');
          const f = await followUp(q.text, now);
          if (f) { justAsked = f; (k.follow[q.id] ||= []).push(f); d.known.add(`Follow-up: ${f}`); changed(c); render(); return; }
          toast('The model had no question this time.');
        } catch (e) { toast(`The model couldn’t answer: ${e.message}`); }
        b.disabled = false; b.lastChild.textContent = 'Ask me a follow-up';
      });
      askSlot.append(b);
    }
    el.addEventListener('input', () => { clearTimeout(el._ask); el._ask = setTimeout(paintAsk, 800); });
    paintAsk();
    el.append(askSlot);
    return el;
  }

  // ---------- screens ----------
  async function stageScreen(c, stage, seq) {
    const d = store.openDoc(c, stage, headingsFor(c, stage));
    const paint = () => {
      const k = cardsOf(c, stage), cards = stageCards(c, stage), live = cards.filter(q => !k.aside.includes(q.id)), aside = cards.filter(q => k.aside.includes(q.id));
      const progress = h('p.cm-quiet');
      const count = () => {
        const texts = cards.map(q => headingsOfCard(c, stage, q).map(x => store.answer(d, x)).join(' '));
        progress.textContent = `${texts.filter(t => t.trim()).length} of ${cards.length} cards have writing. ${wordCount(texts.join(' '))} words.`;
      };
      const list = h('div.cm-cards');
      list.append(...live.map(q => card(c, stage, d, q, list, count)));
      const done = c.stages[stage]?.done;
      count();
      return [
        h('div.cm-bar', h('h2', STAGE_NAMES[stage]), h('button.btn.sm', { type: 'button', 'aria-expanded': String(view.library), on: { click: () => { view.library = !view.library; saveView(); render(); } } }, h('span', { html: icon('plus', 14) }), 'Card library')),
        h('p.cm-lead', STAGE_LINES[stage]), progress, list,
        aside.length ? h('section.cm-aside', h('h2', 'Set aside'), aside.map(q => card(c, stage, d, q, null))) : null,
        done
          ? h('section.cm-reflect', h('h2', 'Reflection'), h('p.cm-quiet', 'This stage is done. In a few lines: what do you notice, reading it back?'),
            box(c, stage, d, 'Reflection', 'Reflection'),
            h('div.cm-acts', h('button.btn.sm', { type: 'button', on: { click: () => go('home') } }, 'See it on home'), h('button.btn.sm.ghost', { type: 'button', on: { click: () => { c.stages[stage] = {}; changed(c); render(); } } }, 'Mark as not done')))
          : h('div.cm-acts', h('button.btn.primary', { type: 'button', disabled: !d.doc, on: { click: () => { c.stages[stage] = { done: true, at: ymd(new Date()) }; changed(c); render(); } } }, 'Mark this stage done'),
            h('span.cm-quiet', 'Take as long as you like. You can keep editing afterwards.')),
      ];
    };
    body.replaceChildren(...paint().filter(Boolean));
    if (d.doc) return;
    try { await d.ready; } catch (e) { if (seq === renderSeq) body.prepend(failed(e)); return; }
    if (seq === renderSeq) render();
  }
  const failed = e => h('p.cm-warn', `Couldn’t open your writing: ${e.message}. `, h('button.btn.sm', { type: 'button', on: { click: () => render() } }, 'Try again'));

  function library(c, stage) {
    const k = cardsOf(c, stage), on = new Set(k.picked);
    const list = body.querySelector('.cm-cards');
    const mini = q => {
      const el = h('div.cm-mini', { 'data-card': q.id });
      el.append(h('span', q.text), on.has(q.id) ? h('span.cm-mark', { title: 'On the desk', html: icon('check', 14) })
        : h('button.icon-btn.sm', { type: 'button', title: 'Add to the desk', 'aria-label': 'Add to the desk', html: icon('plus', 14), on: { click: () => pick(c, stage, q.id) } }));
      if (!on.has(q.id)) el.addEventListener('pointerdown', e => { if (!e.target.closest('button') && e.pointerType !== 'touch' && list) startDrag(e, { item: el, list, scroller, host: side, fromOutside: true, onDrop: i => pick(c, stage, q.id, i) }); });
      return el;
    };
    const own = h('input.field', { type: 'text', placeholder: 'Your own question', 'aria-label': 'Your own question', maxlength: 200 });
    const addOwn = (text, where = stage) => { const id = `own.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`; (S.data.own ||= []).push({ id, text, stage: where }); pick(c, stage, id); };
    own.addEventListener('keydown', e => { if (e.key === 'Enter' && own.value.trim()) addOwn(own.value.trim()); });
    const gen = aiReady(host) && !S.data.paused ? h('button.btn.sm', { type: 'button', 'data-ai': true, disabled: proposals.busy, on: { click: async () => {
      proposals.busy = true; render();
      try { proposals.list = await moreQuestions(stage, [...REQUIRED[stage], ...LIBRARY[stage]].map(q => q.text)); if (!proposals.list.length) toast('The model had no new questions this time.'); }
      catch (e) { toast(`The model couldn’t answer: ${e.message}`); }
      proposals.busy = false; render();
    } } }, h('span', { html: proposals.busy ? clip('ai-planning', { size: 14, loop: true }) : icon('sparkles', 14) }), proposals.busy ? 'Thinking…' : 'Generate more') : null;
    const proposed = proposals.list.map(text => {
      const input = h('textarea.field', { rows: 2, 'aria-label': 'Proposed question' }); input.value = text;
      const drop = () => { proposals.list = proposals.list.filter(x => x !== text); };
      return h('div.cm-proposal', input, h('div.cm-acts',
        h('button.btn.sm', { type: 'button', on: { click: () => { const v = input.value.replace(/\s+/g, ' ').trim(); drop(); if (v) addOwn(v); } } }, 'Keep'),
        h('button.btn.sm.ghost', { type: 'button', on: { click: () => { drop(); render(); } } }, 'Discard')));
    });
    const top = drawer.scrollTop;
    drawer.replaceChildren(...[
      h('div.cm-bar', h('h2', 'Cards'), h('button.icon-btn.sm', { type: 'button', title: 'Close', 'aria-label': 'Close the card library', html: icon('x', 14), on: { click: () => { view.library = false; saveView(); render(); } } })),
      h('p.cm-quiet', 'Drag a card onto the desk, or press +.'),
      h('div.cm-own', own, h('button.btn.sm', { type: 'button', on: { click: () => own.value.trim() && addOwn(own.value.trim()) } }, 'Add')),
      gen, gen && proposed.length ? h('p.cm-quiet', 'Suggested by the AI model. Keep, edit or discard each.') : null, ...proposed,
      ...[stage, ...STAGES.filter(s => s !== stage)].flatMap(s => [h('h3', STAGE_NAMES[s]), ...[...LIBRARY[s], ...(S.data.own || []).filter(q => q.stage === s)].map(mini)])].filter(Boolean));
    drawer.scrollTop = top;
  }

  let loops = null;
  const loopRow = id => {
    let r = S.data.loops.find(x => x.id === id);
    if (!r) S.data.loops.push(r = { id, habit: '', lie: '', why: '', solution: '', values: [], level: 0, pos: Math.max(0, ...S.data.loops.map(x => x.pos || 0)) + 1, at: Date.now() });
    return r;
  };
  const touch = (r, patch) => { Object.assign(r, patch, { at: Date.now() }); store.save(); };
  function loopScreen() {
    if (!loops) {
      for (const r of liveLoops(S.data)) for (const f of ['habit', 'lie', 'why', 'solution', 'values']) seen.set(`loop/${r.id}/${f}`, crisisCount([r[f] || ''].flat().join('. '))); // old words don't stop you again
      loops = createLoopMap({
        rows: () => liveLoops(S.data), born: () => S.data.timeline?.born, scroller, host: side, back: () => go('home'),
        change: (id, field, value) => { touch(loopRow(id), { [field]: value }); if (typeof value === 'string') watch(`loop/${id}/${field}`, value); else if (field === 'values') watch(`loop/${id}/values`, value.join('. ')); },
        reorder: ids => { ids.forEach((id, i) => { const r = S.data.loops.find(x => x.id === id); if (r && r.pos !== i + 1) Object.assign(r, { pos: i + 1, at: Date.now() }); }); store.save(); },
        remove: id => {
          const r = S.data.loops.find(x => x.id === id);
          if (!r) return;
          const was = { ...r };
          touch(r, { gone: true, habit: '', trigger: '', lie: '', why: '', solution: '', values: [], level: 0 });
          if (was.habit || was.trigger || was.lie || was.why || was.solution) toast('Loop removed', { label: 'Undo', run: () => { touch(loopRow(id), { ...was, gone: false }); render(); } });
        },
      });
    } else loops.update();
    if (loops.el.parentNode !== body) body.replaceChildren(loops.el);
  }

  let fear = null;
  function fearScreen() {
    const list = () => (S.data.fears ||= []);
    const texts = f => Object.entries({ title: f.title, where: f.where, story: f.story, after: f.after, ...Object.fromEntries(['weaker', 'stronger', 'chain'].flatMap(k => (f[k] || []).map((t, i) => [k + i, t]))) });
    const put = f => { const i = list().findIndex(x => x.id === f.id); if (i < 0) list().push(f); else list()[i] = f; store.save(); };
    if (!fear) {
      for (const f of list()) for (const [field, text] of texts(f)) seen.set(`fear/${f.id}/${field}`, crisisCount(text || '')); // old words don't stop you again
      fear = createFear({
        list, born: () => S.data.timeline?.born, back: () => go('home'),
        save: (f, field, text) => { put(f); if (typeof text === 'string') watch(`fear/${f.id}/${field}`, text); },
        remove: id => {
          const was = list().find(x => x.id === id);
          put({ id, gone: true, at: Date.now() });
          return () => put({ ...was, at: Date.now() });
        },
        ladder: id => { toTest = id; go('ladder'); },
      });
    }
    if (fear.el.parentNode !== body) body.replaceChildren(fear.el);
    fear.update();
  }

  let ladder = null, toTest = ''; // toTest: a fear sent over from its card
  function ladderScreen() {
    const list = () => (S.data.ladders ||= []);
    const texts = l => [['title', l.title], ['truth', l.truth], ...(l.plan || []).map((t, i) => ['plan' + i, t]),
      ...(l.rungs || []).flatMap((r, n) => [['rung' + n, r.t], ...['for', 'against'].flatMap(k => (r[k] || []).map((t, i) => [`${k}${n}-${i}`, t]))])];
    const put = l => { const i = list().findIndex(x => x.id === l.id); if (i < 0) list().push(l); else list()[i] = l; store.save(); };
    if (!ladder) {
      for (const l of list()) for (const [field, text] of texts(l)) seen.set(`ladder/${l.id}/${field}`, crisisCount(text || '')); // old words don't stop you again
      ladder = createLadder({
        list, fears: () => S.data.fears || [], back: () => go('home'),
        save: (l, field, text) => { put(l); if (typeof text === 'string') watch(`ladder/${l.id}/${field}`, text); },
        remove: id => {
          const was = list().find(x => x.id === id);
          put({ id, gone: true, at: Date.now() });
          return () => put({ ...was, at: Date.now() });
        },
      }, toTest);
      toTest = '';
    }
    if (ladder.el.parentNode !== body) body.replaceChildren(ladder.el);
    ladder.update();
  }

  let feelings = null;
  function feelingsScreen() {
    const list = () => (S.data.feelings ||= []);
    const put = x => { const i = list().findIndex(y => y.id === x.id); if (i < 0) list().push(x); else list()[i] = x; store.save(); };
    if (!feelings) {
      for (const x of list()) for (const f of ['own', 'why', 'need']) seen.set(`feelings/${x.id}/${f}`, crisisCount(x[f] || '')); // old words don't stop you again
      feelings = createFeelings({
        list, back: () => go('home'),
        save: (x, field, text) => { put(x); if (typeof text === 'string') watch(`feelings/${x.id}/${field}`, text); },
        remove: id => {
          const was = list().find(x => x.id === id);
          put({ id, gone: true, at: Date.now() });
          return () => put({ ...was, at: Date.now() });
        },
      });
    }
    if (feelings.el.parentNode !== body) body.replaceChildren(feelings.el);
    feelings.update();
  }

  let sides = null;
  function sidesScreen() {
    const list = () => (S.data.sides ||= []);
    const put = p => { const i = list().findIndex(x => x.id === p.id); if (i < 0) list().push(p); else list()[i] = p; store.save(); };
    if (!sides) {
      for (const p of list()) for (const f of ['light', 'shadow', 'helped', 'cost']) seen.set(`sides/${p.id}/${f}`, crisisCount(p[f] || '')); // old words don't stop you again
      sides = createSides({
        list, back: () => go('home'),
        save: (p, field, text) => { put(p); watch(`sides/${p.id}/${field}`, text); },
        remove: id => {
          const was = list().find(x => x.id === id);
          put({ id, gone: true, at: Date.now() });
          return () => put({ ...was, at: Date.now() });
        },
      });
    }
    if (sides.el.parentNode !== body) body.replaceChildren(sides.el);
    sides.update();
  }

  let energy = null;
  function energyScreen() {
    const list = () => (S.data.energy ||= []);
    const put = e => { const i = list().findIndex(x => x.id === e.id); if (i < 0) list().push(e); else list()[i] = e; store.save(); };
    if (!energy) {
      for (const e of list()) seen.set(`energy/${e.id}`, crisisCount(e.text || '')); // old words don't stop you again
      energy = createEnergy({
        list, today: () => ymd(new Date()), back: () => go('home'),
        save: e => { put(e); watch(`energy/${e.id}`, e.text || ''); },
        remove: id => {
          const was = list().find(x => x.id === id);
          put({ id, gone: true, at: Date.now() });
          return () => put({ ...was, at: Date.now() });
        },
      });
    }
    if (energy.el.parentNode !== body) body.replaceChildren(energy.el);
    energy.update();
  }

  let calibration = null;
  function calibrationScreen() {
    const data = () => (S.data.calibration ||= emptyCalibration());
    const save = () => { data().at = Date.now(); store.save(); };
    if (!calibration) {
      for (const s of STATEMENTS) seen.set(`why/${s.id}`, crisisCount(data().why[s.id] || '')); // old words don't stop you again
      calibration = createCalibration({
        data, back: () => go('home'),
        answer: (id, n) => { data().answers[id] = n; save(); },
        why: (id, text) => { data().why[id] = text; save(); watch(`why/${id}`, text); },
        pick: (kind, list) => { data()[kind] = list; save(); },
        target: (trait, level) => { (data().targets ||= {})[trait] = level; save(); },
        retake: () => { const was = data(); S.data.calibration = emptyCalibration(complete(was.answers) ? { at: Date.now(), scores: scores(was.answers) } : was.before); save(); return () => { S.data.calibration = was; save(); }; },
      });
    }
    if (calibration.el.parentNode !== body) body.replaceChildren(calibration.el);
    calibration.update();
  }

  let sectors = null;
  function sectorsScreen() {
    const data = () => (S.data.sectors ||= emptySectors());
    if (!sectors) {
      for (const { id } of SECTORS) for (const f of ['now', 'ideal', 'step']) seen.set(`sector/${id}/${f}`, crisisCount(data().rows[id]?.[f] || '')); // old words don't stop you again
      sectors = createSectors({
        rows: () => data().rows, back: () => go('home'),
        change: (id, field, value) => { (data().rows[id] ||= {})[field] = value; data().at = Date.now(); store.save(); if (typeof value === 'string') watch(`sector/${id}/${field}`, value); },
      });
    }
    if (sectors.el.parentNode !== body) body.replaceChildren(sectors.el);
    sectors.update();
  }

  let life = null;
  function lifeScreen() {
    const data = () => (S.data.timeline ||= emptyTimeline());
    // the newest change wins between this computer and Drive, moment by moment
    const save = m => { const t = data(); if (m) m.at = Date.now(); else t.at = Date.now(); store.save(); };
    if (!life) {
      for (const m of data().moments) seen.set(`life/${m.id}`, crisisCount(m.text || '')); // old words don't stop you again
      life = createLife({
        data, back: () => go('home'),
        born: year => { data().born = year; save(); },
        lanes: n => { data().lanes = n; save(); },
        name: (line, words) => { const names = [...(data().names || [])]; names[line] = words; data().names = Array.from(names, n => n || ''); save(); },
        title: words => { data().title = words; save(); },
        save: m => {
          const t = data(), i = t.moments.findIndex(x => x.id === m.id);
          if (i < 0) t.moments.push(m); else if (t.moments[i] !== m) t.moments[i] = m;
          save(m); watch(`life/${m.id}`, m.text || '');
        },
        remove: id => { const t = data(), i = t.moments.findIndex(x => x.id === id); if (i >= 0) { t.moments[i] = { id, gone: true, at: Date.now() }; store.save(); } },
      });
    }
    if (life.el.parentNode !== body) body.replaceChildren(life.el);
    life.update();
  }

  const toThroughline = () => { if (introDone) return go('map'); playIntro(); render(); };

  let home = null;
  /** The home is built once and then kept up to date, so it arrives only once. It waits for the way in to finish. */
  function homeScreen(c, seq) {
    if (intro) return;
    home ||= createHome({
      // with no cycle of writing, "Your story" is the way into Throughline: there is no cycle to set up first
      stage: id => (shown() ? go(id) : toThroughline()), open: screen => go(screen), timeline: () => go('timeline'), next: () => startNext(shown()),
      checkin: () => go('checkin', { week: dueCheckin(S.data)?.week.key || '' }), cycle: id => go('home', { cycle: id }), pause: () => pauseBtn.click(), start: () => toThroughline(),
      // the red button is the way in until it has been taken, then it leads to the writing; so does the story's card
      justify: () => (introDone && shown() ? go('past') : toThroughline()), story: () => (shown() ? go('past') : toThroughline()),
    });
    const current = !!c && c === currentCycle(S.data), next = nextCheckin(S.data), ended = !!c && phaseOf(c) === 'ended';
    const stages = STAGES.map(stage => {
      const done = !!c?.stages[stage]?.done, item = { id: stage, label: STAGE_NAMES[stage], done, text: '' };
      if (done) {
        const d = store.openDoc(c, stage, headingsFor(c, stage));
        if (d.doc) item.text = store.answer(d, 'Reflection');
        else d.ready.then(() => { if (seq === renderSeq) render(); }, () => {});
      }
      return item;
    });
    const status = !c ? 'Press Start to begin.'
      : [`Cycle ${c.n}, ${day(c.start)} to ${day(cycleEnd(c))}.`, ended ? `It has ended. The next one opens ${day(nextStartOf(c))}.` : next && !S.data.paused ? `Next check-in: ${when(next.at)}.` : ''].join(' ');
    const live = list => (list || []).filter(i => !i.gone).length;
    const counts = {
      loop: liveLoops(S.data).length, fear: live(S.data.fears), life: live(S.data.timeline?.moments),
      calibration: Object.keys(S.data.calibration?.answers || {}).length, story: stages.filter(s => s.done).length,
      sectors: Object.values(S.data.sectors?.rows || {}).filter(r => r.now || r.ideal || r.step).length,
    };
    home.update({
      calibrated: calibrated(S.data.calibration),
      // curled up until one thing has been finished, not only begun
      curled: !(counts.loop || counts.life || counts.story || counts.sectors || liveFears(S.data.fears).length || liveClimbs(S.data.feelings).length || liveLadders(S.data.ladders).length || calibrated(S.data.calibration)),
      counts, name: localStorage.getItem(NAME) || '', stages, status, start: !introDone || !c, dates: !!c, paused: !!S.data.paused,
      checkin: current && !!dueCheckin(S.data), startNext: current && ended,
      cycles: S.data.cycles.filter(x => x !== c).slice().reverse().map(x => ({ id: x === currentCycle(S.data) ? '' : x.id, label: `Cycle ${x.n}` })),
    });
    if (home.el.parentNode !== body) { body.replaceChildren(home.el); home.play(); }
  }

  function startNext(c) {
    const next = newCycle(ymd(new Date()), c.months, c.n + 1);
    S.data.cycles.push(next); openPeriods.clear(); openPeriods.add(1); changed(next); snapshotWords(); go('past', { cycle: '' });
  }

  // ---------- Review ----------
  // The words Review shows later are saved as a cycle ends and at each weekly check-in (review-data.js). Pages are
  // overwritten as they are edited, so without this there would be no "then".
  async function keepWords(c) {
    let added = false;
    if (phaseOf(c) === 'ended' && !hasCycle(S.history, c)) {
      const words = [];
      for (const stage of STAGES) {
        if (!c.docs[stage] && !c.headings[stage]?.length) continue;
        const d = store.openDoc(c, stage, headingsFor(c, stage));
        await d.ready;
        // in the order of the cards on the desk, then the reflection, then anything set down since
        const cards = stageCards(c, stage).flatMap(q => [...(q.id === 'past.life' ? [`Period 1: Name`] : []), ...headingsOfCard(c, stage, q)]);
        for (const q of new Set([...cards, 'Reflection', ...headingsFor(c, stage)])) { const text = store.answer(d, q); if (text) words.push({ stage, q, text }); }
      }
      added = keepCycle(S.history, c, words);
    }
    const weeks = passedWeeks(c, S.data), current = c === currentCycle(S.data);
    // an old cycle whose check-ins are already saved can't be checked in to from here: leave its page unread
    if (weeks.length && (current || !latest(S.history, `week/${c.id}/`).length)) {
      const head = (w, q) => `Week of ${w.key}: ${q.text}`;
      const d = store.openDoc(c, 'checkins', weeks.flatMap(w => [...CHECKIN_REQUIRED, ...CHECKIN_OPTIONAL].map(q => head(w, q))));
      await d.ready;
      weeks.forEach((w, i) => {
        const said = { did: store.answer(d, head(w, CHECKIN_REQUIRED[0])), avoided: store.answer(d, head(w, CHECKIN_REQUIRED[1])) };
        added = keepWeek(S.history, c, w, said, Date.now(), current && i === weeks.length - 1) || added;
      });
    }
    return added;
  }
  let keeping = Promise.resolve();
  const snapshotWords = () => (keeping = keeping.then(async () => {
    if (!store.historyIsReady()) return;
    let added = false;
    for (const c of [...S.data.cycles]) {
      try { added = (await keepWords(c)) || added; } catch { /* its page can't be read now: tried again next time */ }
    }
    if (added) store.saveHistory();
  }));

  let compare = null, reviewAt = 0;
  function compareScreen() {
    const data = () => (S.data.compare ||= emptyCompare());
    if (!compare) {
      for (const p of data().people) for (const f of ['name', 'about']) seen.set(`persona/${p.id}/${f}`, crisisCount(p[f] || '')); // old words don't stop you again
      compare = createCompare({ data, save: () => store.save(), watch, back: () => go('home'), differ: () => { reviewAt = 'compare'; go('review'); } });
    }
    if (compare.el.parentNode !== body) body.replaceChildren(compare.el);
    compare.update();
  }

  let rehearsal = null;
  const talks = new Map(); // this sitting's rehearsals, in memory only: never written anywhere
  function rehearsalScreen() {
    const data = () => (S.data.rehearse ||= emptyRehearse());
    if (!rehearsal) {
      for (const p of data().people) for (const f of ['name', 'relation', 'voice', 'scene', 'goal', 'notes']) seen.set(`rehearse/${p.id}/${f}`, crisisCount(p[f] || '')); // old words don't stop you again
      rehearsal = createRehearsal({
        data, save: () => store.save(), watch, talks, back: () => go('home'), ask: rehearse,
        ready: () => aiReady(host), model: () => host.state.status?.model?.model || '', context: () => host.state.status?.model?.contextLength,
        openModel: () => host.navigate('#/settings/ai'),
      });
    }
    if (rehearsal.el.parentNode !== body) body.replaceChildren(rehearsal.el);
    rehearsal.update();
  }

  // Node map (map.js): each node and link is saved by itself, and the newer copy of each wins.
  let map = null, example = null; // example: a made-up map being looked at, held in memory and never saved
  let flows = null, flow = ''; // Throughline's home, and the flow that is open ('' while on the home)
  let fetching = false;
  const mineEmpty = () => !(S.data.map?.nodes || []).some(n => !n.gone);
  async function showExample(on) {
    let next = null;
    if (on) {
      fetching = true;
      try {
        const { nodes, links } = await (await fetch(new URL('./map-sample.json', import.meta.url))).json();
        next = { ...emptyMap(), started: '2020-01-01', born: { y: 1998, m: 6, at: 0 }, nodes, links };
      } catch { toast('The example could not be loaded'); }
      fetching = false;
      if (!next) return view.screen === 'map' && !map ? mapScreen() : undefined;
    }
    if (view.screen !== 'map') return;
    if (map) { await map.leave(); map.destroy(); map = null; }
    example = next;
    if (view.screen === 'map') mapScreen();
  }
  const entry = id => (S.data.flows ||= []).find(f => f.id === id);
  const boardOf = id => (id === FIRST ? (S.data.map ||= emptyMap()) : (entry(id).map ||= emptyMap()));
  function setFlow(id, change) {
    const f = entry(id) || (S.data.flows.push({ id, name: 'My first flow', made: 0 }), entry(id));
    Object.assign(f, change, { at: Date.now() });
    store.save();
  }
  async function openFlow(id) {
    flow = id;
    if (flows) { await flows.leave(); flows.destroy(); flows = null; }
    if (map) { await map.leave(); map.destroy(); map = null; }
    if (view.screen === 'map') mapScreen();
  }
  function flowsScreen() {
    if (!flows) {
      flows = createFlows({
        list: () => flowList(S.data), open: openFlow, back: () => go('home'),
        rename: (id, name) => setFlow(id, { name }), remove: (id, gone) => setFlow(id, { gone }),
        // a new one starts clean with all four days open: the days are for the first time round
        create: () => {
          const id = `f${Date.now().toString(36)}`, d = new Date();
          d.setDate(d.getDate() - 3);
          (S.data.flows ||= []).push({ id, name: `Flow ${S.data.flows.filter(f => f.id !== FIRST).length + 2}`, made: Date.now(), at: Date.now(), map: { ...emptyMap(), started: ymd(d), born: S.data.map?.born || null } });
          store.save();
          openFlow(id);
        },
      });
    }
    if (flows.el.parentNode !== body) { body.replaceChildren(flows.el); flows.update(); }
  }
  function mapScreen() {
    const data = () => example || boardOf(flow);
    const save = () => { if (!example) store.save(); };
    if (fetching) return;
    if (!example && !map) {
      // the very first time there is nothing to choose from: straight on to the board
      const list = flowList(S.data), untouched = list.length === 1 && list[0].id === FIRST && !(S.data.map?.nodes || []).length;
      if (flow && !list.some(f => f.id === flow)) flow = '';
      if (!flow && untouched && !arriving) flow = FIRST;
      if (!flow) return arriving ? undefined : flowsScreen();
    }
    if (!map) {
      for (const n of data().nodes) for (const f of ['title', 'text', 'tag', 'alt']) seen.set(`map/${n.id}/${f}`, crisisCount(n[f] || '')); // old words don't stop you again
      for (const l of data().links) seen.set(`map/${l.id}`, crisisCount(l.rel || ''));
      seen.set('map/step', crisisCount(data().step?.text || ''));
      map = createMap({
        data, today: () => ymd(new Date()), watch: (...a) => { if (!example) watch(...a); }, backLabel: 'All flows', back: () => openFlow(''),
        example: !!example, mineEmpty: mineEmpty(), showExample,
        // the first day moves one back, so the next zone is open
skipDay: () => { const d = new Date(`${data().started || ymd(new Date())}T12:00`); d.setDate(d.getDate() - 1); data().started = ymd(d); save(); },
        put: (kind, record) => {
          const list = (data()[kind] ||= []), i = list.findIndex(x => x.id === record.id);
          if (i < 0) list.push(record); else list[i] = record;
          save();
        },
        aiReady: () => !example && aiReady(host) && !S.data.paused, suggest: suggestLinks,
        // the one next action goes to the task list, under Blindspot
        sendStep: (text, notes, date) => store.addAction(text, notes, date), keepStep: step => { data().step = step; save(); }, setBorn: born => { data().born = born; save(); },
        openTasks: wbId => host.navigate(`#/workbench/${encodeURIComponent(wbId)}`),
      });
    }
    // day one is the first day it is opened, once what is in Drive has been read
    if (!data().started && !arriving) { data().started = ymd(new Date()); store.save(); }
    if (map.el.parentNode !== body) body.replaceChildren(map.el);
    map.update();
  }

  let review = null;
  function reviewScreen() {
    review ||= createReview({
      data: () => S.data, history: () => S.history, back: () => go('home'), start: reviewAt, open: screen => go(screen), save: () => store.save(),
      ready: () => Promise.resolve(arriving).catch(() => {}).then(snapshotWords),
    });
    reviewAt = 0;
    if (review.el.parentNode !== body) body.replaceChildren(review.el);
    review.update();
  }

  let letters = null;
  function letterScreen() {
    if (!letters) {
      for (const l of S.letters) seen.set(`letter/${l.id}`, crisisCount(l.text || '')); // old words don't stop you again
      letters = createLetters({
        list: () => S.letters, save: () => { store.saveLetters(); pokeNotify(); }, back: () => go('home'),
        watch: (id, text) => watch(`letter/${id}`, text), ready: () => Promise.resolve(arriving),
      });
    }
    if (letters.el.parentNode !== body) body.replaceChildren(letters.el);
    letters.update();
  }

  // our own date picker: the browser's is never used
  function datePicker(value, onPick) {
    const wrap = h('div.cm-date');
    let month = value.slice(0, 7), shownCal = false;
    const paint = () => {
      const [y, m] = month.split('-').map(Number), first = new Date(y, m - 1, 1), lead = (first.getDay() + 6) % 7, days = new Date(y, m, 0).getDate();
      const shift = n => { month = ymd(new Date(y, m - 1 + n, 1)).slice(0, 7); paint(); };
      wrap.replaceChildren(...[
        h('button.btn.sm.outline', { type: 'button', 'aria-expanded': String(shownCal), on: { click: () => { shownCal = !shownCal; paint(); } } }, h('span', { html: icon('calendar', 14) }), day(value)),
        shownCal ? h('div.cm-cal',
          h('div.cm-cal-head', h('button.icon-btn.sm', { type: 'button', title: 'Month before', html: icon('chevron-left', 14), on: { click: () => shift(-1) } }), h('b', first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })), h('button.icon-btn.sm', { type: 'button', title: 'Month after', html: icon('chevron-right', 14), on: { click: () => shift(1) } })),
          h('div.cm-cal-grid', ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => h('span', x)), Array.from({ length: lead }, () => h('span')),
            Array.from({ length: days }, (_, i) => { const s = `${month}-${String(i + 1).padStart(2, '0')}`; return h('button' + (s === value ? '.on' : ''), { type: 'button', on: { click: () => onPick(s) } }, String(i + 1)); }))) : null].filter(Boolean));
    };
    paint();
    return wrap;
  }
  function monthStepper(value, onPick) {
    const step = n => h('button.icon-btn.sm', { type: 'button', title: n < 0 ? 'Shorter' : 'Longer', disabled: value + n < 1 || value + n > 24, html: icon(n < 0 ? 'minus' : 'plus', 14), on: { click: () => onPick(value + n) } });
    return h('div.cm-step', step(-1), h('span', `${value} ${value === 1 ? 'month' : 'months'}`), step(1));
  }

  function timelineScreen(c) {
    const data = S.data;
    const dayPick = dropdown({ options: DAYS.map((label, i) => ({ value: String(i), label })), value: String(data.checkinDay), title: 'Check-in day', onChange: v => { data.checkinDay = Number(v); store.saveSettings(); pokeNotify(); render(); } });
    const time = h('input.field.cm-time', { type: 'text', value: data.checkinTime, 'aria-label': 'Check-in time, 24 hour', maxlength: 5, inputmode: 'numeric' });
    time.addEventListener('change', () => {
      const m = /^([01]?\d|2[0-3])[:.]?([0-5]\d)$/.exec(time.value.trim());
      if (!m) { time.value = data.checkinTime; return toast('Write the time like 18:00'); }
      data.checkinTime = `${m[1].padStart(2, '0')}:${m[2]}`; store.saveSettings(); pokeNotify(); render();
    });
    const row = (label, control) => h('div.cm-set', h('span', label), control);
    const alerts = [row('Check-in day', dayPick), row('Check-in time', time)];
    const weeks = weekStates(c, data);
    const WORD = { done: 'done', skipped: 'skipped', due: 'open now', unfilled: 'not filled in', upcoming: 'coming' };
    body.replaceChildren(
      h('div.cm-bar', h('h2', `Cycle ${c.n}`), h('span.cm-quiet', `${day(c.start)} to ${day(cycleEnd(c))}`)),
      h('div.cm-window', weeks.map(w => h(`button.cm-dot.${w.state}`, { type: 'button', title: `${when(w.at)}: ${WORD[w.state]}`, 'aria-label': `Week ${w.n}: ${WORD[w.state]}`, disabled: w.state === 'upcoming', on: { click: () => go('checkin', { week: w.key }) } }, h('i')))),
      h('p.cm-quiet', `The next cycle opens ${day(nextStartOf(c))}.`),
      row('Starts', datePicker(c.start, s => { c.start = s; changed(c); render(); })),
      row('Length', monthStepper(c.months, n => { c.months = n; changed(c); render(); })),
      row('Next cycle opens', datePicker(nextStartOf(c), s => { if (s <= cycleEnd(c)) return toast(`It can open from ${day(addDays(cycleEnd(c), 1))}`); c.nextStart = s; changed(c); render(); })),
      ...alerts,
      h('p.cm-quiet', 'Alerts appear in the notifications panel while Benchroom is open.'),
      c === currentCycle(data) && phaseOf(c) === 'ended' ? h('div.cm-acts', h('button.btn.primary', { type: 'button', on: { click: () => startNext(c) } }, 'Start the next cycle now')) : '');
  }

  async function checkinScreen(c, seq) {
    const weeks = weekStates(c, S.data), passed = weeks.filter(w => w.state !== 'upcoming');
    const w = passed.find(x => x.key === view.week) || passed[passed.length - 1];
    if (!w) return body.replaceChildren(h('h2', 'Weekly check-in'), h('p.cm-lead', weeks[0] ? `Your first check-in opens ${when(weeks[0].at)}.` : 'This cycle has no check-in day in it. Change the day on the Timeline.'));
    const entry = (c.weeks[w.key] ||= {});
    const head = q => `Week of ${w.key}: ${q.text}`;
    const d = store.openDoc(c, 'checkins', [...CHECKIN_REQUIRED, ...CHECKIN_OPTIONAL].map(head));
    const opts = new Set(entry.opts || CHECKIN_OPTIONAL.filter(q => store.answer(d, head(q))).map(q => q.id));
    const field = q => {
      const ta = box(c, 'checkins', d, head(q), q.text);
      const task = q.task ? h('button.btn.sm.ghost', { type: 'button', title: 'Add what you wrote to your tasks', on: { click: async () => {
        const text = ta.value.trim(); if (!text) return toast('Write it first');
        task.disabled = true;
        try { const r = await store.addAction(text.split('\n')[0], text); toast(`Added to “${r.wbTitle}”`, { label: 'Open', run: () => host.navigate(`#/workbench/${encodeURIComponent(r.wbId)}`) }); }
        catch (e) { toast(`Couldn’t add the task: ${e.message}`); }
        task.disabled = false;
      } } }, h('span', { html: icon('list', 14) }), 'Make it a task') : null;
      return h('label.cm-field', h('span', q.text), ta, task);
    };
    const set = patch => { Object.assign(entry, patch); changed(c); if (patch.status) snapshotWords(); };
    const snooze = ms => { set({ snoozeUntil: Date.now() + ms }); toast('Snoozed'); go('home'); };
    body.replaceChildren(...[
      h('div.cm-bar', h('h2', 'Weekly check-in'), h('span.cm-quiet', when(w.at))),
      entry.status ? h('p.cm-quiet', entry.status === 'done' ? 'Done. You can still edit it.' : 'Skipped. You can still fill it in.') : null,
      ...CHECKIN_REQUIRED.map(field),
      ...CHECKIN_OPTIONAL.filter(q => opts.has(q.id)).map(field),
      CHECKIN_OPTIONAL.some(q => !opts.has(q.id)) ? h('div.cm-more', h('span.cm-quiet', 'Add if you like'), CHECKIN_OPTIONAL.filter(q => !opts.has(q.id)).map(q => h('button.btn.sm.outline', { type: 'button', on: { click: () => { set({ opts: [...opts, q.id] }); render(); } } }, q.text))) : null,
      h('div.cm-acts',
        h('button.btn.primary', { type: 'button', on: { click: () => { set({ status: 'done', at: ymd(new Date()) }); go('home'); } } }, 'Done'),
        w.state === 'due' ? [h('button.btn.ghost', { type: 'button', on: { click: () => snooze(3600e3) } }, 'Snooze an hour'), h('button.btn.ghost', { type: 'button', on: { click: () => snooze(24 * 3600e3) } }, 'Until tomorrow')] : null,
        entry.status ? null : h('button.btn.ghost', { type: 'button', on: { click: () => { set({ status: 'skipped' }); go('home'); } } }, 'Skip')),
    ].filter(Boolean).flat());
    if (d.doc) return;
    try { await d.ready; } catch (e) { if (seq === renderSeq) body.prepend(failed(e)); return; }
    if (seq === renderSeq) render();
  }

  function render() {
    if (!open) return;
    const seq = ++renderSeq, c = shown(), top = scroller.scrollTop;
    if (view.screen === 'compare' && !calibrated(S.data.calibration)) view.screen = 'home';
    const screen = c || ['loop', 'calibration', 'fear', 'feelings', 'ladder', 'sides', 'energy', 'sectors', 'life', 'review', 'letter', 'map', 'compare', 'rehearse'].includes(view.screen) ? view.screen : 'home';
    const whole = !S.data.paused && ['home', 'loop', 'calibration', 'fear', 'feelings', 'ladder', 'sides', 'energy', 'sectors', 'life', 'review', 'letter', 'map', 'compare', 'rehearse'].includes(screen); // these take the whole side
    side.classList.toggle('cm-at-home', whole);
    document.body.classList.toggle('cm-game', !!intro || (['loop', 'calibration', 'fear', 'feelings', 'ladder', 'sides', 'energy', 'sectors', 'life', 'review', 'letter', 'map', 'compare', 'rehearse'].includes(screen) && !S.data.paused));
    if (screen !== 'loop' && loops) { loops.destroy(); loops = null; }
    if (screen !== 'calibration' && calibration) { calibration.destroy(); calibration = null; }
    if (screen !== 'fear' && fear) { fear.destroy(); fear = null; }
    if (screen !== 'ladder' && ladder) { ladder.destroy(); ladder = null; }
    if (screen !== 'feelings' && feelings) { feelings.destroy(); feelings = null; }
    if (screen !== 'sides' && sides) { sides.destroy(); sides = null; }
    if (screen !== 'energy' && energy) { energy.destroy(); energy = null; }
    if (screen !== 'sectors' && sectors) { sectors.destroy(); sectors = null; }
    if (screen !== 'life' && life) { life.destroy(); life = null; }
    if (screen !== 'review' && review) { review.destroy(); review = null; }
    if (screen !== 'letter' && letters) { letters.destroy(); letters = null; }
    if (screen !== 'map' && (map || flows)) { map?.destroy(); map = null; flows?.destroy(); flows = null; example = null; flow = ''; }
    if (screen !== 'compare' && compare) { compare.destroy(); compare = null; }
    if (screen !== 'rehearse' && rehearsal) { rehearsal.destroy(); rehearsal = null; }
    paintStatus(); paintToggle();
    headBack.lastChild.textContent = atTop() ? 'Benchroom' : 'Blindspot home';
    pauseBtn.textContent = S.data.paused ? 'Resume Blindspot' : 'Pause Blindspot';
    const TAB_ICONS = { home: 'home', timeline: 'timeline', past: 'story-past', present: 'story-present', future: 'story-future', checkin: 'calendar-check' };
    const tabs = [['home', 'Home'], ['timeline', 'Timeline'], ...STAGES.map(s => [s, STAGE_NAMES[s]]), ['checkin', 'Check-in']];
    nav.replaceChildren(...tabs.map(([id, label]) => h('button.cm-tab' + (screen === id ? '.on' : ''), { type: 'button', disabled: !c && id !== 'home', 'aria-current': screen === id ? 'page' : null, on: { click: () => go(id, id === 'checkin' ? { week: '' } : {}) } }, h('span', { html: icon(TAB_ICONS[id], 14) }), label)));
    const lib = !!c && STAGES.includes(screen) && view.library && !S.data.paused;
    drawer.hidden = !lib; side.classList.toggle('with-lib', lib);
    // keep the writing cursor where it was when the screen is rebuilt
    const at = document.activeElement, mark = side.contains(at) && at.matches('textarea, input') ? { label: at.getAttribute('aria-label'), from: at.selectionStart, to: at.selectionEnd } : null;
    if (S.data.paused) body.replaceChildren(h('h2', 'Blindspot is paused'), h('p.cm-lead', 'Nothing is asked and no check-in will alert you. Everything you wrote is kept.'), h('div.cm-acts', h('button.btn.primary', { type: 'button', on: { click: () => pauseBtn.click() } }, 'Resume')));
    else if (screen === 'timeline') timelineScreen(c);
    else if (screen === 'home') homeScreen(c, seq);
    else if (screen === 'loop') loopScreen();
    else if (screen === 'calibration') calibrationScreen();
    else if (screen === 'fear') fearScreen();
    else if (screen === 'ladder') ladderScreen();
    else if (screen === 'feelings') feelingsScreen();
    else if (screen === 'sides') sidesScreen();
    else if (screen === 'energy') energyScreen();
    else if (screen === 'sectors') sectorsScreen();
    else if (screen === 'life') lifeScreen();
    else if (screen === 'review') reviewScreen();
    else if (screen === 'letter') letterScreen();
    else if (screen === 'map') mapScreen();
    else if (screen === 'compare') compareScreen();
    else if (screen === 'rehearse') rehearsalScreen();
    else if (screen === 'checkin') checkinScreen(c, seq);
    else stageScreen(c, screen, seq);
    if (lib) library(c, screen);
    scroller.scrollTop = top;
    if (mark) { const el = [...side.querySelectorAll('textarea, input')].find(x => x.getAttribute('aria-label') === mark.label); if (el) { el.focus({ preventScroll: true }); el.setSelectionRange(mark.from, mark.to); } }
  }

  // ---------- alerts: the same notifications panel on both sides ----------
  addNoticeSource(() => (S.data.paused ? [] : unopened(S.letters, ymd(new Date())).map(l => (
    { id: `compass/letter/${l.id}`, title: 'A letter has opened', meta: `Blindspot · written ${day(ymd(new Date(l.sealed)))}`, run: () => { view = { ...view, screen: 'letter', cycle: '' }; saveView(); open ? render() : show(); } }))));
  addNoticeSource(() => {
    const due = dueCheckin(S.data);
    return due ? [{ id: `compass/${due.cycle.id}/${due.week.key}`, title: 'Weekly check-in', meta: `Blindspot · ${when(due.week.at)}`, run: () => { view = { ...view, screen: 'checkin', cycle: '', week: due.week.key }; saveView(); open ? render() : show(); } }] : [];
  });
  let lastDue = '';
  function tick() {
    const due = dueCheckin(S.data), id = due ? `${due.cycle.id}/${due.week.key}` : '';
    if (id !== lastDue) { lastDue = id; pokeNotify(); }
    if (id && remindersOn() && localStorage.getItem(REMINDED) !== id) {
      localStorage.setItem(REMINDED, id);
      try { new Notification('Blindspot', { body: 'Your weekly check-in is open.', tag: 'compass-checkin' }); } catch { /* the browser may refuse */ }
    }
  }

  store.onStore(what => { if (what === 'status') paintStatus(); else { tick(); render(); } });
  host.on('routed', () => close(toBench)); // opening anything in Benchroom brings you back to it
  host.on('status', () => { if (open && !side.contains(document.activeElement)) render(); });
  addEventListener('pagehide', () => store.flush());
  document.addEventListener('visibilitychange', () => { if (document.hidden) store.flush(); });

  store.loadCached(); paintToggle(); tick();
  setInterval(tick, 30000);
  host.compass = { show, close };
  if (localStorage.getItem(SIDE) === 'compass') show();
  else setTimeout(() => { if (!started) load().catch(() => {}); }, 3000);
  if (localStorage.getItem(HOLD)) showSafety();
}
