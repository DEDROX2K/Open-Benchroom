// The writing view on a phone (user, 2026-12-31, after Obsidian): while you write there is only the writing and one row
// of tools above the keyboard. The app's bar, the page's bar and whatever floats go until the keyboard does. The tools are
// the editor's own row, moved down (phone.css), with a button to put the keyboard away.
import { h, icon } from './ui.js';
import { isPhone } from './device.js';

const EDITOR = '.screen.doc .ProseMirror, .writer .ProseMirror';
const PART_OF_IT = '.kb-tools, .clr, .tblg, .bn-container, .bk-menu, .menu, .mantine-Menu-dropdown, .dlg-scrim';
let tools = null, tallest = 0, up = false, wait = 0;

const vv = () => window.visualViewport;
const seen = () => vv()?.height || innerHeight;

function start(editor) {
  const box = editor.closest('.screen.doc, .writer');
  const next = box?.querySelector('.pg-tools');
  if (!next) return;
  if (tools && tools !== next) stop();
  tools = next;
  if (!tools.querySelector(':scope > .kb-close')) {
    tools.append(h('button.kb-close', { type: 'button', 'aria-label': 'Put the keyboard away', title: 'Put the keyboard away', html: icon('chevron-down', 18),
      on: { click: () => { document.activeElement?.blur(); stop(); } } }));
  }
  tools.classList.add('kb-tools');
  document.body.classList.add('typing');
  place();
}

function stop() {
  clearTimeout(wait);
  tools?.classList.remove('kb-tools');
  tools = null; up = false;
  document.body.classList.remove('typing');
}

/** Sit on the keyboard, and keep the line being written above the tools. */
function place() {
  const v = vv();
  // where the keyboard lies over the page (iPhone) the row is lifted by its height; where the page shrinks it is 0
  document.documentElement.style.setProperty('--kb', `${v ? Math.max(0, Math.round(innerHeight - v.height - v.offsetTop)) : 0}px`);
  if (!tools) { tallest = Math.max(tallest, seen()); return; }
  const shut = tallest - seen() < 100;
  // the keyboard was put away by the phone (Android's back): the writing view goes with it
  if (up && shut) { document.activeElement?.blur(); return stop(); }
  up ||= !shut;
  const sel = getSelection();
  if (!sel?.rangeCount) return;
  const line = sel.getRangeAt(0).getBoundingClientRect(), floor = tools.getBoundingClientRect().top - 16;
  if (line.height && line.bottom > floor) sel.anchorNode.parentElement?.closest('.screen, .writer')?.scrollBy(0, line.bottom - floor);
}

export function installTyping() {
  tallest = seen();
  document.addEventListener('focusin', e => {
    if (!isPhone() || !e.target.closest?.(EDITOR) || document.body.classList.contains('doc-read')) return;
    clearTimeout(wait);
    wait = setTimeout(() => start(e.target), 80); // after the tap has put the cursor down, so nothing moves under the finger
  });
  document.addEventListener('focusout', () => {
    if (!tools && !wait) return;
    clearTimeout(wait);
    wait = setTimeout(() => {
      const at = document.activeElement;
      if (!at?.closest?.(EDITOR) && !at?.closest?.(PART_OF_IT)) stop();
    }, 240);
  });
  vv()?.addEventListener('resize', place);
  vv()?.addEventListener('scroll', place);
  addEventListener('orientationchange', () => { tallest = 0; });
  addEventListener('hashchange', stop);
}
