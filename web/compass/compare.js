// Comparison Trace: you on the left, someone else on the right (a made-up character, or one you write yourself), and the
// same traits rated on both. The overview shows each group side by side; a group opens into its sliders. Where you
// differ is read back in Review. Traits and sums: compare-data.js. Nothing is sent to the AI.
import { h, icon, dropdown, toast } from '../ui.js';
import { backButton, sayBack } from './back.js';
import { game, late, show, away } from '../game.js';
import { play as sound } from '../sound.js';
import { hasCrisis } from './safety.js';
import { GROUPS, TRAITS, everyone, picked, newPerson, myScores, groupAverage } from './compare-data.js';

/** `io`: { data(), save(), watch(key, text), back(), differ() }. Returns { el, update(), leave(), destroy() }. */
export function createCompare(io) {
  const g = game(), { beat, alive } = g;
  let open = -1, adding = false, painted = '';
  const data = () => io.data();
  const touch = () => { data().at = Date.now(); io.save(); painted = key(); };
  const key = () => JSON.stringify(data());

  const back = late(backButton(() => (open < 0 ? io.back() : go(-1))));
  const title = late(h('h2.tc-title', 'Comparison Trace'));
  const pixels = h('div.tc-pixels', { 'aria-hidden': 'true' }, Array.from({ length: 24 }, (_, i) => h('i' + ('110011001100001100110011'[i] === '1' ? '' : '.no'), { style: `animation-delay:${(i * 7 % 11) * 320}ms` })));
  const main = h('div.tc-main');
  const el = h('div.tc.cx', h('header.tc-top', back, title, pixels), main);

  const go = n => { open = n; paint(); main.scrollTop = 0; el.closest('.cm-scroll')?.scrollTo(0, 0); sound('open'); };
  const word = (name, label, run, cls = '') => h(`button.tc-write${cls}`, { type: 'button', on: { click: run } }, h('span.tc-ic', { html: icon(name, 14) }), h('span', label));

  // ---------- the two of you ----------
  function choose(id) { data().pick = id; adding = false; touch(); paint(); }
  function add(name, about, scores) {
    const p = newPerson(name, about, scores);
    data().people.push(p); data().pick = p.id; adding = false; touch(); sound('add'); paint();
    return p;
  }
  function remove(p) {
    const was = { ...p };
    Object.assign(p, { gone: true, name: '', about: '', scores: {}, at: Date.now() });
    data().pick = ''; touch(); paint();
    toast('Persona removed', { label: 'Undo', run: () => { Object.assign(p, was, { at: Date.now() }); data().pick = p.id; touch(); if (alive()) paint(); } });
  }
  function field(p, prop, props) {
    const input = h('input.field', { type: 'text', autocomplete: 'off', ...props });
    input.value = p[prop];
    input.addEventListener('input', () => {
      p[prop] = input.value; p.at = Date.now(); touch(); io.watch(`persona/${p.id}/${prop}`, input.value);
      if (prop === 'name') main.querySelectorAll('[data-them]').forEach(n => { n.textContent = input.value || 'Them'; });
    });
    return input;
  }
  function newName() {
    const input = h('input.field', { type: 'text', autocomplete: 'off', maxlength: 60, placeholder: 'Their name', 'aria-label': 'Name of the new persona' });
    const close = () => { if (!adding) return; adding = false; if (alive()) paint(); };
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.isComposing && input.value.trim()) { add(input.value.trim()); io.watch('persona/new', input.value); }
      else if (e.key === 'Escape') { e.stopPropagation(); close(); }
    });
    // left empty, it goes; a name written and then left is kept
    input.addEventListener('blur', () => setTimeout(() => { if (!input.isConnected) return; const name = input.value.trim(); name ? add(name) : close(); }, 150));
    queueMicrotask(() => input.focus());
    return input;
  }
  const figure = side => h(`div.cx-figure.${side}`, { 'aria-hidden': 'true' });
  function pair(them) {
    const options = everyone(data()).map(p => ({ value: p.id, label: p.name || 'No name yet' }));
    return h('div.cx-pair',
      h('section.cx-who', figure('you'), h('h3', 'You')),
      h('section.cx-who',
        figure('them'),
        dropdown({ options, value: them.id, title: 'Who to compare with', onChange: choose }),
        adding ? newName() : word('plus', 'New persona', () => { adding = true; paint(); }),
        them.preset
          ? [h('p.cx-about', `${them.about} A made-up character.`), word('edit', 'Make my own copy of them', () => add(`${them.name} (mine)`, them.about, them.scores))]
          : [field(them, 'name', { 'aria-label': 'Their name', placeholder: 'Their name', maxlength: 60 }), field(them, 'about', { 'aria-label': 'Who they are to you', placeholder: 'Who they are to you', maxlength: 140 }), word('trash', 'Remove this persona', () => remove(them))]));
  }

  // ---------- the overview: each group, side by side ----------
  const bar = (who, v, cls) => h(`span.cx-bar.${cls}`, h('em', who), h('i', h('b', { style: `width:${v * 10}%` })), h('strong', v ? v.toFixed(1) : '–'));
  function overview(them) {
    const mine = myScores(data()), done = Object.keys(mine).length;
    return [
      h('p.cx-note', `You have rated ${done} of ${TRAITS.length} traits about yourself. Rate as few or as many as you like; a group compares only what is rated on both sides.`),
      h('div.cx-groups', GROUPS.map((group, i) => {
        const a = groupAverage(group, mine, them.scores);
        const theirs = group.traits.filter(t => them.scores[t.id]).length;
        return h('button.cx-group', { type: 'button', on: { click: () => go(i) } },
          h('b', group.name), h('small', a.count ? `${a.count} compared` : theirs ? `${theirs} to rate yourself on` : 'Nothing compared yet'),
          bar('You', a.you, 'you'), bar(them.name || 'Them', a.them, 'them'));
      })),
      h('div.cx-acts', word('right', 'See where you differ', () => io.differ(), '.cx-go')),
    ];
  }

  // ---------- one group: its sliders ----------
  function slider(who, value, set, label, off) {
    const out = h('strong', value ? String(value) : '–');
    const input = h('input', { type: 'range', min: 0, max: 10, step: 1, 'aria-label': label, disabled: off });
    input.value = value || 0;
    input.addEventListener('input', () => { out.textContent = Number(input.value) ? input.value : '–'; });
    // kept when let go, so a drag is one change and not ten
    input.addEventListener('change', () => set(Number(input.value)));
    return h(`label.cx-slide.${who === 'you' ? 'you' : 'them'}`, who === 'you' ? h('em', 'You') : h('em', { 'data-them': '' }, who), input, out);
  }
  function rows(group, them) {
    const name = them.name || 'Them';
    return [
      h('div.tc-head', h('h3', `${group.name} //`), h('span', { 'aria-label': `Group ${open + 1} of ${GROUPS.length}` }, `${open + 1} / ${GROUPS.length}`)),
      h('p.cx-note', `${group.source}. ${group.matters ? 'Rate how much each matters.' : 'Rate how much of each there is.'} All the way left is not rated.`),
      group.traits.map(t => h('article.cx-trait', h('h4', t.name), h('p', t.says),
        slider('you', data().mine[t.id]?.v || 0, v => { data().mine[t.id] = { v, at: Date.now() }; touch(); }, `${t.name}: you`),
        slider(name, them.scores[t.id] || 0, v => { if (v) them.scores[t.id] = v; else delete them.scores[t.id]; them.at = Date.now(); touch(); }, `${t.name}: ${name}`, them.preset))),
      h('div.cx-acts', word('grid', 'All groups', () => go(-1)), word('right', open === GROUPS.length - 1 ? 'See where you differ' : 'Next group', () => (open === GROUPS.length - 1 ? io.differ() : go(open + 1)), '.cx-go')),
    ];
  }

  function paint() {
    sayBack(back, open < 0 ? undefined : 'Back');
    const them = picked(data());
    const hidden = !them.preset && (hasCrisis(them.name) || hasCrisis(them.about));
    main.replaceChildren(h('div.cx-view', open < 0 ? [pair(them), hidden ? null : overview(them)] : rows(GROUPS[open], them)));
    painted = key();
  }

  async function play() {
    for (const part of [back, title]) { if (!alive()) return; show(part); await beat(); }
    g.showOff(el);
  }

  let started = false;
  return {
    el,
    /** Called once it is on the page, and again whenever the data may have changed elsewhere. */
    update() {
      if (!started) { started = true; paint(); play(); return; }
      if (key() !== painted && !main.contains(document.activeElement)) paint();
    },
    async leave() {
      el.style.pointerEvents = 'none';
      await away([['wipe', [back, title]], ['wipe', main.firstElementChild]]);
    },
    destroy() { g.destroy(); el.remove(); },
  };
}
