// "How it works" frames: a small stand-in of a screen that does the thing, in hard frames, over and over, in place
// of paragraphs about it. Each is a <figure class="demo" data-demo="..."> in index.html. With reduced motion it is
// drawn once, finished.
import { h, icon } from './kit/ui.js';
import { still } from './kit/game.js';
import { arrive, words, type } from './motion.js';

const wait = ms => new Promise(done => setTimeout(done, still() ? 0 : ms));
const put = async (parent, el, kind, hold = 320) => { parent.append(el); arrive(el, kind); await wait(hold); return el; };
/** Words formed one by one inside `el`. */
const say = async (el, text) => { el.textContent = text; await type(words(el)); };
/** Letters typed a few at a time, as a hand would. */
async function key(el, text) {
  for (let i = 3; i < text.length + 3; i += 3) { el.textContent = text.slice(0, i); await wait(160); }
}

const DEMOS = {
  pages: {
    steps: ['Write', 'Tick', 'Type / to ask'],
    async play(stage, step) {
      const page = h('div.dm-page'), side = h('div.dm-side');
      stage.append(page, side);
      step(0);
      await say(await put(page, h('b.dm-title'), 'open', 160), 'Pricing notes');
      await say(await put(page, h('p.dm-h'), 'open', 160), 'Three plans');
      const items = [];
      for (const text of ['Ask five people', 'Compare similar apps']) {
        const label = h('span'), row = h('p.dm-check', h('i'), label);
        await put(page, row, 'open', 160);
        await say(label, text);
        items.push(row);
      }
      await wait(640);
      step(1);
      for (const row of items) { row.classList.add('on'); arrive(row.firstChild, 'grow'); await wait(640); }
      step(2);
      const line = await put(page, h('p.dm-ask'), 'open', 160);
      await key(line, '/ ideas for pricing');
      await wait(480);
      const note = await put(side, h('p.dm-note', { html: icon('sparkles', 14) }, h('span')), 'open', 480);
      line.classList.add('sent');
      await say(note.lastChild, 'Try a yearly discount. Two months free is easy to say.');
    },
  },
  tasks: {
    steps: ['Add', 'Finish', 'Drag'],
    async play(stage, step) {
      const list = h('div.dm-list');
      await put(stage, h('b.dm-group', 'This week'), 'open');
      stage.append(list);
      step(0);
      const rows = [];
      for (const [name, date] of [['Write the announcement', 'Mon'], ['Price page copy', 'Tue'], ['Reply to testers', 'Wed']]) {
        const label = h('span.dm-name'), state = h('span.dm-state');
        const row = h('p.dm-row', h('i'), label, state, h('span.dm-date', date));
        await put(list, row, 'open', 160);
        await say(label, name);
        rows.push(row);
      }
      const status = async (row, cls, text) => { const s = row.children[2]; s.className = `dm-state ${cls}`; s.textContent = text; arrive(s, 'grow'); await wait(640); };
      await wait(480);
      step(1);
      await status(rows[0], 'work', 'Working on it');
      await status(rows[0], 'done', 'Done');
      rows[0].classList.add('on');
      await wait(640);
      step(2);
      // lifted, carried up three frames at a time, set down
      const carried = rows[2], rise = carried.offsetTop - rows[0].offsetTop, drop = rows[1].offsetTop - rows[0].offsetTop;
      carried.classList.add('up');
      await wait(480);
      const move = (el, y) => still() ? null : el.animate([{ transform: 'none' }, { transform: `translateY(${y}px)` }], { duration: 480, easing: 'steps(3, end)', fill: 'forwards' });
      const moves = [move(carried, -rise), move(rows[0], drop), move(rows[1], drop)];
      await wait(640);
      moves.forEach(a => a?.cancel());
      list.prepend(carried);
      await wait(320);
      carried.classList.remove('up');
    },
  },
  board: {
    steps: ['Write a thought', 'Branch', 'Ask the board'],
    async play(stage, step) {
      const lines = h('div.dm-lines', { html: '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"></svg>' }).firstChild;
      stage.append(lines.parentNode);
      const link = (x1, y1, x2, y2) => {
        const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        Object.entries({ x1, y1, x2, y2 }).forEach(([k, v]) => l.setAttribute(k, v));
        lines.append(l);
      };
      const note = async (x, y, text, cls = '') => {
        const label = h('span'), el = h(`p.dm-card${cls}`, { style: `left:${x}%;top:${y}%` }, cls ? h('i', { html: icon('sparkles', 14) }) : null, label);
        await put(stage, el, 'open', 240);
        await say(label, text);
        return el;
      };
      step(0);
      await note(50, 18, 'What should the first run show?');
      await wait(480);
      step(1);
      for (const [x, text] of [[18, 'A sample list'], [50, 'A blank page'], [82, 'One question']]) {
        link(50, 18, x, 52);
        await wait(240);
        await note(x, 52, text);
      }
      await wait(480);
      step(2);
      link(18, 52, 34, 83);
      await wait(240);
      await note(34, 83, 'Start with the sample: it shows what to do.', '.ai');
    },
  },
};

const started = new WeakSet();
export function playDemo(figure) {
  const demo = DEMOS[figure.dataset.demo];
  if (!demo || started.has(figure)) return;
  started.add(figure);
  const stage = h('div.dm-stage', { 'aria-hidden': 'true' });
  const chips = demo.steps.map(s => h('span', s));
  figure.append(stage, h('figcaption.dm-steps', chips));
  const step = at => chips.forEach((c, i) => c.classList.toggle('on', i === at));
  // it only runs while you can see it
  let seen = true;
  if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(figure);
  (async () => {
    do {
      while (!seen || document.hidden) await wait(500);
      stage.replaceChildren();
      await demo.play(stage, step);
      await wait(2600);
    } while (!still());
  })();
}
