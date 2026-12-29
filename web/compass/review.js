// Compass Review: what has changed, in the user's own words and ratings, then and now. One view at a time and one button
// on. No AI, no network of its own, no scores and no verdicts: numbers, dates and the words as they were written.
// Snapshots and sums: review-data.js. Played with the game-feel kit, under the same head as Fear and the Sector grid.
import { h, icon, dropdown } from '../ui.js';
import { game, late, show, away } from '../game.js';
import { ALL_ICONS } from '../icons-all.js';
import { play as sound } from '../sound.js';
import { crisisLine, hasCrisis } from './safety.js';
import { STAGES, STAGE_NAMES, CHECKIN_REQUIRED } from './questions.js';
import { STATES, liveFears, stateOf } from './fear-data.js';
import { SECTORS } from './sectors-data.js';
import { FIELDS } from './loopmap.js';
import { liveLoops, currentCycle, cycleEnd, nextCheckin, phaseOf } from './model.js';
import { complete, scores, ORDER, TRAITS } from './traits.js';
import { calibrated } from './traits.js';
import { TRAITS as COMPARED, everyone, picked, myScores, differences, NEAR } from './compare-data.js';
import { series, cycles, hasCycle, latest, weekCounts, gapSeries, thenAndNow, unsafeFear } from './review-data.js';

const day = at => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const dayOf = ymd => { const [y, m, d] = ymd.split('-').map(Number); return day(new Date(y, m - 1, d)); };
const VIEWS = ['Then and now', 'Fears', 'Habits', 'Sector gaps', 'Weekly check-ins', 'Comparison'];
const VIEW_ICONS = ['clock', 'fire', 'loop', 'sectors', 'calendar-check', 'users'];
const STATE_NAMES = Object.fromEntries(STATES);

