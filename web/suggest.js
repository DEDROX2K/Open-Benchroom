// Next words, while you write. With "Suggest" on, three short continuations fan out from the cursor each time you
// pause at the end of a line. Tab takes the middle one, Alt+1 to 3 (or a click) any of them, Esc hides them, and
// typing on simply replaces them. The words come from the model on this computer (/api/suggest).
import { h, icon, api, toast } from './ui.js';
import { pencil } from './pencil.js';

const KEY = 'benchroom.suggest';
const PAUSE = 450;
const ROW = 36, REACH = 56; // how far apart the three sit, and how far from the cursor
let told = false; // a problem is said once, not once per page or per pause

/** What to tell the writer when asking failed. */
export const whySuggestFailed = e => e?.status === 404 ? 'Suggestions need a newer Open Benchroom. Quit it and start it again.'
  : 'No suggestions: check that Open Benchroom is running and a model is loaded.';

export function createSuggest({ host, stage, view, title }) {
  let on = localStorage.getItem(KEY) === '1', timer = 0, asked = '', shown = [], ctl = null, gone = false;
  const button = h('button.btn.sm.sg-toggle', { type: 'button', 'aria-pressed': String(on), title: 'Suggest the next few words while you write. Tab takes the middle one.', on: { pointerdown: e => e.preventDefault(), click: () => toggle() } },
    h('span', { html: icon('sparkles', 14) }), h('span', 'Suggest'), h('i.sg-led'));
  const layer = h('div.sg-layer', { role: 'listbox', 'aria-label': 'Suggested next words', hidden: true });
  stage.append(layer);

  const hide = () => { shown = []; layer.hidden = true; layer.replaceChildren(); };
  const stop = () => { clearTimeout(timer); ctl?.abort(); ctl = null; asked = ''; hide(); };

  /** Where we are, when this is a place worth suggesting: the cursor at the end of a line of writing. */
  function spot() {
    let v; try { v = view(); } catch { return null; }
    if (!stage.getClientRects().length || !v.hasFocus() || v.composing) return null;
    const { empty, $from } = v.state.selection;
    if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code || $from.parentOffset !== $from.parent.content.size || $from.parent.textContent.startsWith('/')) return null; // a "/" line is a question
    const before = v.state.doc.textBetween(Math.max(0, $from.pos - 1500), $from.pos, '\n');
    if (before.trim().length < 8 || /(^|\s)\/\S*$/.test(before)) return null; // too little to go on, or the "/" menu is open
    return { pos: $from.pos, before, key: `${$from.pos}|${before.slice(-200)}` };
  }

  function look() {
    if (gone || !on) return;
    const s = spot();
    if (!s) return stop();
    if (s.key === asked) return; // already asked, or already showing
    stop(); asked = s.key;
    timer = setTimeout(() => ask(s), PAUSE);
  }

  async function ask(s) {
    const mine = ctl = new AbortController();
    try {
      if (host.state.serverless && !(await host.connectRelay())) throw new Error('not reachable');
      const r = await api('/api/suggest', { method: 'POST', body: { before: s.before, title: title() }, signal: mine.signal });
      if (mine !== ctl || spot()?.key !== s.key) return;
      told = false;
      show(s, r.suggestions || []);
    } catch (e) {
      if (mine !== ctl || gone) return;
      asked = ''; // try again at the next pause
      if (!told) { told = true; toast(whySuggestFailed(e)); }
    }
  }

  function show(s, list) {
    hide();
    if (!list.length) return;
    const v = view(), at = v.coordsAtPos(s.pos, -1), base = stage.getBoundingClientRect();
    const x = at.left - base.left, y = (at.top + at.bottom) / 2 - base.top;
    // the middle one sits level with the line; the others above and below it
    shown = list.length === 1 ? [{ text: list[0], row: 0 }] : [{ text: list[1], row: -1 }, { text: list[0], row: 0 }, ...(list[2] ? [{ text: list[2], row: 1 }] : [])];
    const lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    lines.setAttribute('class', 'sg-lines');
    const chips = shown.map((c, i) => h('button.sg-chip', { type: 'button', role: 'option', 'aria-selected': String(c.row === 0), title: c.row === 0 ? 'Tab or Alt+' + (i + 1) : 'Alt+' + (i + 1),
      on: { pointerdown: e => e.preventDefault(), click: () => take(c) } }, c.text.trim()));
    layer.replaceChildren(lines, ...chips);
    layer.hidden = false;
    const widest = Math.max(...chips.map(c => c.offsetWidth));
    const beside = x + REACH + 36 + widest <= base.width - 8; // no room to the right: fan out underneath
    const paths = shown.map((c, i) => {
      const left = beside ? x + REACH + (c.row === 0 ? 36 : 0) : Math.max(8, Math.min(x - 24, base.width - widest - 8));
      const top = beside ? y + c.row * ROW : y + 40 + i * ROW;
      chips[i].style.left = `${left}px`; chips[i].style.top = `${top}px`;
      return beside ? pencil([[x + 4, y], [left - 4, top]], i + 3) : '';
    });
    lines.innerHTML = paths.join('');
  }

  function take(c) {
    const s = spot(), v = view();
    if (!s || s.key !== asked) return hide();
    hide();
    v.dispatch(v.state.tr.insertText(c.text, s.pos).scrollIntoView());
    v.focus();
  }

  const onKey = e => {
    if (!shown.length) return;
    const n = e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[123]$/.test(e.code) ? Number(e.code.slice(5)) - 1 : -1;
    const tab = e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey;
    const c = n >= 0 ? shown[n] : tab ? shown.find(x => x.row === 0) : null;
    if (c) { e.preventDefault(); e.stopPropagation(); take(c); } else if (e.key === 'Escape') { e.stopPropagation(); hide(); }
  };
  const onType = () => { if (shown.length) hide(); queueMicrotask(look); };
  const onSel = () => queueMicrotask(look);
  const onBlur = () => stop();
  // the editor is made after this, so listen on the sheet around it
  stage.addEventListener('keydown', onKey, true);
  stage.addEventListener('input', onType);
  stage.addEventListener('focusout', onBlur);
  document.addEventListener('selectionchange', onSel);

  function toggle() {
    on = !on; told = false;
    localStorage.setItem(KEY, on ? '1' : '0');
    button.setAttribute('aria-pressed', String(on));
    if (on) look(); else stop();
  }

  return {
    button,
    /** Something moved (window, width, panel): the lines would point at the wrong place. */
    reset() { stop(); look(); },
    pause: stop,
    destroy() {
      gone = true; stop();
      stage.removeEventListener('keydown', onKey, true); stage.removeEventListener('input', onType); stage.removeEventListener('focusout', onBlur);
      document.removeEventListener('selectionchange', onSel);
      layer.remove(); button.remove();
    },
  };
}
