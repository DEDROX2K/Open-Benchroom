// Asking from inside the writing: start a line with "/", type the question and press Enter. The line leaves the page and
// the conversation carries on in the panel on the right, so you can keep writing. Esc keeps the line as ordinary text.
import { h } from './ui.js';
import { askedLine } from './ask-line-model.js';

/** opts: { stage, view(), onAsk({ question, near }) } - onAsk returns false to leave the line where it is. */
export function createAskLine({ stage, view, onAsk }) {
  let kept = ''; // a line the writer pressed Esc on
  const hint = h('div.al-hint', { hidden: true, role: 'status' }, 'Enter asks the model · Esc keeps it as text');
  stage.append(hint);

  const spot = () => {
    let v; try { v = view(); } catch { return null; }
    if (!v.hasFocus() || v.composing) return null;
    const { empty, $from } = v.state.selection;
    if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code) return null;
    const line = $from.parent.textContent, question = askedLine(line);
    return question && line !== kept ? { v, $from, line, question } : null;
  };

  function paint() {
    const s = spot();
    hint.hidden = !s;
    if (!s) return;
    const at = s.v.coordsAtPos(s.$from.start()), end = s.v.coordsAtPos(s.$from.end(), -1), base = stage.getBoundingClientRect();
    hint.style.left = `${at.left - base.left}px`; hint.style.top = `${end.bottom - base.top + 4}px`;
  }

  const onKey = e => {
    const s = spot();
    if (!s) return;
    if (e.key === 'Escape') { kept = s.line; hint.hidden = true; e.preventDefault(); e.stopPropagation(); return; }
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    e.preventDefault(); e.stopPropagation();
    const { v, $from, question } = s, before = $from.before(), prev = v.state.doc.resolve(before).nodeBefore;
    if (onAsk({ question, near: prev?.textContent.trim().slice(-1200) || '' }) === false) return;
    // the line empties and the cursor stays on it, ready for the next sentence
    v.dispatch(v.state.tr.delete($from.start(), $from.end()));
    hint.hidden = true;
  };
  const later = () => queueMicrotask(paint);
  const away = () => { hint.hidden = true; };
  stage.addEventListener('keydown', onKey, true);
  stage.addEventListener('input', later);
  stage.addEventListener('focusout', away);
  document.addEventListener('selectionchange', later);

  return {
    destroy() {
      stage.removeEventListener('keydown', onKey, true); stage.removeEventListener('input', later); stage.removeEventListener('focusout', away);
      document.removeEventListener('selectionchange', later);
      hint.remove();
    },
  };
}
