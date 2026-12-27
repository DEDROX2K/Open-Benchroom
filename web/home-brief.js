// The day summary under Home's bar, built like the other openings (docs/BOOT-SEQUENCE.md): a bar drops from the button,
// opens into a head, a count slides off it, then the sheet and its buttons are born one at a time. While the model writes,
// squares run along the head, the count climbs, and each new word lands as a block before it is read. Styles in home-brief.css.
import { h, icon } from './ui.js';
import { BEAT, still } from './game.js';
import { play } from './sound.js';
import { unfold } from './unfold.js';
import { moveIcon } from './icon-life.js';
import { bootIn, bootOut } from './opening.js';
import { BLEEPS } from './bleeps.js';

/** A button born in four frames, with its picture. */
export function bornButton(label, pic, colour, run) {
  const words = h('span', label);
  const el = h('button.hb-btn', { type: 'button', style: `--uf:${colour}`, on: { click: run } },
    h('span.hb-btn-face', h('span.hb-btn-pic', { html: icon(pic, 14) }), words));
  el.say = (text, to = pic) => { words.textContent = text; el.querySelector('.hb-btn-pic').innerHTML = icon(to, 14); moveIcon(el.querySelector('svg')); };
  return el;
}

/** Shows a reply a word or a few at a time, however it arrives. The newest word is a block for one beat. */
export function typer(target, render, onWords = () => {}) {
  let words = [], shown = 0, timer = null, waiting = [];
  const paint = live => {
    target.innerHTML = render(words.slice(0, shown).join(''));
    if (live) mark(target);
    onWords(shown);
  };
  const tick = () => {
    if (shown >= words.length) {
      clearInterval(timer); timer = null; paint(false);
      waiting.splice(0).forEach(done => done());
      return;
    }
    shown = Math.min(words.length, shown + Math.max(1, Math.ceil((words.length - shown) / 24)));
    paint(true);
  };
  const feed = text => {
    words = String(text).match(/\S+\s*/g) || [];
    shown = Math.min(shown, words.length);
    if (still()) { shown = words.length; paint(false); return; }
    timer ||= setInterval(tick, BEAT);
  };
  return {
    feed,
    /** Resolves once everything has been said. */
    finish(text) { feed(text); return timer ? new Promise(done => waiting.push(done)) : Promise.resolve(); },
    stop() { clearInterval(timer); timer = null; waiting.splice(0).forEach(done => done()); },
  };
}
function mark(root) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let last = null;
  while (walk.nextNode()) if (walk.currentNode.textContent.trim()) last = walk.currentNode;
  if (!last) return;
  const text = last.textContent.trimEnd(), at = text.lastIndexOf(' ') + 1;
  last.textContent = text.slice(0, at);
  last.after(h('span.hb-new', text.slice(at)), h('i.hb-caret'));
}

/** `buttons` are bornButton()s for the foot; `ask` is the one beside the question box. */
export function createBriefView({ render, buttons, ask, note, chatLog, chatIn }) {
  const title = h('span', 'Your day');
  const pic = h('span.hb-pic', { 'aria-hidden': 'true' });
  const run = h('span.hb-run', { 'aria-hidden': 'true' }, Array.from({ length: 12 }, (_, i) => h('i', { style: `--i:${i}` })));
  const tag = h('span.hb-tag', { 'aria-hidden': 'true' });
  const body = h('div.brief-text');
  const bar = h('div.home-ask', chatIn, ask);
  const el = h('div.home-brief', { hidden: true },
    h('div.hb-top', tag, h('div.hb-head', pic, title, run)),
    h('div.hb-sheet', body,
      h('div.home-brief-foot', note, ...buttons),
      chatLog, bar),
    h('span.hb-code', { 'aria-hidden': 'true' }));
  const born = unfold([...buttons, ask], { sound: false });
  const say = typer(body, render, n => { tag.textContent = String(n); });

  let turn = 0, open = false, spin = null;
  const picture = name => { pic.innerHTML = icon(name, 14); moveIcon(pic.firstElementChild); };
  const busy = on => {
    el.classList.toggle('is-writing', on);
    clearInterval(spin); spin = null;
    // the pencil keeps going only while something is being written
    if (on && !still()) spin = setInterval(() => moveIcon(pic.firstElementChild), 800);
  };

  async function show() {
    if (open) return;
    open = true; const mine = ++turn;
    el.hidden = false; play('expand');
    await bootIn(el);
    if (mine === turn) born.open();
  }
  async function hide() {
    if (!open) return;
    open = false; const mine = ++turn;
    await born.close();
    if (mine !== turn) return;
    BLEEPS.menuClose();
    await bootOut(el);
    if (mine === turn) el.hidden = true;
  }

  return {
    el, show, hide,
    get isOpen() { return open; },
    /** The model has been asked: say what is being done, and start the squares. */
    writing(first) {
      say.stop(); title.textContent = 'Writing'; picture('edit'); busy(true);
      body.textContent = first; tag.textContent = '…';
      show();
    },
    write: text => say.feed(text),
    async finish(text) {
      await say.finish(text);
      busy(false); title.textContent = 'Your day'; picture('check');
    },
    /** A summary made earlier: there is nothing to write. */
    set(text) { say.stop(); busy(false); title.textContent = 'Your day'; picture('sparkles'); body.innerHTML = render(text); tag.textContent = String((text.match(/\S+/g) || []).length); },
    fail(message) { say.stop(); busy(false); title.textContent = 'Not this time'; picture('warn'); body.textContent = message; tag.textContent = '!'; },
    destroy() { turn++; say.stop(); clearInterval(spin); born.close(); },
  };
}
