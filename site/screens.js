// The screens under the first one: what each kind of block does when you reach it, and the order blocks take turns in.
import { h } from './kit/ui.js';
import { still, late, show, BEAT } from './kit/game.js';
import { beat, arrive, words, type, untype, tiles } from './motion.js';
import { BLEEPS } from './kit/bleeps.js';
import { heard } from './appear.js';


const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];

/** The little blinking squares at the end of a screen's head, as in the app. */
function headSquares(head) {
  const box = h('div.gh-pixels', { 'aria-hidden': 'true' }, [...'110011001100001100110011'].map((on, i) => h('i' + (on === '1' ? '' : '.no'), { style: `animation-delay:${(i * 7 % 11) * 320}ms` })));
  head.append(box);
  return box;
}

const openLive = figure => { const frame = $('iframe', figure); if (!frame.getAttribute('src')) frame.src = frame.dataset.src; };

// Each maker hides its block's parts now, and returns { el, lead, play }: `lead` is how many beats before the next block starts.
const MAKERS = [
  ['.gh', el => {
    const end = $('.gh-end', el), title = $('.gh-title', el), bar = $('.gh-bar', el);
    const squares = $$('i', headSquares(el)).filter(i => !i.classList.contains('no'));
    const t = words(title), b = words(bar);
    [end, title, bar, ...squares].forEach(late);
    return { el, lead: 5, async play() {
      arrive(end, 'grow'); await beat();
      arrive(title); await beat(2); await type(t);
      arrive(bar); await beat(2); type(b);
      for (let i = 0; i < squares.length; i += 2) { squares.slice(i, i + 2).forEach(s => arrive(s, 'grow')); await beat(); }
    } };
  }],
  ['h3.say, #spaces h4', el => {
    const w = words(el);
    return { el, lead: Math.min(w.length, 4), play: () => type(w) };
  }],
  ['.lead', el => {
    const w = words(el);
    return { el, lead: 4, play: () => type(w, 3) };
  }],
  ['.promise', el => {
    const w = words(el);
    late(el);
    return { el, lead: 5, async play() { arrive(el); await beat(3); await type(w, 2); } };
  }],
  ['.shot', el => {
    const cover = tiles(el), img = $('img', el);
    cover.lay();
    late(el);
    return { el, lead: 4, async play() {
      arrive(el); await beat(3);
      img.loading = 'eager';
      await img.decode().catch(() => {});
      if (heard()) BLEEPS.quote();
      await cover.uncover();
    } };
  }],
  ['.live', el => {
    late(el);
    return { el, lead: 4, async play() { arrive(el); await beat(3); openLive(el); } };
  }],
  ['.tabs', el => {
    const buttons = $$('button', el);
    const labels = buttons.map(b => words(b));
    buttons.forEach(late);
    return { el, lead: 3, async play() {
      for (let i = 0; i < buttons.length; i++) { arrive(buttons[i], 'grow'); setTimeout(() => type(labels[i]), BEAT * 2); await beat(); }
    } };
  }],
  ['.cards li', el => {
    const head = $('b', el), title = head ? words(head) : [], body = words(el).filter(w => !head?.contains(w));
    late(el);
    return { el, lead: 2, async play() { arrive(el); await beat(3); await type(title); await type(body, 2); } };
  }],
  ['.rows li', el => {
    const num = $('i', el), pill = $(':scope > span', el), w = words(pill);
    [num, pill].forEach(late);
    return { el, lead: 2, async play() { arrive(num, 'grow'); await beat(2); arrive(pill); await beat(2); await type(w, 2); } };
  }],
  ['.faq details', el => {
    const w = words($('summary', el));
    late(el);
    return { el, lead: 2, async play() { arrive(el); await beat(2); await type(w, 2); } };
  }],
  ['.foot', el => {
    const w = words(el);
    return { el, lead: 1, play: () => type(w, 2) };
  }],
  ['.end-actions', el => {
    const buttons = $$('button', el);
    const labels = buttons.map(b => words(b));
    buttons.forEach(late);
    return { el, lead: 2, async play() {
      for (let i = 0; i < buttons.length; i++) { arrive(buttons[i], 'grow'); await beat(2); type(labels[i], 2); }
    } };
  }],
];

export function buildScreens() {
  if (still() || !('IntersectionObserver' in window)) return $$('.live').forEach(openLive);
  const blocks = new Map();
  for (const [selector, make] of MAKERS) for (const el of $$(selector.split(', ').map(s => (s === '.foot' ? s : `main ${s}`)).join(', '))) blocks.set(el, make(el));

  // blocks take turns, top to bottom, but none ever waits long: you must not be kept waiting by your own scrolling
  let free = 0;
  const seen = new IntersectionObserver(entries => {
    const reached = entries.filter(e => e.isIntersecting).map(e => blocks.get(e.target))
      .sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    for (const block of reached) {
      seen.unobserve(block.el);
      const now = performance.now(), at = Math.min(Math.max(now, free), now + 700);
      free = at + block.lead * BEAT;
      setTimeout(block.play, at - now);
    }
  }, { rootMargin: '0px 0px -48px 0px' });
  blocks.forEach(block => seen.observe(block.el));

  // an answer forms as it opens, and goes back the way it came before it closes
  for (const details of $$('.faq details')) {
    const answer = words($('p', details));
    let busy = false;
    $('summary', details).addEventListener('click', async e => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      if (details.open) { await untype(answer, 4); details.open = false; }
      else { answer.forEach(late); details.open = true; await beat(); await type(answer, 3); }
      busy = false;
    });
  }
}

// ---------- screenshots that switch: the squares close over one picture and open on the next ----------
export function buildViewers() {
  for (const viewer of $$('.viewer')) {
    const frame = $('.shot', viewer), img = $('img', frame), tabs = $$('[role="tab"]', viewer);
    $('[role="tablist"]', viewer).setAttribute('aria-label', viewer.dataset.name);
    const cover = tiles(frame);
    let turn = 0;
    const pick = async (tab, quiet) => {
      tabs.forEach(t => { t.setAttribute('aria-selected', String(t === tab)); t.tabIndex = t === tab ? 0 : -1; });
      const src = `img/shots/${tab.dataset.src}.jpg`;
      if (quiet || img.getAttribute('src') === src) return;
      const mine = ++turn;
      await cover.cover();
      if (mine !== turn) return;
      img.src = src; img.alt = tab.dataset.alt;
      await img.decode().catch(() => {});
      if (mine === turn) await cover.uncover();
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => pick(t));
      t.addEventListener('keydown', e => {
        const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        const next = tabs[(i + step + tabs.length) % tabs.length];
        next.focus(); pick(next);
      });
    });
    pick(tabs[0], true);
  }
}