/** `io`: { data(), history(), back(), ready(), open(screen), start }. Returns { el, update(), leave(), destroy() }. */
export function createReview(io) {
  const g = game(), { beat, alive } = g;
  let at = io.start === 'compare' ? VIEWS.indexOf('Comparison') : 0, painted = '', chosen = ['', ''];

  const line = crisisLine(Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.language);
  const helpline = () => h('span.rv-help', 'Not shown here. If you are thinking about hurting yourself or about not going on, please talk to a person now. ', h('b', `${line.name}: ${line.number}`));

  const back = late(h('button.tc-home', { type: 'button', 'aria-label': 'Back to Compass', html: icon('chevron-left', 16), on: { click: () => io.back() } }));
  const title = late(h('h2.tc-title', 'Review'));
  const pixels = h('div.tc-pixels', { 'aria-hidden': 'true' }, Array.from({ length: 24 }, (_, i) => h('i' + ('110011001100001100110011'[i] === '1' ? '' : '.no'), { style: `animation-delay:${(i * 7 % 11) * 320}ms` })));
  const main = h('div.tc-main');
  const next = h('button.rv-next', { type: 'button', on: { click: () => go((at + 1) % VIEWS.length) } });
  const foot = late(h('footer.rv-foot', next));
  const go = i => { at = i; paint(); main.scrollTop = 0; el.closest('.cm-scroll')?.scrollTo(0, 0); sound('open'); };
  const tabs = () => h('div.rv-tabs', VIEWS.map((name, i) => h('button', { type: 'button', title: name, 'aria-label': name, 'aria-pressed': String(i === at), on: { click: () => go(i) },
    html: `<svg class="ic px21" data-i="${VIEW_ICONS[i]}" viewBox="0 0 14 14" width="21" height="21" fill="currentColor" aria-hidden="true"><path d="${ALL_ICONS[VIEW_ICONS[i]]}"/></svg>` })));
  const el = h('div.tc.rv', h('header.tc-top', back, title, pixels), main, foot);

  // ---------- the pieces ----------
  const empty = (...says) => h('div.rv-empty', h('p', h('b', 'Nothing to compare yet.')), says.map(s => h('p', s)));
  const own = text => (hasCrisis(text) ? helpline() : h('span.rv-words', text));
  /** Dated points, each a number over a column of squares. The squares are all one colour: no verdict. */
  const points = (list, max, value, under) => h('ol.rv-points', list.map(p => h('li',
    h('b', String(value(p))),
    h('span.rv-squares', { 'aria-hidden': 'true' }, Array.from({ length: max }, (_, i) => h('i' + (i < value(p) ? '.on' : '')))),
    h('time', day(p.at)),
    under ? h('small', under(p)) : null)));

  // ---------- 1. then and now ----------
  function then() {
    const data = io.data(), saved = cycles(io.history()), parts = [];
    if (saved.length < 2) {
      const c = currentCycle(data);
      parts.push(empty(
        'This puts your own words from two cycles side by side. A cycle’s Past, Present and Future answers are saved when it ends.',
        `Cycles saved so far: ${saved.length}.`,
        !c ? 'Your first is saved after you start a cycle, write in it, and it ends.'
          : phaseOf(c) === 'ended' && hasCycle(io.history(), c) ? 'The next is saved when your next cycle ends.'
            : `Cycle ${c.n} ends on ${dayOf(cycleEnd(c))}. Its words are saved the next time Compass is open after that.`));
    } else {
      const byId = id => saved.find(s => s.key === id);
      if (!byId(chosen[0])) chosen[0] = saved[0].key;
      if (!byId(chosen[1])) chosen[1] = saved[saved.length - 1].key;
      const options = saved.map(s => ({ value: s.key, label: `Cycle ${s.v.n}, ${dayOf(s.v.start)}` }));
      const choose = (i, label) => h('div.rv-pick', h('span', label), dropdown({ options, value: chosen[i], title: label, onChange: v => { chosen[i] = v; paint(); } }));
      const [a, b] = chosen.map(byId);
      const head = s => h('p.rv-date', h('b', `Cycle ${s.v.n}`), h('span', `${dayOf(s.v.start)} to ${dayOf(s.v.end)}. Saved ${day(s.at)}.`));
      const side = (s, text) => h('div.rv-side', head(s), text ? own(text) : h('span.rv-none', 'Nothing written'));
      const rows = thenAndNow(a, b);
      parts.push(h('div.rv-picks', choose(0, 'First'), choose(1, 'Second')),
        STAGES.map(stage => {
          const mine = rows.filter(r => r.stage === stage);
          return mine.length ? h('section.rv-group', h('h4', STAGE_NAMES[stage]), mine.map(r => h('article.rv-card', own(r.q), h('div.rv-two', side(a, r.then), side(b, r.now))))) : null;
        }));
    }
    parts.push(calibration(data));
    return parts;
  }
  /** The last finished Calibration run, by itself. Traits are never set against an earlier run. */
  function calibration(data) {
    const c = data.calibration || {};
    const run = c.answers && complete(c.answers) ? { at: c.at, scores: scores(c.answers) } : c.before;
    if (!run?.scores) return null;
    return h('section.rv-group', h('h4', `Calibration, as of ${day(run.at)}`), h('article.rv-card', ORDER.map(t => h('p.rv-trait', h('span', TRAITS[t].name), h('b', run.scores[t] == null ? '–' : `${run.scores[t].toFixed(1)} / 7`)))));
  }

  // ---------- 2. fears ----------
  function fears() {
    const list = liveFears(io.data().fears).map(f => ({ f, points: series(io.history(), `fear/${f.id}`) }));
    if (!list.some(x => x.points.length > 1)) return [empty('This shows each fear’s rating over time, by where it sits on your board.', 'It needs two dated points for a fear. The next one is saved when you change a fear’s rating or move it on the board.')];
    return STATES.map(([state, name]) => {
      const mine = list.filter(x => stateOf(x.f) === state);
      return h('section.rv-group', h('h4', name), mine.length ? mine.map(({ f, points: p }) => (unsafeFear(f)
        ? h('article.rv-card', helpline())
        : h('article.rv-card', h('h5', f.title), points(p, 5, x => x.v.heat, x => STATE_NAMES[x.v.state]))))
        : h('p.rv-none', 'None'));
    });
  }

  // ---------- 3. habits ----------
  function habits() {
    const list = liveLoops(io.data()).map(r => ({ r, points: series(io.history(), `habit/${r.id}`) })).filter(x => x.points.length);
    if (!list.some(x => x.points.length > 1)) return [empty('This shows each habit’s strength over time, with its lie and the way out beside it.', 'It needs two dated points for a habit. The next one is saved when you change a habit’s strength in the Loop Map.')];
    return list.map(({ r, points: p }) => {
      const unsafe = [r.habit, r.lie, r.why, r.solution].some(hasCrisis);
      const said = (field, text) => h('div.rv-said', h('span', FIELDS.find(f => f.id === field).head), text ? h('span.rv-words', text) : h('span.rv-none', 'Nothing written'));
      return h('article.rv-card', unsafe ? helpline() : [h('h5', r.habit || h('span.rv-none', 'No name written')), points(p, 5, x => x.v.level), h('div.rv-two', said('lie', r.lie), said('solution', r.solution))]);
    });
  }

  // ---------- 4. sector gaps ----------
  function sectors() {
    const list = SECTORS.map(s => ({ s, points: gapSeries(io.history(), s.id) }));
    const two = list.filter(x => x.points.length > 1);
    if (!two.length) return [empty('This shows, for each part of life, how far apart “as it is” and “as you want it” are at each dated point.', 'It needs two dated points for a part rated on both sides. The next one is saved when you change a rating in the Sector Grid.')];
    const card = ({ s, points: p }) => h('article.rv-card', h('h5', s.name),
      h('p.rv-move', `Gap ${p[0].gap} on ${day(p[0].at)}, ${p[p.length - 1].gap} on ${day(p[p.length - 1].at)}`),
      points(p, 9, x => x.gap, x => `${x.nr} now, ${x.ir} wanted`));
    const last = x => x.points[x.points.length - 1].gap;
    // the two halves are set out alike: neither is the good one
    const half = (name, mine) => h('section.rv-group', h('h4', name), mine.length ? mine.map(card) : h('p.rv-none', 'None'));
    const rest = list.filter(x => x.points.length < 2);
    return [
      h('div.rv-two.rv-halves', half('Smaller gap than at first', two.filter(x => last(x) < x.points[0].gap)), half('Same or wider gap than at first', two.filter(x => last(x) >= x.points[0].gap))),
      rest.length ? h('section.rv-group', h('h4', 'Fewer than two dated points'), h('article.rv-card', rest.map(({ s, points: p }) => h('p.rv-trait', h('span', s.name), h('b', p.length ? `Gap ${p[0].gap}, ${day(p[0].at)}` : 'Not rated on both sides'))))) : null,
    ];
  }

  // ---------- 5. weekly check-ins ----------
  function weeks() {
    const data = io.data();
    if (latest(io.history(), 'week/').length < 2) {
      const n = nextCheckin(data);
      return [empty('This counts your weekly check-ins over the last 4, 8 and 12 weeks. It needs two of them.', n ? `The next check-in opens on ${day(n.at)}. It is saved when you press Done or Skip.` : 'They start once you have a cycle.')];
    }
    const [did, avoided] = CHECKIN_REQUIRED;
    return [
      h('table.rv-table',
        h('thead', h('tr', h('th', { scope: 'col' }, 'Weeks'), h('th', { scope: 'col' }, 'Did'), h('th', { scope: 'col' }, 'Avoided'), h('th', { scope: 'col' }, 'Check-ins'))),
        h('tbody', [4, 8, 12].map(n => { const c = weekCounts(io.history(), n); return h('tr', h('th', { scope: 'row' }, `Last ${n}`), h('td', String(c.did)), h('td', String(c.avoided)), h('td', String(c.checkins))); }))),
      h('p.rv-note', `Did: check-ins with something written under “${did.text}” Avoided: check-ins with something written under “${avoided.text}” Compass counts them and does not read what they say.`),
    ];
  }

  // ---------- 6. comparison ----------
  function comparison() {
    if (!calibrated(io.data().calibration)) return empty('Comparison Trace opens once you have finished Calibration.');
    const data = io.data().compare || {}, them = picked(data), mine = myScores(data), d = differences(mine, them.scores);
    const unsafe = p => !p.preset && (hasCrisis(p.name) || hasCrisis(p.about));
    const options = everyone(data).filter(p => !unsafe(p)).map(p => ({ value: p.id, label: p.name || 'No name yet' }));
    const name = unsafe(them) ? 'Them' : them.name || 'Them';
    const who = h('div.rv-pick', h('span', 'You and'), dropdown({ options, value: them.id, title: 'Who to compare with', onChange: v => { data.pick = v; data.at = Date.now(); io.save(); paint(); } }));
    const trace = word => h('button.tc-write.rv-open', { type: 'button', on: { click: () => io.open('compare') } }, h('span.tc-ic', { html: icon('right', 14) }), h('span', word));
    const row = r => h('p.rv-trait', h('span', r.name), h('b', `You ${r.you}, ${name} ${r.them}`));
    const block = (title, list) => h('section.rv-group', h('h4', title), list.length ? h('article.rv-card', list.map(row)) : h('p.rv-none', 'None'));
    // the two ways round are set out alike
    const halves = (s, more) => h('div.rv-two.rv-halves', block(`${name} rates higher${more}`, s.theyMore), block(`You rate higher${more}`, s.youMore));
    const moved = COMPARED.map(t => ({ t, points: series(io.history(), `self/${t.id}`) })).filter(x => x.points.length > 1);
    return [
      who,
      d.count ? [
        h('p.rv-note', `${d.count} traits rated on both sides. ${NEAR} point apart or less counts as about the same.`),
        halves(d, ''),
        block('About the same', d.same),
        d.hard.theyMore.length + d.hard.youMore.length + d.hard.same.length ? [
          h('p.rv-note', 'The harder ones, the shadow side and emotions under load. More of these is not something to reach for.'),
          halves(d.hard, ' on the harder ones'),
          block('About the same on the harder ones', d.hard.same),
        ] : null,
      ] : empty(`This lists where you and ${name} differ, trait by trait.`, 'It needs at least one trait rated on both sides, in Comparison Trace.'),
      h('div', trace(d.count ? 'Change the ratings' : 'Open Comparison Trace')),
      moved.length ? h('section.rv-group', h('h4', 'Your own ratings over time'), moved.map(({ t, points: p }) => h('article.rv-card', h('h5', t.name), points(p, 10, x => x.v.v)))) : null,
    ];
  }

  const DRAW = [then, fears, habits, sectors, weeks, comparison];
  function paint() {
    const from = io.history().from;
    next.replaceChildren(h('span', at === VIEWS.length - 1 ? 'Back to the first' : 'Next'), h('span', { html: icon('right', 16) }));
    main.replaceChildren(h('div.rv-view',
      tabs(),
      h('div.tc-head', h('h3', `${VIEWS[at]} //`), h('span', { 'aria-label': `View ${at + 1} of ${VIEWS.length}` }, `${at + 1} / ${VIEWS.length}`)),
      h('p.rv-since', from ? `History starts on ${day(from)}. Anything changed before then was written over, so it isn’t here.` : 'History starts with the first snapshot. Anything changed before then was written over.'),
      DRAW[at]()));
    painted = key();
  }
  // what the screen is made from: it is only redrawn when that changes, so it doesn't arrive twice
  const key = () => JSON.stringify([at, io.data(), io.history().items.length, io.history().from]);

  async function play() {
    for (const part of [back, title, foot]) { if (!alive()) return; show(part); await beat(); }
    g.showOff(el);
  }

  let started = false;
  const again = () => { if (alive() && key() !== painted) paint(); };
  return {
    el,
    update() {
      if (started) return again();
      started = true;
      paint(); play(); sound('open');
      io.ready().then(again, () => {}); // words still being saved arrive when they are read
    },
    async leave() {
      el.style.pointerEvents = 'none';
      await away([['wipe', [back, title]], ['wipe', [main.firstElementChild, foot]]]);
    },
    destroy() { g.destroy(); el.remove(); },
  };
}
