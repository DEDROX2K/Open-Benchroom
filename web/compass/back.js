// The way back, the same on every Blindspot screen (user, 2026-12-29: "she did not know where the home page is"):
// the arrow and the words for where it goes. A screen that steps back inside itself says so with sayBack().
import { h, icon } from '../ui.js';

export const HOME = 'Blindspot home';

export const backButton = (run, label = HOME) =>
  h('button.tc-home.said', { type: 'button', on: { click: run } }, h('span.tc-ic', { html: icon('chevron-left', 16) }), h('span', label));

export const sayBack = (button, label = HOME) => { button.lastChild.textContent = label; };
