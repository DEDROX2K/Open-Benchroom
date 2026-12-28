// The "Think" switch on a page: on, the model reasons before it answers (better, much slower); off, it answers at once.
// It covers everything you ask from the page: margin notes, "/" questions, the chat beside it and the rewrite commands.
import { h, icon } from './ui.js';

const KEY = 'benchroom.think';

export function createThink() {
  let on = localStorage.getItem(KEY) === '1';
  const button = h('button.btn.sm.sg-toggle', { type: 'button', 'aria-pressed': String(on), title: 'Think: before answering. Better answers, much slower.',
    on: { pointerdown: e => e.preventDefault(), click: () => { on = !on; localStorage.setItem(KEY, on ? '1' : '0'); button.setAttribute('aria-pressed', String(on)); } } },
    h('span', { html: icon('think', 14) }), h('span', 'Think'), h('i.sg-led'));
  return { button, on: () => on };
}
