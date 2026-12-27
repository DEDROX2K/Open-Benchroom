// On-brand replacements for the browser's native confirm() and prompt(): a paper window with a dark title tab, square
// buttons and the green accent. One at a time, Esc cancels, Tab stays inside, and focus goes back to where it was.
import { h, vanish } from './ui.js';
import { BLEEPS } from './bleeps.js';

let current = null;

export function mount(win, focusEl, resolve, cancelValue) {
  current?.(); // a second dialog replaces the first
  const scrim = h('div.dlg-scrim', win);
  const back = document.activeElement;
  let done = false;
  const close = value => {
    if (done) return; done = true;
    if (value === cancelValue) BLEEPS.dialogClose();
    removeEventListener('keydown', onKey, true); vanish(scrim); current = null; back?.focus?.();
    resolve(value);
  };
  const onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(cancelValue); return; }
    if (e.key !== 'Tab') return;
    const els = [...win.querySelectorAll('button, input')].filter(x => !x.disabled);
    if (!els.length) return;
    const first = els[0], last = els[els.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  addEventListener('keydown', onKey, true);
  scrim.addEventListener('pointerdown', e => { if (e.target === scrim) close(cancelValue); });
  document.body.append(scrim);
  current = () => close(cancelValue);
  setTimeout(() => focusEl.focus(), 60); // after the entrance step: the window is hidden for its first frame and a hidden element can't take focus
  return close;
}

/** Resolves true when confirmed, false when cancelled. With danger the safer button (Cancel) has the focus. */
export function confirmDialog({ title = 'Are you sure?', message = '', confirm = 'OK', cancel = 'Cancel', danger = false } = {}) {
  return new Promise(resolve => {
    let close;
    const no = h('button.btn', { type: 'button', on: { click: () => close(false) } }, cancel);
    const yes = h('button.btn.primary', { type: 'button', on: { click: () => close(true) } }, confirm);
    const win = h('div.win.dlg', { role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title },
      h('span.win-tab', danger ? 'Careful' : 'Confirm'),
      h('div.dlg-body', h('div.dlg-title', title), message ? h('p.dlg-msg', message) : null),
      h('div.dlg-foot', no, yes));
    close = mount(win, danger ? no : yes, resolve, false);
  });
}

/** Resolves the typed text (trimmed), or null when cancelled. */
export function promptDialog({ title = 'Name', label = '', value = '', confirm = 'Save', cancel = 'Cancel' } = {}) {
  return new Promise(resolve => {
    let close;
    const input = h('input.dlg-input', { type: 'text', value, 'aria-label': label || title, spellcheck: false, autocomplete: 'off' });
    const go = () => { const v = input.value.trim(); if (v) close(v); };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    const win = h('div.win.dlg', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('span.win-tab', 'Name it'),
      h('div.dlg-body', h('div.dlg-title', title), label ? h('p.dlg-msg', label) : null, input),
      h('div.dlg-foot', h('button.btn', { type: 'button', on: { click: () => close(null) } }, cancel), h('button.btn.primary', { type: 'button', on: { click: go } }, confirm)));
    close = mount(win, input, resolve, null);
    setTimeout(() => input.select(), 70);
  });
}
