// Says when text you read is selected (answers, chat replies, the Home briefing), so the board can offer "Reply to this".
// The highlight itself is the browser's own: nothing is drawn over it.
const SEL = '.nb, .cp-body, .brief-text, .dlg-msg';
const elementOf = n => (n?.nodeType === 1 ? n : n?.parentElement);
export const selectionEvents = new EventTarget();

export function installSelectionEvents() {
  const current = () => {
    const s = getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return null;
    const range = s.getRangeAt(0), el = elementOf(range.commonAncestorContainer), host = el?.closest(SEL);
    if (!host || el.closest('textarea, input, [contenteditable="true"], .editing') || !host.getClientRects().length) return null;
    const rect = [...range.getClientRects()].find(r => r.width > 0.5 && r.height > 0.5);
    return rect ? { text: s.toString().trim(), rect, host } : null;
  };
  document.addEventListener('selectionchange', () => { if (!current()) selectionEvents.dispatchEvent(new CustomEvent('textdeselect')); });
  const announce = () => setTimeout(() => { const c = current(); if (c) selectionEvents.dispatchEvent(new CustomEvent('textselect', { detail: c })); }, 0);
  addEventListener('pointerup', announce); addEventListener('keyup', e => { if (e.shiftKey || e.key === 'Shift') announce(); });
}
