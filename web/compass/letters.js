// Letter to yourself: write it, pick the day it opens, seal it. Until then nobody reads it, you included. The day it
// opens, the bell says so. Played with the game-feel kit, under the same head as the other Blindspot screens.
import { h, icon, toast } from '../ui.js';
import { backButton, sayBack, HOME } from './back.js';
import { game, late, show, away, build } from '../game.js';
import { confirmDialog } from '../dialog.js';
import { createMonth } from '../calendar-view.js';
import { mountWriter } from '../writer.js';
import { play as sound } from '../sound.js';
import { ymd, fromYmd, addDays } from './model.js';
import { crisisLine, hasCrisis } from './safety.js';
import { newLetter, draftOf, sealed, isDue } from './letters-data.js';

const day = at => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** `io`: { list(), save(), watch(id, text), back(), ready() }. Returns { el, update(), leave(), destroy() }. */
export function createLetters(io) {
  const g = game();
  let mode = 'list', reading = null, writer = null, turn = 0, painted = '', started = false;
  const line = crisisLine(Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.language);

  const back = late(backButton(() => (mode === 'list' ? io.back() : go('list'))));
  const title = late(h('h2.tc-title', 'Letters'));
  const pixels = h('div.tc-pixels', { 'aria-hidden': 'true' }, Array.from({ length: 24 }, (_, i) => h('i' + ('110011001100001100110011'[i] === '1' ? '' : '.no'), { style: `animation-delay:${(i * 7 % 11) * 320}ms` })));
  const main = h('div.tc-main');
  const el = h('div.tc.lr', h('header.tc-top', back, title, pixels), main);

  const put = patch => { Object.assign(patch.letter, patch.with, { at: Date.now() }); io.save(); };
  /** A draft nobody wrote in is not left behind. */
  function tidy() {
    const list = io.list(), d = draftOf(list);
    if (d && !d.text.trim()) { d.gone = true; d.at = Date.now(); io.save(); }
  }
  function go(to, letter = null) {
    if (mode === 'write' && to !== 'write') tidy();
    mode = to; reading = letter;
    paint(); sound('open');
  }
  function drop() { turn++; writer?.destroy(); writer = null; }

  function paint() {
    drop();
    sayBack(back, mode === 'list' ? HOME : 'Letters');
    main.replaceChildren(mode === 'write' ? writing() : mode === 'read' ? read() : list());
    build(main.firstChild.children, 0, 80);
    painted = stamp();
  }
  const stamp = () => JSON.stringify(io.list().map(l => [l.id, l.gone, l.sealed, l.opened]));

  // ---------- the letters ----------
  function list() {
    const today = ymd(new Date()), letters = sealed(io.list()), draft = draftOf(io.list());
    return h('div.lr-view',
      h('button.btn.primary.lr-do', { type: 'button', on: { click: () => { if (!draft) { io.list().push(newLetter(Date.now())); io.save(); } go('write'); } } }, h('span', { html: icon('plus', 14) }), draft ? 'Carry on writing' : 'Write a letter'),
      letters.length ? null : h('p.lr-none', 'Write to yourself. It stays sealed until the day you choose.'),
      ...letters.map(row(today)));
  }
  const row = today => l => {
    const due = isDue(l, today);
    return h('div.lr-row' + (due ? '.due' : ''),
      h('span.lr-ic', { html: icon(due ? 'mail' : 'lock', 14) }),
      h('span.lr-name', due ? `Written ${day(l.sealed)}` : `Sealed until ${day(fromYmd(l.opens))}`),
      due ? h('button.btn.primary.sm.lr-open', { type: 'button', on: { click: () => { if (!l.opened) put({ letter: l, with: { opened: Date.now() } }); go('read', l); } } }, l.opened ? 'Read' : 'Open') : h('span.lr-when', `Written ${day(l.sealed)}`),
      h('button.lr-gone', { type: 'button', title: 'Delete this letter', 'aria-label': 'Delete this letter', html: icon('trash', 14), on: { click: () => remove(l) } }));
  };
  function remove(l) {
    put({ letter: l, with: { gone: true } }); sound('delete'); paint();
    toast('Letter deleted', { label: 'Undo', run: () => { put({ letter: l, with: { gone: false } }); paint(); } });
  }

  // ---------- writing one ----------
  function writing() {
    const l = draftOf(io.list());
    const box = h('div.lr-paper'), seal = h('button.btn.primary.lr-do', { type: 'button', 'data-sound': 'none', on: { click: sealIt } });
    const tomorrow = addDays(ymd(new Date()), 1);
    const month = createMonth({ min: tomorrow, month: l.opens ? fromYmd(l.opens) : new Date(), marks: () => ({ tag: l.opens }), onPick: d => { put({ letter: l, with: { opens: d } }); month.paint(); ready(); } });
    const ready = () => {
      const date = l.opens >= tomorrow;
      seal.disabled = !l.text.trim() || !date;
      seal.replaceChildren(h('span', { html: icon('lock', 14) }), date ? `Seal until ${day(fromYmd(l.opens))}` : 'Pick the day it opens');
    };
    async function sealIt() {
      if (!await confirmDialog({ title: 'Seal this letter?', message: `You won’t be able to read or change it until ${day(fromYmd(l.opens))}.`, confirm: 'Seal it' })) return;
      put({ letter: l, with: { sealed: Date.now() } }); sound('success'); mode = 'list'; paint();
    }
    ready();
    const mine = ++turn;
    mountWriter(box, { value: l.text, placeholder: 'Dear me,', onChange: md => { put({ letter: l, with: { text: md } }); io.watch(l.id, md); ready(); } })
      .then(w => { if (mine !== turn) return w.destroy(); writer = w; }, e => toast(`Couldn’t open the writing box: ${e.message}`));
    return h('div.lr-view', box, month.el, seal);
  }

  // ---------- one that has opened ----------
  function read() {
    const box = h('div.lr-paper', { inert: true }), mine = ++turn;
    mountWriter(box, { value: reading.text, toolbar: false, placeholder: '' })
      .then(w => { if (mine !== turn) return w.destroy(); writer = w; }, e => toast(`Couldn’t open the letter: ${e.message}`));
    return h('div.lr-view',
      h('p.lr-none', `You wrote this on ${day(reading.sealed)}.`),
      hasCrisis(reading.text) ? h('p.lr-help', 'If you are thinking about hurting yourself or about not going on, please talk to a person now. ', h('b', `${line.name}: ${line.number}`)) : null,
      box);
  }

  return {
    el,
    update() {
      if (started) { if (mode === 'list' && stamp() !== painted) paint(); return; }
      started = true;
      paint(); show(back); show(title); build([back, title], 0, 80); sound('open');
      io.ready().then(() => { if (mode === 'list' && stamp() !== painted) paint(); }, () => {}); // letters still being fetched
    },
    async leave() {
      tidy();
      const done = await away([['shrink', [...(main.firstChild?.children || [])]], ['shrink', [back, title]]]);
      setTimeout(done, 0);
    },
    destroy() { tidy(); drop(); g.destroy(); el.remove(); },
  };
}
