// Light and shadow (user, 2026-12-28): there are no good or bad traits, only two sides of one quality, each backed by a
// real moment. Light is where it helped, Shadow where it cost. The first time, one line says so; after that, the pairs.
// Pressing a side opens the quality with both questions, each written in the Pages writing box. No scores, and nothing is sent to the AI.
// The pairs stand under headings that open and shut. Data: sides-data.js.
import { h, icon, toast } from '../ui.js';
import { backButton, sayBack } from './back.js';
import { game, late, show, away } from '../game.js';
import { mountWriter } from '../writer.js';
import { play as sound } from '../sound.js';
import { leftEmpty } from '../rows.js';
import { SIDES, GROUPS, isStarter, isEmpty, hasMoment, livePairs, blankPair, posAfter, preview } from './sides-data.js';

const SEEN = 'benchroom.compass.sides.seen';
const LINE = 'What helps you can also cost you. The same persistence that built something can keep you in the wrong place.';
const NONE = 'No moment yet';
const said = t => !!String(t ?? '').trim();
// Light stays light and Shadow stays dark in both looks: set on the element, where the dark theme (theme.js) leaves it.
const TONE = { light: '--ls-bg:#fff;--ls-ink:#0F0F0A;--ls-soft:#6E6E73', shadow: '--ls-bg:#0F0F0A;--ls-ink:#fff;--ls-soft:#B9B9BD' };

const opened = new Set([GROUPS[0].id]); // the headings open this sitting

