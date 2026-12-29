// Trait calibration as a game (user's pictures, 2026-12-24): one statement at a time on the left, its own colour and its
// own place on the body on the right, a line joining the two. Five stops of twelve, one trait each, with a rest between;
// then the chart. Data and scoring: traits.js.
import { h, icon, toast } from '../ui.js';
import { play as sound } from '../sound.js';
import { game, late, show, away } from '../game.js';
import { TARGET } from '../target.js';
import { calibrationIntro } from './calibrate-intro.js';
import { STATEMENTS, TRAITS, ORDER, SCALE, FAULTS, VIRTUES, FACETS, FILES, PLACES, PER_TRAIT, scores, facetScore, band, complete, reading, questions, steps } from './traits.js';

const W = 704, H = 1995; // body.png

/** `io`: { data(), answer(id, n), why(id, text), pick(kind, list), target(trait, level), retake(), back() }. Returns { el, update(), destroy() }. */
export function createCalibration(io) {
  let aiming = false;
  const open = new Set(); // traits whose facets are showing
  const g = game(), { beat, alive } = g;
  const answers = () => io.data().answers;
  let at = 0, report = complete(answers()), writing = false, turn = 0;
  if (!report) at = Math.max(0, STATEMENTS.findIndex(s => !answers()[s.id]));

  const back = late(h('button.tc-home', { type: 'button', 'aria-label': 'Back to Compass', html: icon('chevron-left', 16), on: { click: () => io.back() } }));
  const title = late(h('h2.tc-title', 'Calibration'));
  const pixels = h('div.tc-pixels', { 'aria-hidden': 'true' }, Array.from({ length: 24 }, (_, i) => h('i' + ('110011001100001100110011'[i] === '1' ? '' : '.no'), { style: `animation-delay:${(i * 7 % 11) * 320}ms` })));

  // six places on the body, one for each facet of the stop you are on
  const spots = PLACES.map(([x, y], i) => late(h('button.tc-spot', { type: 'button', style: `left:${x / W * 100}%;top:${y / H * 100}%`,
    on: { click: () => { const first = Math.floor(at / PER_TRAIT) * PER_TRAIT + i * 2; goTo(at === first ? first + 1 : first); } } })));
  const spotFor = n => spots[Math.floor((n % PER_TRAIT) / 2)];
  const target = h('div.tc-target', { html: TARGET });
  const figure = late(h('img.tc-figure', { src: new URL('./body.png', import.meta.url).href, alt: '', width: W, height: H }));
  const body = h('div.tc-body', figure, spots, target);
  const wire = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  wire.setAttribute('class', 'tc-wire'); wire.setAttribute('aria-hidden', 'true');
  const main = h('div.tc-main');
  // the number before the one pointed at rises half way, as the one after does in CSS
  const near = (e, off) => {
    e.currentTarget.querySelector('.near')?.classList.remove('near');
    if (!off) e.target.closest('.tc-n')?.previousElementSibling?.classList.add('near');
  };
  const stage = h('div.tc-stage', wire, main, body);
  const again = h('button.tc-write.tc-again', { type: 'button', hidden: true, on: { click: () => {
    const undo = io.retake(); goTo(0); toast('Answers cleared', { label: 'Undo', run: () => { undo(); report = true; swap(chart); } });
  } } }, h('span.tc-ic', { html: icon('refresh', 14) }), h('span', 'Start again'));
  const el = h('div.tc', h('header.tc-top', back, title, again, pixels), stage);

  /** The line from the card to the place on the body. */
  function draw(fresh) {
    const card = main.querySelector('.tc-card'), spot = spotFor(at);
    if (going) return;
    if (report || !card || !el.isConnected) { wire.replaceChildren(); return; }
    const o = stage.getBoundingClientRect(), a = card.getBoundingClientRect(), b = spot.getBoundingClientRect();
    const x0 = a.right - o.left, y0 = a.top + a.height / 2 - o.top, x1 = b.left + b.width / 2 - o.left, y1 = b.top + b.height / 2 - o.top;
    const line = wire.firstChild || wire.appendChild(document.createElementNS(wire.namespaceURI, 'path'));
    line.setAttribute('pathLength', '1');
    // one column: out to the nearer side of the screen, up it, and across to the place on the body
    const left = x1 < o.width / 2;
    line.setAttribute('d', matchMedia('(max-width: 640px)').matches
      ? `M${left ? 12 : o.width - 12} ${y0} H${left ? 5 : o.width - 5} V${y1} H${x1}`
      : `M${x0} ${y0} H${x0 + (x1 - x0) * 0.55} L${x1 - Math.min(160, (x1 - x0) * 0.25)} ${y1} H${x1}`);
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
    const stopDone = at % PER_TRAIT === PER_TRAIT - 1 && STATEMENTS.slice(at + 1, at + 1 + PER_TRAIT).some(s => !answers()[s.id]);
    if (stopDone) { at += 1; writing = false; return swap(rest); }
    if (at < STATEMENTS.length - 1) return goTo(at + 1);
    const open = STATEMENTS.findIndex(s => !answers()[s.id]);
    if (open >= 0) return goTo(open);
    report = true; sound('complete'); swap(chart);
  }

  // Auto skip: a rating moves on by itself, after long enough to see it land. Remembered for next time.
  const AUTO = 'benchroom.compass.autoskip';
  let auto = localStorage.getItem(AUTO) === '1', picks = 0;
  function pick(n) {
    if (going) return;
    io.answer(STATEMENTS[at].id, n);
    paintScale();
    const mine = ++picks, here = at;
    if (auto && !writing) beat(3).then(() => { if (mine === picks && here === at && auto && !writing && !going && !report && alive() && el.isConnected) next(); });
  }
  function autoButton() {
    const button = h('button.tc-auto', { type: 'button', 'aria-label': 'Auto skip', 'aria-pressed': String(auto), on: { click: () => {
      auto = !auto; picks++;
      localStorage.setItem(AUTO, auto ? '1' : '0');
      button.setAttribute('aria-pressed', String(auto));
      // its name is said once, the first time it is ever touched
      if (!localStorage.getItem(AUTO + '.said')) {
        localStorage.setItem(AUTO + '.said', '1');
        button.classList.add('say');
        setTimeout(() => button.classList.remove('say'), 1920);
      }
    } } }, h('span.tc-auto-word', h('span', 'Auto skip')), h('span.tc-ic', { html: icon('refresh', 14) }));
    return button;
  }
  function paintScale() {
    const got = answers()[STATEMENTS[at].id];
    main.querySelectorAll('.tc-n').forEach((b, i) => b.setAttribute('aria-pressed', String(got === i + 1)));
    const on = main.querySelector('.tc-next');
    if (on) on.disabled = !got;
    paintSpots();
    main.querySelectorAll('.tc-prog i').forEach((c, i) => c.classList.toggle('on', !!answers()[STATEMENTS[at - at % PER_TRAIT + i].id]));
  }
  function paintSpots() {
    const stop = at - at % PER_TRAIT;
    spots.forEach((spot, i) => {
      const mine = STATEMENTS.slice(stop + i * 2, stop + i * 2 + 2), from = stop + i * 2 + 1;
      spot.hidden = false;
      spot.style.background = mine[0].color;
      spot.title = `${TRAITS[mine[0].trait].name}: statements ${from} and ${from + 1}`;
      spot.setAttribute('aria-label', spot.title);
      spot.classList.toggle('on', i === Math.floor((at % PER_TRAIT) / 2));
      spot.classList.toggle('done', mine.every(s => answers()[s.id]));
    });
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
    el.classList.remove('charted', 'resting'); again.hidden = true;
    const arrow = (cls, name, label, run, off) => h(`button.${cls}`, { type: 'button', 'aria-label': label, disabled: off, html: icon(name, 16), on: { click: run } });
    main.replaceChildren(h('div.tc-ask',
      h('div.tc-arrows', autoButton(), arrow('tc-prev', 'back', 'Previous statement', () => goTo(at - 1), at === 0), arrow('tc-next', 'right', at === STATEMENTS.length - 1 ? 'See your map' : 'Next statement', next, true)),
      h('div.tc-head', h('h3', `${TRAITS[s.trait].name} //`), h('span', { 'aria-label': `Statement ${at + 1} of ${STATEMENTS.length}` }, `${at + 1} / ${STATEMENTS.length}`)),
      h('div.tc-prog', { 'aria-hidden': 'true' }, Array.from({ length: PER_TRAIT }, () => h('i'))),
      h('div.tc-row', h('i.tc-flag'), h('div.tc-card', text), h('i.tc-star')),
      h('div.tc-scale', { role: 'group', 'aria-label': 'How well this fits you, 1 to 7', on: { pointerover: e => near(e), focusin: e => near(e), pointerleave: e => near(e, true), focusout: e => near(e, true) } }, SCALE.map((label, i) => h('button.tc-n', { type: 'button', 'data-sound': 'progress', title: label, 'aria-label': `${i + 1}, ${label}`, 'aria-pressed': 'false', on: { click: () => pick(i + 1) } }, String(i + 1)))),
      h('div.tc-ends', h('span', '1// Strongly disagree'), h('span', '7// Strongly agree')),
      h('div.tc-why')));
    note(s);
    paintScale();
    target.style.left = spotFor(at).style.left; target.style.top = spotFor(at).style.top;
    target.innerHTML = TARGET; // the rings arrive again, one by one
    draw(true);
    await beat(2);
    if (mine === turn) text.enter();
    await beat(2);
    if (mine === turn) draw(); // once the card is its full size
  }

  /** A card with no statement on it: the way in, and the rest between two stops. */
  function pause(title, parts, buttons) {
    ++turn;
    el.classList.remove('charted'); el.classList.add('resting'); again.hidden = true;
    wire.replaceChildren();
    paintSpots();
    main.replaceChildren(h('div.tc-ask', h('div.tc-head', h('h3', `${title} //`)), parts, h('div.tc-acts.tc-go', buttons)));
    el.style.setProperty('--tc', TRAITS[STATEMENTS[at].trait].color);
  }
  const button = (label, name, run, main_) => h(`button.tc-write${main_ ? '.tc-start' : ''}`, { type: 'button', on: { click: run } }, h('span.tc-ic', { html: icon(name, 14) }), h('span', label));
  // the two designed screens before the first statement (calibrate-intro.js); the header says where you are meanwhile
  let way = null;
  function intro() {
    ++turn;
    el.classList.add('onboarding', 'resting'); again.hidden = true;
    wire.replaceChildren();
    const extra = [h('span.ci-chip', '//Onboarding'), h('span.ci-sub', 'Big 5 Personality test')];
    title.append(...extra);
    way = calibrationIntro({ onExit: () => io.back(), onStart: () => {
      way.destroy(); way = null;
      extra.forEach(x => x.remove());
      el.classList.remove('onboarding', 'resting');
      question();
    } });
    el.append(way.el);
  }
  function rest() {
    const done = TRAITS[STATEMENTS[at - 1].trait].name, next_ = TRAITS[STATEMENTS[at].trait].name;
    pause(`${done}: done`, h('div.tc-info', h('p', `Twelve statements down, ${STATEMENTS.length - at} to go. Keep going into ${next_}, or stop here. Nothing is lost: you will come back to this exact statement.`)),
      [button('Continue now', 'right', () => goTo(at), true), button('Stop here for now', 'chevron-left', () => io.back())]);
  }

  function chart() {
    ++turn;
    el.classList.add('charted'); el.classList.remove('resting'); again.hidden = false;
    el.style.setProperty('--tc', '#0F0F0A');
    wire.replaceChildren();
    spots.forEach((spot, i) => { // on the chart, one dot for each trait
      const t = ORDER[i];
      spot.hidden = !t; spot.classList.remove('on'); spot.classList.add('done');
      if (!t) return;
      spot.style.background = TRAITS[t].color; spot.title = TRAITS[t].name; spot.setAttribute('aria-label', spot.title);
    });
    const r = reading(answers()), why = io.data().why;
    const rows = ORDER.map(t => {
      const v = r.scores[t], mine = STATEMENTS.filter(s => s.trait === t);
      const facets = h('div.tc-facets', FACETS.filter(f => f.trait === t).map(f => {
        const fv = facetScore(answers(), f.key);
        return h('div.tc-facet', h('span', f.name), h('span.tc-bar', h('i', { style: `width:${fv == null ? 0 : (fv - 1) / 6 * 100}%` })), h('span', fv == null ? '-' : fv.toFixed(1)));
      }));
      facets.hidden = !open.has(t);
      const label = () => (open.has(t) ? 'Hide the facets' : 'Show the six facets');
      const more = h('button.tc-more', { type: 'button', 'aria-expanded': String(open.has(t)), on: { click: () => {
        open.has(t) ? open.delete(t) : open.add(t);
        facets.hidden = !open.has(t); more.textContent = label(); more.setAttribute('aria-expanded', String(open.has(t)));
      } } }, label());
      const meter = h('div.tc-meter', { role: 'img', 'aria-label': `${v?.toFixed(1)} of 7` }, Array.from({ length: 14 }, (_, i) => late(h('i' + (i < Math.round(v * 2) ? '.on' : '')))));
      return h('div.tc-trait', { style: `--tc:${TRAITS[t].color}`, 'data-trait': t },
        h('div.tc-name', h('b', TRAITS[t].name), h('small', TRAITS[t].desc)),
        meter,
        h('div.tc-val', h('b', v.toFixed(1)), h('small', band(v))),
        more, facets,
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
    const before = io.data().before?.scores;
    const since = before && h('div.tc-since', ORDER.map(t => {
      const d = r.scores[t] - before[t];
      return h('span', `${TRAITS[t].name} `, h('span.tc-way', { html: icon(d > 0.3 ? 'up' : d < -0.3 ? 'down' : 'right', 14) }), ` ${d > 0.3 ? '+' : ''}${d.toFixed(1)}`);
    }));
    main.replaceChildren(h('div.tc-report',
      since && [h('h3', 'Since your last calibration //'), since],
      h('h3', 'Your trait map //'), rows,
      h('div.tc-acts', h('button.tc-write.tc-aim', { type: 'button', 'aria-pressed': String(aiming), on: { click: () => { aiming = !aiming; aimAll(r.scores); } } }, h('span.tc-ic', { html: icon('edit', 14) }), h('span', 'Choose my levels'))),
      h('h3', 'Patterns to look at //'), h('div.tc-patterns', r.patterns.map(p => h('article', h('b', p.title), h('p', p.text), p.files && h('p.tc-try', `Try: ${p.files.join(', ')}`)))),
      h('h3', 'Questions worth sitting with //'), h('div.tc-patterns', questions(answers()).map(q => h('article', h('p', q)))),
      h('h3', 'Name them //'), h('div.tc-picks', chips('faults', 'Faults to watch', FAULTS), chips('virtues', 'Virtues to use', VIRTUES)),
      h('p.tc-fine', 'Dotted ones are suggested from your answers. Each score is the average of twelve statements, 1 to 7. A self-report: a place to start thinking, not a diagnosis.'),
      h('div.tc-acts',
        h('button.tc-write', { type: 'button', on: { click: () => goTo(0) } }, h('span.tc-ic', { html: icon('back', 14) }), h('span', 'Change answers')),
        h('button.tc-write', { type: 'button', on: { click: () => copy(r) } }, h('span.tc-ic', { html: icon('copy', 14) }), h('span', 'Copy summary')))));
    fill(turn);
    if (aiming) aimAll(r.scores);
  }

  function copy(r) {
    const lines = ['Compass: Trait calibration', ''];
    for (const t of ORDER) {
      lines.push(`${TRAITS[t].name}: ${r.scores[t].toFixed(1)} / 7 (${band(r.scores[t])}). Practise in: ${FILES[t].join(', ')}`);
      for (const f of FACETS.filter(f => f.trait === t)) lines.push(`  • ${f.name}: ${facetScore(answers(), f.key).toFixed(1)}`);
    }
    for (const [label, kind] of [['Faults to watch', 'faults'], ['Virtues to use', 'virtues']]) lines.push('', `${label}: ${(io.data()[kind] ?? r[kind]).join(', ') || 'none picked'}`);
    navigator.clipboard.writeText(lines.join('\n')).then(() => toast('Summary copied'), () => toast('Copying was blocked'));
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
        card.replaceChildren(...steps(t, v, want, answers()).map(text => h('p', text)));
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
    if (report || el.classList.contains('resting') || !el.isConnected || !el.offsetParent || e.target.closest?.('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!document.body.classList.contains('compass-open')) return;
    if (e.key >= '1' && e.key <= '7') pick(+e.key);
    else if (e.key === 'ArrowRight') next();
    else if ((e.key === 'ArrowLeft' || e.key === 'Backspace') && at) goTo(at - 1);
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
      if (!started) { started = true; report ? chart() : Object.keys(answers()).some(id => id > 100) ? question() : intro(); play(); return; }
      if (!report && !going && !el.classList.contains('resting')) { paintScale(); draw(); }
    },
    async leave() {
      el.style.pointerEvents = 'none';
      way?.leave();
      await away([['wipe', [back, title, again]], ['wipe', figure], ['shrink', [...spots, target]], ['wipe', [wire, main.firstElementChild]]]);
    },
    destroy() { way?.destroy(); g.destroy(); el.remove(); },
  };
}
