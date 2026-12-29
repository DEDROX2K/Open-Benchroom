// Right-click on writing in the desktop app: the spelling fixes, and cut, copy and paste, in our own menu.
// Electron finds the misspelled word and says so (electron/desktop.js); browsers show their own menu, so this does nothing there.
import { menu } from './ui.js';

export function spellMenu(info, at, send) {
  const items = [];
  if (info.word) {
    items.push({ head: info.words.length ? 'Did you mean' : 'No suggestions' });
    for (const w of info.words) items.push({ label: w, run: () => send('replace', w) });
    items.push({ label: 'Add to dictionary', icon: 'plus', run: () => send('learn', info.word) }, '-');
  }
  items.push({ label: 'Cut', disabled: !info.canCut, run: () => send('cut') }, { label: 'Copy', icon: 'copy', disabled: !info.canCopy, run: () => send('copy') },
    { label: 'Paste', disabled: !info.canPaste, run: () => send('paste') }, { label: 'Select all', run: () => send('selectAll') });
  const m = menu({ ...at }, items);
  m?.addEventListener('mousedown', e => e.preventDefault()); // pressing a choice keeps the cursor where the word is
  return m;
}

const win = globalThis.window?.benchroomWindow;
if (win?.onSpell) {
  let at = { x: 0, y: 0 };
  addEventListener('contextmenu', e => { at = { x: e.clientX, y: e.clientY }; }, true);
  win.onSpell(info => spellMenu(info, at, win.spell));
}
