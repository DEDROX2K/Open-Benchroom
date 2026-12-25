// Trait calibration as a game (user's pictures, 2026-12-24): one statement at a time on the left, its own colour and its
// own place on the body on the right, a line joining the two. After the tenth, the chart. Data and scoring: traits.js.
import { h, icon, toast } from '../ui.js';
import { game, late, show, away } from '../game.js';
import { STATEMENTS, TRAITS, ORDER, SCALE, FAULTS, VIRTUES, scores, band, complete, reading, steps } from './traits.js';

const W = 565, H = 1790; // body.png

/** `io`: { data(), answer(id, n), why(id, text), pick(kind, list), target(trait, level), retake(), back() }. Returns { el, update(), destroy() }. */
export function createCalibration(io) {
  let aiming = false;
  const g = game(), { beat, alive } = g;
  const answers = () => io.data().answers;
  let at = 0, report = complete(answers()), writing = false, turn = 0;
  if (!report) at = Math.max(0, STATEMENTS.findIndex(s => !answers()[s.id]));

  const back = late(h('button.tc-home', { type: 'button', 'aria-label': 'Back to Compass', html: icon('chevron-left', 16), on: { click: () => io.back() } }));
  const title = late(h('h2.tc-title', 'Calibration'));
  const pixels = h('div.tc-pixels', { 'aria-hidden': 'true' }, Array.from({ length: 24 }, (_, i) => h('i' + ('110011001100001100110011'[i] === '1' ? '' : '.no'), { style: `animation-delay:${(i * 7 % 11) * 320}ms` })));

  const spots = STATEMENTS.map((s, i) => late(h('button.tc-spot', { type: 'button', style: `left:${s.at[0] / W * 100}%;top:${s.at[1] / H * 100}%;background:${s.color}`,
    title: `${i + 1} · ${TRAITS[s.trait].name}: ${s.text.replace('I see myself as ', '')}`, 'aria-label': `Statement ${i + 1}, ${TRAITS[s.trait].name}`, on: { click: () => goTo(i) } })));
  const target = h('div.tc-target', { html: TARGET });
  const figure = late(h('img.tc-figure', { src: new URL('./body.png', import.meta.url).href, alt: '', width: W, height: H }));
  const body = h('div.tc-body', figure, spots, target);
  const wire = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  wire.setAttribute('class', 'tc-wire'); wire.setAttribute('aria-hidden', 'true');
  const main = h('div.tc-main');
  const stage = h('div.tc-stage', wire, main, body);
  const again = h('button.tc-write.tc-again', { type: 'button', hidden: true, on: { click: () => {
    const undo = io.retake(); goTo(0); toast('Answers cleared', { label: 'Undo', run: () => { undo(); report = true; swap(chart); } });
  } } }, h('span.tc-ic', { html: icon('refresh', 14) }), h('span', 'Start again'));
  const el = h('div.tc', h('header.tc-top', back, title, again, pixels), stage);

  /** The line from the card to the place on the body. */
  function draw(fresh) {
    const card = main.querySelector('.tc-card'), spot = spots[at];
    if (going) return;
    if (report || !card || !el.isConnected) { wire.replaceChildren(); return; }
    const o = stage.getBoundingClientRect(), a = card.getBoundingClientRect(), b = spot.getBoundingClientRect();
    const x0 = a.right - o.left, y0 = a.top + a.height / 2 - o.top, x1 = b.left + b.width / 2 - o.left, y1 = b.top + b.height / 2 - o.top;
    const line = wire.firstChild || wire.appendChild(document.createElementNS(wire.namespaceURI, 'path'));
    line.setAttribute('pathLength', '1');
    line.setAttribute('d', `M${x0} ${y0} H${x0 + (x1 - x0) * 0.55} L${x1 - Math.min(160, (x1 - x0) * 0.25)} ${y1} H${x1}`);
    if (fresh) { line.style.animation = 'none'; line.getBoundingClientRect(); line.style.animation = ''; }
  }

  /** What is on show leaves, then `build` makes the next. Asked again meanwhile, the latest wins. */
  let going = null;
  function swap(build) {
    const busy = going;
    going = build;
    if (busy) return;
    main.style.pointerEvents = 'none';
    away([['shrink', target], ['wipe', wire], ['wipe', main.firstElementChild]]).then(undo => {
      if (!alive()) return;
      const next = going;
      going = null; main.style.pointerEvents = '';
      undo(); next();
    });
  }
  function goTo(i) { at = i; report = false; writing = false; swap(question); }
  function next() {
    if (!answers()[STATEMENTS[at].id]) return;
    if (at < STATEMENTS.length - 1) return goTo(at + 1);
    const open = STATEMENTS.findIndex(s => !answers()[s.id]);
    if (open >= 0) return goTo(open);
    report = true; swap(chart);
  }

  function pick(n) {
    if (going) return;
    io.answer(STATEMENTS[at].id, n);
    paintScale();
  }
  function paintScale() {
    const got = answers()[STATEMENTS[at].id];
    main.querySelectorAll('.tc-n').forEach((b, i) => b.setAttribute('aria-pressed', String(got === i + 1)));
    const on = main.querySelector('.tc-next');
    if (on) on.disabled = !got;
    spots[at].classList.toggle('done', !!got);
  }

  /** The note under the scale: a button that grows into a box to write in. */
  function note(s) {
    const slot = main.querySelector('.tc-why');
    const shut = async () => { writing = false; await away([['roll', slot.firstElementChild]]); if (!writing && slot.isConnected) note(s); };
    if (!writing) {
      const has = !!io.data().why[s.id]?.trim();
      slot.replaceChildren(h('button.tc-write', { type: 'button', on: { click: () => { writing = true; note(s); slot.querySelector('textarea').focus(); } } },
        h('span.tc-ic', { html: has ? icon('check', 14) : icon('edit', 14) }), h('span', has ? 'Edit why' : 'Write why')));
      return;
    }
    const ta = h('textarea', { 'aria-label': 'Why', placeholder: 'Tell me why…', maxlength: 2000 });
    ta.value = io.data().why[s.id] || '';
    ta.addEventListener('input', () => io.why(s.id, ta.value));
    ta.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } });
    slot.replaceChildren(h('div.tc-note', ta, h('button.tc-done', { type: 'button', on: { click: shut } }, h('span', 'Done'), h('span.tc-ic', { html: icon('sparkles', 14) }))));
  }

  async function question() {
    const mine = ++turn, s = STATEMENTS[at], text = g.say('p', s.text);
    el.style.setProperty('--tc', s.color);
    el.classList.remove('charted'); again.hidden = true;
    const arrow = (cls, name, label, run, off) => h(`button.${cls}`, { type: 'button', 'aria-label': label, disabled: off, html: icon(name, 16), on: { click: run } });
    main.replaceChildren(h('div.tc-ask',
      h('div.tc-arrows', arrow('tc-prev', 'back', 'Previous statement', () => goTo(at - 1), at === 0), arrow('tc-next', 'right', at === STATEMENTS.length - 1 ? 'See your map' : 'Next statement', next, true)),
      h('div.tc-head', h('h3', `${TRAITS[s.trait].name} //`), h('span', { 'aria-label': `Statement ${at + 1} of ${STATEMENTS.length}` }, String(at + 1))),
      h('div.tc-row', h('i.tc-flag'), h('div.tc-card', text), h('i.tc-star')),
      h('div.tc-scale', { role: 'group', 'aria-label': 'How well this fits you, 1 to 7' }, SCALE.map((label, i) => h('button.tc-n', { type: 'button', title: label, 'aria-label': `${i + 1}, ${label}`, 'aria-pressed': 'false', on: { click: () => pick(i + 1) } }, String(i + 1)))),
      h('div.tc-ends', h('span', '1// Strongly disagree'), h('span', '7// Strongly agree')),
      h('div.tc-why')));
    note(s);
    paintScale();
    spots.forEach((spot, i) => spot.classList.toggle('on', i === at));
    target.style.left = spots[at].style.left; target.style.top = spots[at].style.top;
    target.innerHTML = TARGET; // the rings arrive again, one by one
    draw(true);
    await beat(2);
    if (mine === turn) text.enter();
  }

  function chart() {
    ++turn;
    el.classList.add('charted'); again.hidden = false;
    el.style.setProperty('--tc', '#0F0F0A');
    wire.replaceChildren();
    spots.forEach(spot => { spot.classList.remove('on'); spot.classList.add('done'); });
    const r = reading(answers()), why = io.data().why;
    const rows = ORDER.map(t => {
      const v = r.scores[t], mine = STATEMENTS.filter(s => s.trait === t);
      const meter = h('div.tc-meter', { role: 'img', 'aria-label': `${v?.toFixed(1)} of 7` }, Array.from({ length: 14 }, (_, i) => late(h('i' + (i < Math.round(v * 2) ? '.on' : '')))));
      return h('div.tc-trait', { style: `--tc:${mine[0].color}`, 'data-trait': t },
        h('div.tc-name', h('b', TRAITS[t].name), h('small', TRAITS[t].desc)),
        meter,
        h('div.tc-val', h('b', v.toFixed(1)), h('small', band(v))),
        mine.filter(s => why[s.id]?.trim()).map(s => h('p.tc-said', why[s.id].trim())));
    });
    const chips = (kind, label, all) => {
      const mine = () => io.data()[kind] ?? r[kind];
      const count = h('span');
      const list = h('div.tc-chips', all.map(name => h('button.tc-chip' + (r[kind].includes(name) ? '.hint' : ''), { type: 'button', on: { click: () => {
        const now = mine(), had = now.includes(name);
        if (!had && now.length >= 3) return toast(`Up to three ${kind}. Take one off first.`);
        io.pick(kind, had ? now.filter(x => x !== name) : [...now, name]);
        paint();
      } } }, name)));
      const paint = () => { [...list.children].forEach((b, i) => b.setAttribute('aria-pressed', String(mine().includes(all[i])))); count.textContent = `${mine().length} / 3`; };
      paint();
      return h('div', h('div.tc-pickhead', h('h4', label), count), list);
    };
    main.replaceChildren(h('div.tc-report',
      h('h3', 'Your trait map //'), rows,
      h('div.tc-acts', h('button.tc-write.tc-aim', { type: 'button', 'aria-pressed': String(aiming), on: { click: () => { aiming = !aiming; aimAll(r.scores); } } }, h('span.tc-ic', { html: icon('edit', 14) }), h('span', 'Choose my levels'))),
      h('h3', 'Patterns to look at //'), h('div.tc-patterns', r.patterns.map(p => h('article', h('b', p.title), h('p', p.text)))),
      h('h3', 'Name them //'), h('div.tc-picks', chips('faults', 'Faults to watch', FAULTS), chips('virtues', 'Virtues to use', VIRTUES)),
      h('p.tc-fine', 'Dotted ones are suggested from your answers. Ten statements is a short measure: a place to start thinking, not a diagnosis.'),
      h('div.tc-acts',
        h('button.tc-write', { type: 'button', on: { click: () => goTo(0) } }, h('span.tc-ic', { html: icon('back', 14) }), h('span', 'Change answers')))));
    fill(turn);
    if (aiming) aimAll(r.scores);
  }

  /** Choosing levels: each meter takes a level; pointing at one previews it, with what would get you there. */
  function aimAll(now) {
    const button = main.querySelector('.tc-aim');
    button.setAttribute('aria-pressed', String(aiming));
    button.lastChild.textContent = aiming ? 'Done choosing' : 'Choose my levels';
    for (const row of main.querySelectorAll('.tc-trait')) {
      const t = row.dataset.trait, v = now[t], meter = row.querySelector('.tc-meter'), value = row.querySelector('.tc-val');
      const wanted = () => io.data().targets?.[t];
      let card = row.querySelector('.tc-plan');
      const paint = want => {
        const lit = Math.round((want ?? v) * 2), has = Math.round(v * 2);
        [...meter.children].forEach((c, i) => { c.classList.toggle('on', i < lit); c.classList.toggle('new', i >= has && i < lit); c.classList.toggle('less', i >= lit && i < has); });
        value.replaceChildren(h('b', (want ?? v).toFixed(1)), h('small', want == null ? band(v) : `now ${v.toFixed(1)}`));
        if (want == null) { card?.remove(); card = null; return; }
        if (!card) row.append(card = h('div.tc-plan'));
        card.replaceChildren(...steps(t, v, want).map(text => h('p', text)));
      };
      const cells = Array.from({ length: 14 }, (_, i) => {
        if (!aiming) return h('i');
        const level = (i + 1) / 2;
        return h('button', { type: 'button', 'aria-label': `${TRAITS[t].name}: aim for ${level}`, on: {
          pointerenter: () => paint(level), focus: () => paint(level),
          click: () => { io.target(t, level); paint(level); },
        } });
      });
      meter.replaceChildren(...cells);
      meter.setAttribute('role', aiming ? 'group' : 'img');
      meter.onpointerleave = aiming ? () => paint(wanted()) : null;
      paint(wanted());
    }
  }
  /** The meters fill square by square. */
  async function fill(mine) {
    const meters = [...main.querySelectorAll('.tc-meter')];
    for (let i = 0; i < 14 && alive() && mine === turn; i++) { meters.forEach(m => show(m.children[i])); await beat(); }
  }

  function keys(e) {
    if (report || !el.isConnected || !el.offsetParent || e.target.closest?.('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!document.body.classList.contains('compass-open')) return;
    if (e.key >= '1' && e.key <= '7') pick(+e.key);
    else if (e.key === 'ArrowRight') next();
    else if (e.key === 'ArrowLeft' && at) goTo(at - 1);
    else return;
    e.preventDefault();
  }
  addEventListener('keydown', keys);
  const watcher = new ResizeObserver(() => draw());
  watcher.observe(stage); watcher.observe(main);
  g.onEnd(() => { removeEventListener('keydown', keys); watcher.disconnect(); });

  async function play() {
    for (const part of [back, title, figure, ...spots]) { if (!alive()) return; show(part); await beat(); }
    g.showOff(el);
  }

  let started = false;
  return {
    el,
    /** Called once it is on the page, and again whenever the data may have changed elsewhere. */
    update() {
      if (!started) { started = true; report ? chart() : question(); play(); return; }
      if (!report && !going) { paintScale(); draw(); }
    },
    async leave() {
      el.style.pointerEvents = 'none';
      await away([['wipe', [back, title, again]], ['wipe', figure], ['shrink', [...spots, target]], ['wipe', [wire, main.firstElementChild]]]);
    },
    destroy() { g.destroy(); el.remove(); },
  };
}
