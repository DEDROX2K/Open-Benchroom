// Every heading and button wears a picture (user, 2026-12-27). Rather than each screen remembering, one place reads the
// words and puts the matching icon in front, so a new screen's "Save" or "Calendar" has it from the first day. Anything
// that already has a picture is left alone, and so is what the user wrote (file names, cards, the page).
// To name a new thing, add its words below. A heading's picture moves once as it arrives, then under the pointer.
import { icon } from './ui.js';
import { moveIcon } from './icon-life.js';

export const HEADINGS = [
  [/^Benchroom$/, 'benchroom-face', 28], [/^Quotes$/, 'quote'], [/^Calendar$/, 'calendar'],
  [/^Account$/, 'user'], [/^Model$/, 'model'], [/^Connection$/, 'link'], [/^Replies$/, 'reply'], [/^Quick chat$/, 'chat'],
  [/^To schedule$/, 'clock'], [/^Week of /, 'calendar'], [/^How many days/, 'calendar'], [/^Open Your Brain$/, 'think'],
  [/^Appearance|^Look/, 'palette'], [/^Sound/, 'sound'], [/^Notifications/, 'bell'], [/^Files|^Data/, 'folder'],
  [/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d/, 'calendar'],
];
export const BUTTONS = [
  [/^Sign out$/, 'sign-out'], [/^Summari[sz]e/, 'sparkles'], [/^Today$/, 'today'],
  [/^Day$/, 'day'], [/^Week$/, 'week'], [/^3 days$/, 'three-days'], [/^Month$/, 'month'], [/^List$/, 'list'], [/^New block$|^Add\b|^New\b/, 'plus'],
  [/model$/i, 'model'], [/^Cancel$|^Close$|^Not now$/, 'x'], [/^Save|^Done$|^OK$|^Confirm$/, 'check'], [/^Delete|^Remove/, 'trash'],
  [/^Undo$/, 'undo'], [/^Rename$|^Edit$/, 'edit'], [/^Open\b|^Go\b|^Start\b|^Next$|^Continue$/, 'right'], [/^Back$/, 'back'],
  [/^Skip/, 'step'], [/^Files$/, 'file'], [/^Folders$/, 'folder'], [/^Pause Blindspot$/, 'pause'], [/^Resume Blindspot$/, 'right'], [/^No$/, 'x'], [/^Show me$/, 'check'], [/^Copy/, 'copy'], [/^Import/, 'folder-open'], [/^Retry|^Try again|^Reload/, 'retry'], [/^Send$/, 'send'],
  [/^Download/, 'download'], [/^Sign in/, 'user'], [/^Ask\b/, 'ask'], [/^Pin\b/, 'pin'], [/^Star\b/, 'star'],
];

const HEADS = 'h1, h2';
const CONTROLS = 'button, a.btn, [role="menuitem"]';
// the user's own words, and places drawn by their own code (the question panel's two answers are words alone, as drawn)
const THEIRS = '.home-title, .cal-label, [contenteditable], .bn-editor, .home-name, .tab, .kal-ev, .qu-card, .tk-row, .pg-title, .nt-face, .fl-chip, .wl-fear, .wl-item, .ask-foot';
const PICTURE = 'svg, img, canvas, px-clip, .hm-glyph';

function dress(el, table, heading) {
  if (el.querySelector(PICTURE) || el.closest(THEIRS)) return;
  const words = el.textContent.trim();
  if (!words || words.length > 40) return;
  const found = table.find(([re]) => re.test(words));
  if (!found) return;
  el.insertAdjacentHTML('afterbegin', icon(found[1], found[2] || (el.tagName === 'H1' ? 21 : 14)));
  const svg = el.firstElementChild;
  svg.classList.add('ic-lead');
  if (heading) { el.classList.add('ic-title'); setTimeout(() => moveIcon(svg), 400); }
}
function sweep() {
  for (const el of document.querySelectorAll(HEADS)) dress(el, HEADINGS, true);
  for (const el of document.querySelectorAll(CONTROLS)) dress(el, BUTTONS, false);
}

let installed = false;
export function installLabelIcons() {
  if (installed) return;
  installed = true;
  let due = false;
  const later = () => { if (due) return; due = true; requestAnimationFrame(() => { due = false; sweep(); }); };
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true, characterData: true });
  later();
}
