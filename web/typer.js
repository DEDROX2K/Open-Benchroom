// How every AI reply arrives (user, 2026-12-27): a few words at a time, the newest as a block with the green writing
// square against it. Styles in ds.css (.hb-new, .hb-caret).
import { h } from './ui.js';
import { still, BEAT } from './game.js';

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
export function mark(root) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let last = null;
  while (walk.nextNode()) if (walk.currentNode.textContent.trim()) last = walk.currentNode;
  if (!last) return;
  const text = last.textContent.trimEnd(), at = text.lastIndexOf(' ') + 1;
  last.textContent = text.slice(0, at);
  last.after(h('span.hb-new', text.slice(at)), h('i.hb-caret'));
}