/** `io`: { list(), save(pair, field, text), remove(id) -> undo, back() }. Returns { el, update(), leave(), destroy() }. */
export function createSides(io) {
  const g = game(), { beat, alive } = g;
  let mode = '', at = null, writers = [], writing = 0, busy = false;
  const drafts = new Map(); // added and not written in yet: kept here only, so an empty one leaves no trace

  const back = late(backButton(() => (mode === 'write' ? toBoard() : io.back())));
  const title = late(h('h2.tc-title', 'Light and shadow'));
  const pixels = h('div.tc-pixels', { 'aria-hidden': 'true' }, Array.from({ length: 24 }, (_, i) => h('i' + ('110011001100001100110011'[i] === '1' ? '' : '.no'), { style: `animation-delay:${(i * 7 % 11) * 320}ms` })));
  const main = h('div.tc-main');
  const frame = h('div.tc.ls', h('header.tc-top', back, title, pixels), main);
  const el = h('div.ls-screen');

  // ---------- the pairs, saved and not yet ----------
  const all = () => [...io.list(), ...[...drafts.values()].filter(d => !io.list().some(p => p.id === d.id))];
  const get = id => livePairs(all()).find(p => p.id === id);
  function change(id, field, value) {
    const p = get(id);
    if (!p) return;
    const next = { ...p, [field]: value, at: Date.now() };
    if (isStarter(id)) for (const k of ['light', 'shadow', 'hint', 'group']) delete next[k]; // these are ours, not saved
    if (drafts.has(id)) { drafts.set(id, next); if (isEmpty(next) && !io.list().some(x => x.id === id)) return; }
    io.save(next, field, value);
  }
  function drop(id) {
    drafts.delete(id);
    return io.list().some(p => p.id === id) ? io.remove(id) : null;
  }
  /** A quality with nothing in it at all is not left behind. */
  const prune = () => { for (const p of livePairs(all())) if (isEmpty(p)) drop(p.id); };

  /** What is on show leaves, then `build` makes the next. */
  async function swap(build) {
    if (busy) return;
    busy = true; el.style.pointerEvents = 'none';
    const undo = await away([['wipe', [...main.firstElementChild?.children || []]]]);
    busy = false; el.style.pointerEvents = '';
    if (!alive()) return;
    undo(); build(); main.scrollTop = 0;
  }
  function dropWriter() { writing++; writers.forEach(w => w.destroy()); writers = []; }
  function toBoard() {
    swap(() => { const was = at; dropWriter(); board(); main.querySelector(`[data-id="${was?.id}"] [data-side="${was?.moment}"]`)?.focus({ preventScroll: true }); });
  }

  // ---------- the first time ----------
  function first() {
    mode = 'first';
    const squares = g.squares();
    const words = g.say('h2', `${LINE} Want to see both sides?`);
    const strip = h('div.gm-strip', late(h('div.gm-sliver')), late(h('div.gm-card', words)), squares.el);
    const no = late(h('button.gm-no', { type: 'button', on: { click: () => io.back() } }, 'No'));
    const yes = late(h('button.gm-yes', { type: 'button', on: { click: async () => {
      localStorage.setItem(SEEN, '1');
      yes.disabled = no.disabled = true;
      stage.classList.add('gm-leaving');
      await beat(3);
      if (alive()) board();
    } } }, 'Show me'));
    const answers = h('div.gm-answers', h('div.gm-choices', no, yes));
    // this first screen stands in for the head, so it carries its own way back
    const out = h('div.tc.ls-out', backButton(() => io.back()));
    const stage = h('div.gm-stage.ls-first', out, strip, answers);
    el.replaceChildren(stage);
    (async () => {
      for (const part of [...strip.children].slice(0, 2)) { show(part); await beat(); }
      await words.enter(); if (!alive() || mode !== 'first') return;
      squares.pattern();
      show(no); await beat(); show(yes);
    })();
  }

  // ---------- the board ----------
  const figure = () => {
    const src = new URL('./figure.png', import.meta.url).href;
    const half = cls => h(`img.${cls}`, { src, alt: '', width: 1158, height: 1158 });
    return h('div.ls-figure', { 'aria-hidden': 'true' }, half('lit'), half('dim'));
  };

  function sideOf(p, side) {
    const text = preview(p[side.moment]);
    const moment = h('small', { class: text ? '' : 'none' }, text || NONE);
    const open = () => write(p.id, side);
    if (isStarter(p.id)) return h(`button.ls-side.${side.name}`, { type: 'button', style: TONE[side.name], 'data-side': side.moment, on: { click: open } }, h('b', p[side.name]), moment);
    const name = h('input.ls-name', { type: 'text', value: p[side.name], maxlength: 60, autocomplete: 'off', placeholder: side.name === 'light' ? 'Name it' : 'Other side', 'aria-label': `${side.name === 'light' ? 'Name of the quality' : 'Name of its other side'}` });
    name.dataset.name = side.name;
    name.addEventListener('input', () => change(p.id, side.name, name.value));
    name.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      if (!name.value.trim()) return;
      if (side.name === 'light') name.closest('.ls-pair').querySelector('[data-name="shadow"]').focus();
      else add(p.id);
    });
    return h(`div.ls-side.${side.name}`, { style: TONE[side.name] }, name, h('button.ls-moment', { type: 'button', 'data-side': side.moment, on: { click: open } }, moment));
  }

  function row(p, i) {
    const own = !isStarter(p.id);
    const bin = own && h('button.ls-bin', { type: 'button', title: 'Remove this quality', 'aria-label': 'Remove this quality', 'data-sound': 'delete', html: icon('trash', 14), on: { click: async () => {
      const gone = get(p.id);
      await away([['wipe', node]]);
      const undo = drop(p.id);
      node.remove();
      if (undo && !isEmpty(gone)) toast('Quality removed', { label: 'Undo', run: () => { undo(); if (mode === 'board' && alive()) board(); } });
    } } });
    const node = h('div.ls-pair.ls-in', { 'data-id': p.id, style: `animation-delay:${Math.min(i, 8) * 80}ms` },
      sideOf(p, SIDES[0]), h('div.ls-mid', h('i.ls-dot', { 'aria-hidden': 'true' }), bin), sideOf(p, SIDES[1]));
    if (own) leftEmpty(node, () => { const now = get(p.id); return !!now && isEmpty(now); }, async () => {
      await away([['wipe', node]]);
      if (!node.isConnected || node.contains(document.activeElement) || !isEmpty(get(p.id))) return node.getAnimations().forEach(a => a.cancel());
      drop(p.id); node.remove();
    });
    return node;
  }

  /** A new quality right under `after` (or last). An empty one already waiting there is used, not doubled. */
  function add(after) {
    const rows = main.querySelector('.ls-rows');
    const here = after ? rows.querySelector(`[data-id="${after}"]`) : null;
    const next = here ? here.nextElementSibling : rows.lastElementChild;
    if (next && isEmpty(get(next.dataset.id))) return next.querySelector('input').focus();
    const p = blankPair(`q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, posAfter(all(), after));
    drafts.set(p.id, p);
    const node = row(p, 0);
    rows.insertBefore(node, here ? here.nextElementSibling : null);
    sound('add');
    node.querySelector('input').focus();
  }

  /** A heading and its pairs. Shut until pressed; one with something written in it starts open. */
  function group(gr, pairs) {
    const mine = pairs.filter(p => p.group === gr.id);
    if (mine.some(p => said(p.helped) || said(p.cost))) opened.add(gr.id);
    const set = h('div.ls-set');
    const fold = h('button.ls-fold.ls-in', { type: 'button', on: { click: async () => {
      if (opened.delete(gr.id)) {
        fold.setAttribute('aria-expanded', 'false');
        fold.firstChild.innerHTML = icon('chevron-right', 14);
        await away([['wipe', [...set.children]]]);
        if (!opened.has(gr.id)) set.replaceChildren();
      } else { opened.add(gr.id); paint(); }
    } } }, h('span.ls-chev'), h('span', gr.name));
    function paint() {
      const on = opened.has(gr.id);
      fold.setAttribute('aria-expanded', String(on));
      fold.firstChild.innerHTML = icon(on ? 'chevron-down' : 'chevron-right', 14);
      set.replaceChildren(...(on ? mine.map(row) : []));
    }
    paint();
    return h('section.ls-group', fold, set);
  }

  function board() {
    mode = 'board'; at = null;
    sayBack(back);
    if (frame.parentNode !== el) el.replaceChildren(frame);
    prune();
    const pairs = livePairs(all());
    main.replaceChildren(h('div.ls-board',
      figure(),
      h('div.ls-heads.ls-in', h('h3', { style: TONE.light }, SIDES[0].head), h('span'), h('h3', { style: TONE.shadow }, SIDES[1].head)),
      GROUPS.map(gr => group(gr, pairs)),
      h('div.ls-rows', pairs.filter(p => !isStarter(p.id)).map(row)),
      h('button.ls-add.ls-in', { type: 'button', 'data-sound': 'none', on: { click: () => add() } }, h('span', { html: icon('plus', 14) }), h('span', 'Another quality'))));
    showHead();
  }

  // ---------- one quality, both its sides ----------
  /** Carry on where the moment left off: the cursor goes after what is already written. */
  function toEnd(box) {
    const text = box.querySelector('[contenteditable="true"]');
    if (!text) return;
    getSelection().selectAllChildren(text);
    getSelection().collapseToEnd();
  }

  /** Both questions on one page (user, 2026-12-28): the side that was pressed is the one the cursor starts in. */
  function write(id, pressed) {
    swap(() => {
      const p = get(id);
      if (!p) return board();
      mode = 'write'; at = { id, moment: pressed.moment };
      sayBack(back, 'All qualities');
      dropWriter();
      const mine = writing;
      let found = false;
      const done = h('button.ls-done', { type: 'button', on: { click: () => toBoard() } }, h('span', { html: icon('check', 14) }), h('span', 'Done'));
      const halves = SIDES.map(side => {
        const name = p[side.name].trim();
        const ask = g.say('h3.ls-ask', side.ask(name ? name.toLowerCase() : 'it'));
        const box = h('div.ls-write');
        const had = said(p[side.moment]);
        // the empty one keeps the two writing boxes level
        const hint = side.name === 'shadow' && p.hint ? h('p.ls-hint', p.hint) : h('div.ls-nohint');
        const el = h('section.ls-half', { 'aria-label': side.head }, h('p.ls-tag', { style: TONE[side.name] }, `${name || 'Your quality'} // ${side.head}`), ask, hint, box);
        const mount = () => mountWriter(box, { value: p[side.moment], toolbar: false, placeholder: 'What happened, and when?', onChange: md => {
          change(id, side.moment, md.trim() ? md : '');
          found ||= !had && said(md);
          done.dataset.sound = found ? 'success' : ''; // a moment found is heard as one
        } }).then(w => {
          if (mine !== writing || !alive()) return w.destroy();
          writers.push(w);
          if (side === pressed) { w.focus(); toEnd(box); el.scrollIntoView({ block: 'nearest' }); }
        }, () => { box.textContent = 'The writing box could not be loaded.'; });
        return { side, el, ask, mount };
      });
      main.replaceChildren(h('div.ls-one', h('div.ls-both', halves.map(x => x.el)), done));
      for (const x of halves) { x.mount(); x.ask.enter(); }
    });
  }

  let headShown = false;
  async function showHead() {
    if (headShown) return;
    headShown = true;
    for (const part of [back, title]) { if (!alive()) return; show(part); await beat(); }
    g.showOff(el);
  }

  let started = false;
  return {
    el,
    /** Called once it is on the page, and again whenever the data may have changed elsewhere. */
    update() {
      if (!started) {
        started = true;
        if (localStorage.getItem(SEEN) || hasMoment(io.list()) || livePairs(io.list()).some(p => !isStarter(p.id))) board(); else first();
        return;
      }
      // never pull the page from under a word being written
      if (mode === 'board' && !busy && !drafts.size && !el.contains(document.activeElement)) board();
    },
    async leave() {
      el.style.pointerEvents = 'none';
      if (mode === 'first') { el.firstElementChild.classList.add('gm-leaving'); return beat(3); }
      await away([['wipe', [back, title]], ['wipe', [...main.firstElementChild?.children || []]]]);
    },
    destroy() { prune(); dropWriter(); g.destroy(); el.remove(); },
  };
}
