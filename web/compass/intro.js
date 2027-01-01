// The way into Blindspot (user's pictures, 2026-12-24), played with the game-feel kit (../game.js, docs/GAME-FEEL.md).
// No timer: the 30 minutes are only asked about, so the person notices them.
import { h } from '../ui.js';
import { game, late, show } from '../game.js';

const QUESTION = 'Do you have strict 30mins to sit and write about correcting your life?';

/** `onNo()` leaves Blindspot; `onName(name)` is called once the name is sent. Returns { el, destroy }. */
export function startIntro({ name = '', onNo, onName }) {
  const g = game(), { beat, alive } = g;

  const sliver = late(h('div.gm-sliver', { 'aria-hidden': 'true' }));
  const question = g.say('h2', QUESTION);
  const card = late(h('div.gm-card', question));
  const squares = g.squares();

  const yes = g.button('button.gm-yes', 'check', 'Yes', { on: { click: () => askName() } });
  const no = g.button('button.gm-no', 'x', 'No', { on: { click: () => onNo() } });
  const choices = h('div.gm-choices', yes, no);

  const input = late(h('input.gm-input', { type: 'text', value: name, maxlength: 40, placeholder: '', 'aria-label': 'Your name', autocomplete: 'off', spellcheck: false }));
  const send = g.button('button.gm-send', 'send', 'Send', { type: 'submit' });
  const form = h('form.gm-form', { hidden: true, on: { submit: e => {
    e.preventDefault();
    const value = input.value.trim();
    if (!value) return input.focus();
    leave(value);
  } } }, input, send);

  const el = h('div.gm-stage', h('div.gm-strip', sliver, card, squares.el), h('div.gm-answers', choices, form));

  // With the phone's keyboard up, only what is above it counts: the squares give up the room.
  if (matchMedia('(max-width: 640px)').matches && window.visualViewport) {
    const fit = () => { el.style.height = `${visualViewport.height - el.getBoundingClientRect().top}px`; };
    visualViewport.addEventListener('resize', fit);
    g.onEnd(() => visualViewport.removeEventListener('resize', fit));
  }

  async function open() {
    await beat(3); if (!alive()) return; // the side is still sliding in
    show(sliver); await beat(); show(card); await beat(2);
    await question.enter(); await squares.pattern(); if (!alive()) return;
    await yes.enter(); if (!alive()) return; await no.enter();
    if (alive()) g.showOff(el);
  }

  async function askName() {
    yes.disabled = no.disabled = true; card.classList.add('answered');
    choices.classList.add('gm-shrink'); await beat(3); if (!alive()) return;
    choices.hidden = true;
    await squares.fill(); if (!alive()) return;
    form.hidden = false; show(input); input.focus(); await beat(3);
    for (const word of ['Enter', 'your', 'name']) { if (!alive()) return; input.placeholder = `${input.placeholder} ${word}`.trim(); await beat(); }
    if (alive()) await send.enter();
  }

  async function leave(value) {
    input.disabled = send.disabled = true;
    el.classList.add('gm-leaving'); await beat(3);
    if (alive()) onName(value);
  }

  open();
  return { el, destroy() { g.destroy(); el.remove(); } };
}
