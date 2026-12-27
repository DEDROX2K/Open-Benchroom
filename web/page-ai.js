// The model working on your words in Pages: "Improve" on a selection, and the choices offered after a paste.
// A rewrite never touches the page while it is written: the old words go grey under a sheet where the new ones arrive,
// and they only replace the old when accepted.
import { h, toast, icon, menu, markdown } from './ui.js';
import { oneShot } from './aichat.js';
import { mark } from './typer.js';

const KEEP = ' Keep the language, the meaning and the Markdown structure (lists, headings, tables, links).';
const TASKS = {
  improve: 'Improve the writing below: clearer and tighter, same voice.' + KEEP,
  format: 'Improve the formatting of the text below with Markdown: headings, lists, bold and tables only where they help. Do not change the wording.',
  spelling: 'Fix the spelling and grammar of the text below. Change nothing else.' + KEEP,
  shorter: 'Make the text below about half as long. Keep every important point.' + KEEP,
  longer: 'Make the text below longer, with more detail and examples that fit it. Do not invent facts.' + KEEP,
};
const STYLES = ['Professional', 'Casual', 'Friendly', 'Confident', 'Plain and simple'];
const LANGUAGES = ['English', 'Spanish', 'French', 'German', 'Hindi', 'Tamil', 'Japanese', 'Chinese'];
const MAX = 8000;
const TEXT_BLOCKS = new Set(['paragraph', 'heading', 'bulletListItem', 'numberedListItem', 'checkListItem', 'toggleListItem', 'quote', 'table', 'panel']);

/** The "Improve" menu under the arrow. `run(task)` gets an instruction for the model. */
export function improveMenu(anchor, run) {
  const sub = (title, list, task) => () => menu(anchor, [{ head: title }, ...list.map(x => ({ label: x, run: () => run(task(x)) }))]);
  menu(anchor, [
    { label: 'Improve formatting', icon: 'format', run: () => run(TASKS.format) },
    { label: 'Fix spelling and grammar', icon: 'check', run: () => run(TASKS.spelling) },
    { label: 'Change writing style ›', icon: 'edit', run: sub('Writing style', STYLES, s => `Rewrite the text below in a ${s.toLowerCase()} style.` + KEEP) },
    { label: 'Make shorter', icon: 'minus', run: () => run(TASKS.shorter) },
    { label: 'Make longer', icon: 'plus', run: () => run(TASKS.longer) },
    { label: 'Translate ›', icon: 'chat', run: sub('Translate into', LANGUAGES, l => `Translate the text below into ${l}. Keep the Markdown structure. Do not add notes.`) },
  ]);
}
export const IMPROVE = TASKS.improve;

