// The app as one half of a split screen (split.js): no bars of its own, one file, and it tells the window around it
// what that window needs to know: which half has the hand, the file's name, and the shortcuts that act on tabs.
const hash = location.hash;
const m = hash.match(/^#\/(page|workbench|canvas|plan)\/([^/?#]+)/);
const file = m ? { k: m[1], id: decodeURIComponent(m[2]) } : null;
const outer = () => window.parent.benchroomSplit;

export function installPane(host) {
  document.documentElement.classList.add('in-pane');
  window.benchroomPaneClose = () => (file ? host.dropView(file.k, file.id) : null);
  addEventListener('pointerdown', () => file && outer()?.focus(file), true);
  const name = () => { const t = document.title.replace(/\s*—\s*Benchroom$/, '').trim(); if (file && t && t !== 'Benchroom') outer()?.title(file, t); };
  new MutationObserver(name).observe(document.querySelector('title'), { childList: true, characterData: true, subtree: true });
  addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey, k = e.key;
    const tabKey = (mod && (k === 'Tab' || k === 'PageUp' || k === 'PageDown' || k === '\\' || e.code === 'Backslash'))
      || (mod && e.altKey && (k === 'ArrowLeft' || k === 'ArrowRight'))
      || (/^[1-9]$/.test(k) && (mod !== e.altKey) && !e.shiftKey)
      || (mod && !e.altKey && ['w', 't'].includes(k.toLowerCase()));
    if (!tabKey) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (file) outer()?.focus(file);
    window.parent.dispatchEvent(new window.parent.KeyboardEvent('keydown', { key: k, code: e.code, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, shiftKey: e.shiftKey, bubbles: true }));
  }, true);
}

/** A link to anywhere else opens in the whole window, not in this half. True when it was sent there. */
export function leavesPane() {
  if (!file) return false;
  const now = location.hash.match(/^#\/(page|workbench|canvas|plan)\/([^/?#]+)/);
  if (now && now[1] === file.k && decodeURIComponent(now[2]) === file.id) return false;
  window.parent.location.hash = location.hash;
  history.replaceState(null, '', hash);
  return true;
}
