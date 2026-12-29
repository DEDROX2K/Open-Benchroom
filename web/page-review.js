// "AI review" in Pages: the model reads the page and lists what it would change, in the side panel. Nothing in the page
// changes until a suggestion is accepted.
import { h, toast, icon } from './ui.js';
import { clip } from './icon-life.js';
import { AiThread } from './aichat.js';
import { play } from './sound.js';
import { flatten, findQuote } from './margin-model.js';
import { reviewPrompt, parseReview, REVIEW_MAX } from './review-model.js';

const HIGHLIGHT = 'page-review';

/** opts: { host, dock, screen, view(), thinking(), beforeOpen(), onLayout() } */
export function createReview({ host, dock, screen, view, thinking, beforeOpen, onLayout }) {
  let shown = false, ctl = null, items = null, problem = '', cut = false;
  const body = h('div.rv-body');
  const again = h('button.btn.sm', { type: 'button', on: { click: () => run() } }, 'Review again');
  const el = h('section.rv', { 'aria-label': 'AI review' },
    h('div.rv-head', h('b.grow', 'AI review'), again, h('button.pa-x', { type: 'button', title: 'Close', 'aria-label': 'Close', html: icon('x', 14), on: { click: () => close() } })),
    body);
  const button = h('button.rv-btn', { type: 'button', title: 'Get AI suggestions to improve content', 'aria-pressed': 'false', on: { click: () => (shown ? close() : open()) } },
    h('span', { html: icon('sparkles', 14) }), h('span', 'AI review'));

  const unmark = () => CSS.highlights?.delete(HIGHLIGHT);
  const at = s => findQuote(flatten(view().state.doc), s.quote);

  /** Light up the words a suggestion is about, and bring them into sight. */
  function show(s) {
    const found = at(s);
    if (!found) return toast('Those words have changed since the review.');
    const v = view(), a = v.domAtPos(found.from), b = v.domAtPos(found.to), range = new Range();
    range.setStart(a.node, a.offset); range.setEnd(b.node, b.offset);
    if (window.Highlight) CSS.highlights.set(HIGHLIGHT, new Highlight(range));
    (a.node.nodeType === 1 ? a.node : a.node.parentElement).scrollIntoView({ block: 'nearest' });
  }
  const drop = s => { items.splice(items.indexOf(s), 1); unmark(); paint(); };
  function accept(s) {
    const found = at(s);
    if (!found) return toast('Those words have changed, so nothing was replaced.');
    view().dispatch(view().state.tr.insertText(s.better, found.from, found.to));
    drop(s);
  }

  function paint() {
    again.hidden = !!ctl;
    if (ctl) return body.replaceChildren(h('p.rv-note', { html: `${clip('ai-reading', { size: 14, loop: true })} Reading your page…` }), h('button.btn.sm', { type: 'button', on: { click: () => close() } }, 'Stop'));
    if (problem) return body.replaceChildren(h('p.rv-note', problem));
    if (!items?.length) return body.replaceChildren(h('p.rv-note', items?.done ? 'That was the last suggestion.' : 'No suggestions. The page reads well.'));
    body.replaceChildren(cut ? h('p.rv-note', 'The page is long, so only the first part was read.') : '',
      ...items.map(s => h('article.rv-card', { on: { click: () => show(s) } },
        h('del', s.quote), h('ins', s.better), s.why ? h('p.rv-why', s.why) : null,
        h('div.rv-acts',
          h('button.btn.sm.primary', { type: 'button', on: { click: e => { e.stopPropagation(); accept(s); items.done = true; paint(); } } }, 'Accept'),
          h('button.btn.sm', { type: 'button', on: { click: e => { e.stopPropagation(); items.done = true; drop(s); } } }, 'Dismiss')))));
  }

  async function run() {
    ctl?.abort(); unmark();
    const text = flatten(view().state.doc).text;
    items = null; problem = '';
    if (!text.trim()) { problem = 'Write something first, then ask for a review.'; return paint(); }
    const mine = ctl = new AbortController();
    cut = text.length > REVIEW_MAX;
    paint();
    try {
      const reply = await new AiThread(host, 'Page review').ask(reviewPrompt(text), { thinking: thinking?.(), signal: mine.signal });
      if (ctl !== mine) return;
      items = parseReview(reply, text);
      if (!items.length && !/\bGOOD\b/.test(reply)) problem = 'The model’s answer couldn’t be read as suggestions. Try again.';
      play('receive');
    } catch (e) {
      if (ctl !== mine) return;
      problem = `The model couldn’t review it: ${e.message}`;
    }
    ctl = null; paint();
  }

  function open() {
    beforeOpen();
    shown = true; dock.replaceChildren(el); dock.hidden = false; screen.classList.add('chat-open'); button.setAttribute('aria-pressed', 'true'); onLayout();
    run();
  }
  function close() {
    if (!shown) return;
    shown = false; ctl?.abort(); ctl = null; unmark();
    el.remove(); dock.hidden = true; screen.classList.remove('chat-open'); button.setAttribute('aria-pressed', 'false'); onLayout();
  }
  return { button, close, destroy: close };
}