export function createPageAi({ host, stage, column, mount, editor, view, parseMd, toMd, replaceRange, thinking, busy }) {
  // ---------- rewriting ----------
  let job = null;

  /** What a range of the page is: a few words inside one block, or whole blocks. */
  function target(from, to) {
    const { doc } = view().state, $f = doc.resolve(from), $t = doc.resolve(to);
    const whole = $f.parentOffset === 0 && $t.parentOffset === $t.parent.content.size;
    if ($f.parent === $t.parent && $f.parent.isTextblock && !whole) {
      const read = () => view().state.doc.textBetween(from, to, '\n');
      const text = read();
      return { text, same: () => read() === text, put: out => replaceRange(out, from, to), top: from, bottom: to };
    }
    editor._tiptapEditor.commands.setTextSelection({ from, to });
    const blocks = editor.getSelection()?.blocks || [editor.getTextCursorPosition().block];
    if (blocks.some(b => !TEXT_BLOCKS.has(b.type))) return { error: 'Select text only: pictures, code and tabs are left out of rewrites.' };
    const ids = blocks.map(b => b.id), read = () => toMd(ids.map(id => editor.getBlock(id)).filter(Boolean));
    const text = read();
    return { text, ids, same: () => read() === text, put: out => editor.replaceBlocks(ids, parseMd(out)) };
  }

  function close() {
    if (!job) return;
    job.ctl.abort(); job.sheet.remove(); job = null;
    busy(false);
  }

  async function rewrite(task, range) {
    if (job?.running) return toast('The model is still working on the last one.');
    close(); hidePaste();
    const t = target(range.from, range.to);
    if (t.error) return toast(t.error);
    if (!t.text.trim()) return toast('Select some words first.');
    if (t.text.length > MAX) return toast('That’s a lot at once. Select a smaller part.');
    view().dispatch(view().state.tr.setSelection(view().state.selection.constructor.create(view().state.doc, range.to)));
    document.getSelection().removeAllRanges(); view().dom.blur();

    const fresh = h('div.pa-new'), old = h('div.pa-old'), tag = h('span.pa-tag', 'AI'), acts = h('div.pa-acts');
    const sheet = h('div.pa-sheet', { role: 'dialog', 'aria-label': 'Rewrite' }, fresh, old, acts);
    const ctl = new AbortController(), mine = job = { ctl, sheet, running: true };
    const button = (label, run, primary) => h('button.btn.sm' + (primary ? '.primary' : ''), { type: 'button', on: { click: run } }, label);
    const lines = t.text.split('\n').filter(l => l.trim());
    const number = Number((t.ids && mount.querySelector(`[data-id="${CSS.escape(t.ids[0])}"] [data-index]`))?.dataset.index) || 1;
    const paint = out => {
      fresh.innerHTML = out ? markdown(out) : '';
      if (out && mine.running) mark(fresh);
      (fresh.lastElementChild?.querySelector('li:last-child') || fresh.lastElementChild || fresh).append(tag);
      const done = out ? out.split('\n').filter(l => l.trim()).length : 0;
      old.innerHTML = markdown(lines.slice(done).join('\n'));
      const first = fresh.querySelector(':scope > ol'), rest = old.querySelector(':scope > ol'); // numbering carries on from the page's list
      if (first) first.start = number;
      if (rest) rest.start = number + done;
    };
    stage.append(sheet);
    place(sheet, t, range);
    paint('');
    acts.replaceChildren(button('Stop', close));
    busy(true);
    try {
      const out = await oneShot(host, task, t.text, { thinking: thinking?.(), signal: ctl.signal, onUpdate: s => { if (job === mine) paint(s); } });
      if (job !== mine) return;
      if (!out) throw new Error('The model sent back nothing.');
      mine.running = false; paint(out); tag.remove(); old.remove(); busy(false);
      acts.replaceChildren(
        button('Accept', () => { if (!t.same()) return toast('The text changed, so nothing was replaced.'); close(); t.put(out); }, true),
        button('Try again', () => { close(); rewrite(task, range); }),
        button('Discard', close),
        button('Copy', () => navigator.clipboard.writeText(out).then(() => toast('Copied'))));
    } catch (e) {
      if (job !== mine) return;
      close(); toast(`The model couldn’t do that: ${e.message}`);
    }
  }

  /** Lay the sheet over the blocks being rewritten, as wide as the writing. */
  function place(sheet, t, range) {
    const base = stage.getBoundingClientRect(), col = column.getBoundingClientRect();
    const boxes = (t.ids || []).map(id => mount.querySelector(`[data-id="${CSS.escape(id)}"]`)).filter(Boolean).map(el => el.getBoundingClientRect());
    const top = boxes.length ? boxes[0].top : view().coordsAtPos(range.from).top;
    const bottom = boxes.length ? boxes.at(-1).bottom : view().coordsAtPos(range.to).bottom;
    Object.assign(sheet.style, { left: `${col.left - base.left}px`, width: `${col.width}px`, top: `${top - base.top}px`, minHeight: `${bottom - top}px` });
  }

  // ---------- after a paste ----------
  let paste = null, card = null;
  function hidePaste() { card?.remove(); card = null; paste = null; }

  function onPaste(e) {
    const text = e.clipboardData?.getData('text/plain') || '', html = e.clipboardData?.getData('text/html') || '';
    hidePaste();
    const { state } = view();
    if (text.trim().length < 12 || state.selection.$from.parent.type.spec.code) return;
    const before = { doc: state.doc, from: state.selection.from, to: state.selection.to };
    setTimeout(() => {
      const after = view().state;
      if (after.doc.eq(before.doc)) return;
      paste = { text, html, before, doc: after.doc, from: before.from, to: after.selection.to, as: 'rich' };
      showPaste();
    }, 60);
  }

  /** Take the paste back and put it in again the other way. */
  function pasteAs(kind) {
    const p = paste;
    if (!p || !view().state.doc.eq(p.doc)) return hidePaste();
    const tr = view().state.tr.replaceWith(0, view().state.doc.content.size, p.before.doc.content);
    view().dispatch(tr.setSelection(view().state.selection.constructor.create(tr.doc, p.before.from, p.before.to)));
    if (kind === 'markdown') editor.pasteMarkdown(p.text);
    else if (kind === 'plain') editor.pasteText(p.text);
    else if (p.html) editor.pasteHTML(p.html);
    else editor.pasteText(p.text);
    Object.assign(p, { doc: view().state.doc, to: view().state.selection.to, as: kind });
    showPaste();
  }

  function showPaste() {
    card?.remove();
    const p = paste, row = (label, ic, run, extra = {}) => h('button.pa-row', { type: 'button', role: 'menuitem', on: { click: run }, ...extra },
      h('span.pa-ic', { html: ic ? icon(ic, 14) : '' }), h('span.grow', label));
    const ask = task => () => rewrite(task, { from: p.from, to: p.to });
    const kinds = h('div.pa-sub', { hidden: true, role: 'menu' }, [['rich', 'Rich text'], ['markdown', 'Markdown'], ['plain', 'Plain text']].map(([k, label]) =>
      row(label, p.as === k ? 'check' : null, () => pasteAs(k))));
    const as = row('Paste as', 'copy', () => { kinds.hidden = !kinds.hidden; }, { 'aria-haspopup': 'menu' });
    as.append(h('span.pa-ic', '›'));
    card = h('div.pa-paste', { role: 'menu', 'aria-label': 'Paste actions', on: { pointerdown: e => e.preventDefault() } },
      h('div.pa-head', h('b', 'Paste actions'), h('button.pa-x', { type: 'button', title: 'Close', 'aria-label': 'Close', html: icon('x', 14), on: { click: hidePaste } })),
      row('Improve formatting', 'format', ask(TASKS.format)),
      row('Improve writing', 'sparkles', ask(TASKS.improve)),
      row('Fix spelling and grammar', 'check', ask(TASKS.spelling)),
      h('div.pa-sep'), as, kinds);
    stage.append(card);
    const base = stage.getBoundingClientRect(), col = column.getBoundingClientRect(), end = view().coordsAtPos(p.to);
    const wide = base.right - col.right >= 260; // beside the writing when there's room, else just under the pasted words
    card.style.left = `${wide ? col.right - base.left + 16 : Math.max(8, col.right - base.left - 248)}px`;
    card.style.top = `${(wide ? view().coordsAtPos(p.from).top : end.bottom + 8) - base.top}px`;
  }

  const onKey = e => {
    if (e.key === 'Escape' && (card || job)) { e.stopPropagation(); card ? hidePaste() : close(); }
    else if (card && !['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) hidePaste(); // you carried on writing
  };
  const onDown = e => { if (card && !card.contains(e.target)) hidePaste(); };
  mount.addEventListener('paste', onPaste, true);
  addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', onDown, true);
  return {
    rewrite,
    close() { close(); hidePaste(); },
    get busy() { return !!job?.running; },
    destroy() { close(); hidePaste(); mount.removeEventListener('paste', onPaste, true); removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onDown, true); },
  };
}
