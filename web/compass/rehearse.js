// Rehearsal Room: practise a hard conversation. First you set the person up (tone, character, how hard they make it,
// and as much about them as you like, in the Pages writing box), then you talk and the model on this computer answers as
// them. The talk lives in memory only: nothing said is saved, logged or copied. Prompt and limits: rehearse-data.js.
import { h, icon, dropdown, toast } from '../ui.js';
import { game, late, show, away } from '../game.js';
import { play as sound } from '../sound.js';
import { mountWriter } from '../writer.js';
import { crisisLine, hasCrisis } from './safety.js';
import { SUGGESTED, isSuggested, TONES, CHARACTER, LEVELS, partners, newPartner, blank, messages, unsafe, reply } from './rehearse-data.js';

/**
 * `io`: { data(), save(), watch(key, text), back(), ready(), model(), context(), ask(person, said, signal), talks (a Map
 * of this sitting's talks), openModel() }. Returns { el, update(), leave(), destroy() }.
 */
export function createRehearsal(io) {
  const g = game(), { beat, alive } = g;
  let talking = false, writer = null, writing = 0, waiting = null, draft = '', failed = '';
  const data = () => io.data();
  const who = () => partners(data()).find(p => p.id === data().pick) || partners(data())[0] || null;
  const talk = p => { if (!io.talks.has(p.id)) io.talks.set(p.id, []); return io.talks.get(p.id); };
  const touch = p => { if (p) p.at = Date.now(); data().at = Date.now(); io.save(); };

  const line = crisisLine(Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.language);
  const back = late(h('button.tc-home', { type: 'button', 'aria-label': 'Back', html: icon('chevron-left', 16), on: { click: () => (talking ? stepOut() : io.back()) } }));
  const title = late(h('h2.tc-title', 'Rehearsal Room'));
  const main = h('div.rh-main');
  // the head alone wears the .tc styles: inside the body they would repaint the writing box's own buttons
  const el = h('div.rh', h('div.tc.rh-head', h('header.tc-top', back, title)), main);

  const button = (name, label, run, cls = '', props = {}) => h(`button.rh-btn${cls}`, { type: 'button', on: { click: run }, ...props }, h('span.rh-ic', { html: icon(name, 14) }), h('span', label));
  const safety = () => h('p.rh-safety', 'If you are thinking about hurting yourself or about not going on, please talk to a person now. ', h('b', `${line.name}: ${line.number}`));

  // ---------- which model ----------
  const ready = () => io.ready() && isSuggested(io.model());
  function modelLine() {
    if (ready()) return h('p.rh-model', `Answers come from ${io.model()}, on this computer. It is software, not the person, and it can say hurtful or wrong things.`);
    return h('div.rh-model.off',
      h('p', `This room needs ${SUGGESTED.name}, the model we suggest. ${io.ready() ? `Loaded now: ${io.model()}.` : 'No model is loaded on this computer.'}`),
      h('p', 'In LM Studio, search for ', h('b', SUGGESTED.search), ', download Q4_K_M, load it and start the server.'),
      h('div.rh-acts', button('sparkles', 'Model settings', () => io.openModel()), h('a.rh-btn', { href: SUGGESTED.url, target: '_blank', rel: 'noopener' }, 'Get the model')));
  }

  // ---------- setting them up ----------
  function dropWriter() { writing++; writer?.destroy(); writer = null; }
  /** Someone added and then left with nothing written is not kept. */
  function prune(keep) {
    const empty = partners(data()).filter(p => p !== keep && blank(p));
    for (const p of empty) Object.assign(p, { gone: true, at: Date.now() });
    if (empty.length) touch();
  }
  function add() {
    const p = newPartner();
    data().people.push(p); data().pick = p.id; prune(p); touch(); sound('add'); paint();
    main.querySelector('.rh-name')?.focus();
  }
  function remove(p) {
    const was = { ...p };
    Object.assign(p, { gone: true, name: '', relation: '', voice: '', tones: [], traits: [], scene: '', goal: '', notes: '', at: Date.now() });
    io.talks.delete(p.id); data().pick = ''; touch(); paint();
    toast('Person removed', { label: 'Undo', run: () => { Object.assign(p, was, { gone: false, at: Date.now() }); data().pick = p.id; touch(); if (alive()) paint(); } });
  }
  function input(p, prop, label, placeholder, max = 200, cls = '') {
    const box = h(`input.field.rh-in${cls}`, { type: 'text', 'aria-label': label, placeholder, maxlength: max, autocomplete: 'off' });
    box.value = p[prop] || '';
    box.addEventListener('input', () => { p[prop] = box.value; touch(p); io.watch(`rehearse/${p.id}/${prop}`, box.value); });
    return h('label.rh-field', h('span', label), box);
  }
  const chips = (p, prop, label, all) => h('div.rh-field', h('span', label), h('div.rh-chips', { role: 'group', 'aria-label': label }, all.map(name => h('button.rh-chip', {
    type: 'button', 'aria-pressed': String(!!p[prop]?.includes(name)), on: { click: e => {
      p[prop] = p[prop]?.includes(name) ? p[prop].filter(x => x !== name) : [...(p[prop] || []), name];
      e.currentTarget.setAttribute('aria-pressed', String(p[prop].includes(name))); touch(p);
    } },
  }, name))));

  function setup() {
    const p = who();
    if (!p) return [
      h('section.rh-card', h('p', 'Practise a conversation before you have it. Say who is on the other side, how they talk and what you know about them, then say your part.'),
        h('div.rh-acts', button('plus', 'New person', add, '.go'))),
      modelLine(), safety(),
    ];
    if (data().pick !== p.id) data().pick = p.id;
    const options = partners(data()).map(x => ({ value: x.id, label: x.name || 'No name yet' }));
    const about = h('span', `About ${p.name || 'them'}`);
    const nameField = input(p, 'name', 'Their name', 'What you call them', 60, '.rh-name');
    const level = h('input', { type: 'range', min: 1, max: 5, step: 1, 'aria-label': 'How hard they make it' });
    const said = h('strong', LEVELS[(p.level || 3) - 1]);
    level.value = p.level || 3;
    level.addEventListener('input', () => { said.textContent = LEVELS[level.value - 1]; });
    level.addEventListener('change', () => { p.level = Number(level.value); touch(p); });

    const notes = h('div.rh-notes');
    const fit = h('p.rh-quiet', { role: 'status' });
    const measure = () => {
      const m = messages(p, [], io.context());
      fit.textContent = m.cut ? 'This is more than the model can hold at once: the end is left out. Loading it with a longer context in LM Studio makes room.'
        : `About ${Math.min(100, Math.round((m.used / m.room) * 100))}% of what the model can hold is taken up by this person.`;
    };
    measure();
    dropWriter();
    const mine = writing;
    mountWriter(notes, { value: p.notes, placeholder: 'Everything you know about them: history, habits, things they say, what sets them off…', onChange: md => { p.notes = md; touch(p); io.watch(`rehearse/${p.id}/notes`, md); measure(); } })
      .then(w => { if (mine !== writing || !alive()) return w.destroy(); writer = w; }, () => { notes.textContent = 'The writing box could not be loaded.'; });

    const picker = dropdown({ options, value: p.id, title: 'Who to practise with', onChange: id => { data().pick = id; prune(who()); touch(); paint(); } });
    const has = talk(p).length;
    nameField.addEventListener('input', () => {
      about.textContent = `About ${p.name || 'them'}`;
      options.find(o => o.value === p.id).label = p.name || 'No name yet';
      picker.setOptions(options);
    });
    return [
      h('div.rh-pick', picker, button('plus', 'New person', add)),
      h('section.rh-card',
        h('div.rh-two', nameField, input(p, 'relation', 'Who they are to you', 'e.g. manager, father, flatmate', 60)),
        chips(p, 'tones', 'Tone', TONES),
        chips(p, 'traits', 'Character', CHARACTER),
        input(p, 'voice', 'How they talk', 'e.g. short answers, calls me “kiddo”, never says sorry'),
        h('label.rh-field', h('span', 'How hard they make it'), level, said)),
      h('section.rh-card',
        input(p, 'scene', 'The scene', 'e.g. Monday, their office, door closed', 300),
        input(p, 'goal', 'What you want to say or get', 'e.g. ask to stop working weekends', 300)),
      h('div.rh-field', about, notes, fit),
      modelLine(),
      h('div.rh-acts',
        button('right', has ? 'Carry on' : 'Start rehearsing', () => start(p), '.go', ready() ? {} : { disabled: true }),
        button('trash', 'Remove this person', () => remove(p))),
      safety(),
    ];
  }

  // ---------- the talk ----------
  function start(p) {
    if (!ready()) return;
    if (unsafe(p)) { io.watch(`rehearse/${p.id}/start`, [p.scene, p.goal, p.notes, p.voice].join('\n')); return toast('Something written about them is on the safety list, so it is not sent to the model.'); }
    talking = true; failed = ''; dropWriter(); paint(); sound('open');
  }
  function stepOut() { waiting?.abort(); talking = false; paint(); }

  async function answer(p) {
    const said = talk(p), mine = waiting = new AbortController();
    failed = ''; paintTalk();
    try {
      const raw = await io.ask(p, said, mine.signal);
      if (mine.signal.aborted) return;
      const text = reply(raw, p.name);
      if (hasCrisis(text)) failed = 'The reply was held back: it had words from the safety list.';
      else if (!text) failed = 'The model said nothing.';
      else { said.push({ who: 'them', text }); sound('receive'); }
    } catch (e) {
      if (!mine.signal.aborted) failed = `The model couldn’t answer: ${e.message}`;
    } finally {
      if (waiting === mine) waiting = null;
    }
    if (alive() && talking) paintTalk();
  }
  function send(p, box) {
    const text = box.value.trim();
    if (!text || waiting) return;
    // words on the safety list stop here, before the model
    if (hasCrisis(text)) return io.watch(`rehearse/${p.id}/said/${Date.now()}`, text);
    talk(p).push({ who: 'me', text });
    draft = box.value = ''; sound('send'); answer(p);
  }
  /** Your last line, and what came back, are unsaid; your words return to the box to try another way. */
  function takeBack(p) {
    waiting?.abort(); waiting = null;
    const said = talk(p), i = said.map(s => s.who).lastIndexOf('me');
    if (i < 0) return;
    draft = said[i].text; said.splice(i); failed = ''; paintTalk();
    const box = main.querySelector('.rh-say textarea');
    if (box) { box.value = draft; box.focus(); }
  }

  let log = null, under = null;
  function paintTalk() {
    const p = who();
    if (!p || !log) return;
    const said = talk(p), name = p.name || 'Them';
    log.replaceChildren(...[
      ...said.map(s => h(`div.rh-turn.${s.who}`, h('b', s.who === 'me' ? 'You' : name), h('p', s.text))),
      waiting ? h('div.rh-turn.them.wait', { role: 'status', 'aria-label': `${name} is answering` }, h('b', name), h('span.rh-dots', h('i'), h('i'), h('i'))) : null,
      failed ? h('div.rh-failed', h('p', failed), said.at(-1)?.who === 'me' && !waiting ? button('loop', 'Try again', () => answer(p)) : null) : null,
    ].filter(Boolean));
    if (!said.length && !waiting) log.append(h('p.rh-quiet', `${p.scene ? `${p.scene}. ` : ''}You speak first, or let ${name} begin.`));
    under.replaceChildren(...[
      !said.length && !waiting ? button('right', `Let ${name} begin`, () => answer(p)) : null,
      said.some(s => s.who === 'me') ? button('back', 'Take that back', () => takeBack(p)) : null,
      said.length ? button('trash', 'Start over', () => { waiting?.abort(); waiting = null; said.length = 0; failed = ''; paintTalk(); }) : null,
      button('x', 'Step out', stepOut),
    ].filter(Boolean));
    log.scrollTop = log.scrollHeight;
  }
  function room() {
    const p = who(), name = p.name || 'them';
    log = h('div.rh-log', { 'aria-live': 'polite' });
    under = h('div.rh-acts');
    const box = h('textarea.field', { rows: 2, 'aria-label': `What you say to ${name}`, placeholder: `Say it to ${name}…`, maxlength: 4000 });
    box.value = draft;
    box.addEventListener('input', () => { draft = box.value; });
    box.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(p, box); } });
    queueMicrotask(() => { paintTalk(); box.focus(); });
    return [
      h('p.rh-quiet', `Rehearsing with ${name}. The model is playing them. Nothing said here is saved: it is gone when you close Benchroom.`),
      log, under,
      h('div.rh-say', box, button('right', 'Say it', () => send(p, box), '.go')),
      safety(),
    ];
  }

  let shownReady = false;
  function paint() {
    shownReady = ready();
    el.classList.toggle('talking', talking);
    main.replaceChildren(h('div.rh-view', talking ? room() : setup()));
  }

  async function play() {
    for (const part of [back, title]) { if (!alive()) return; show(part); await beat(); }
    g.showOff(el);
  }

  let started = false;
  return {
    el,
    /** Called once it is on the page, and again whenever the data or the model may have changed. */
    update() {
      if (!started) { started = true; paint(); play(); return; }
      // only the model changing redraws it: never under your hands
      if (!talking && ready() !== shownReady && !main.contains(document.activeElement)) paint();
    },
    async leave() {
      el.style.pointerEvents = 'none';
      await away([['wipe', [back, title]], ['wipe', main.firstElementChild]]);
    },
    destroy() { waiting?.abort(); dropWriter(); prune(); g.destroy(); el.remove(); },
  };
}
