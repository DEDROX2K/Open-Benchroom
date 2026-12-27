// How the app's controls answer you, in the old machine way (whole frames, no tweening):
//  1. A checkbox draws its tick, and a radio fills its block, when you click it (the frames are in ds.css).
//  2. A text field has our own caret, thicker than the browser's and blinking, and no grey focus border.

const FRAME = 160;

function drawChoices() {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const running = new WeakMap();
  const play = (el, frames) => {
    clearTimeout(running.get(el));
    const step = i => {
      if (i >= frames.length) return el.removeAttribute('data-f');
      el.dataset.f = frames[i];
      running.set(el, setTimeout(step, FRAME, i + 1));
    };
    step(0);
  };
  // only on a click or a key press: a list that redraws with ticked boxes stays still
  document.addEventListener('change', e => {
    const el = e.target;
    if (calm.matches || !el.matches?.('input[type="checkbox"], input[type="radio"]')) return;
    play(el, el.checked ? [1, 2, 3] : [3, 2, 1]);
  }, true);
}

const TEXT = 'textarea, input:not([type]), input[type="text"], input[type="search"], input[type="email"], input[type="url"], input[type="password"], input[type="number"]';
const COPIED = ['box-sizing', 'width', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
  'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'word-spacing', 'text-transform', 'text-indent', 'text-align', 'line-height', 'tab-size', 'direction'];

function ownCaret() {
  const caret = document.createElement('i');
  caret.className = 'own-caret'; caret.hidden = true; caret.setAttribute('aria-hidden', 'true');
  const mirror = document.createElement('div');
  mirror.className = 'caret-mirror'; mirror.setAttribute('aria-hidden', 'true');
  document.body.append(mirror, caret);
  let el = null, blink = 0, queued = 0;

  const place = () => {
    queued = 0;
    if (!el?.isConnected) return leave();
    const { selectionStart: at, selectionEnd: end } = el;
    if (at == null || at !== end || el.readOnly || el.disabled) { caret.hidden = true; return; }
    const css = getComputedStyle(el), box = el.getBoundingClientRect(), area = el.tagName === 'TEXTAREA';
    for (const p of COPIED) mirror.style.setProperty(p, css.getPropertyValue(p));
    mirror.style.whiteSpace = area ? 'pre-wrap' : 'pre';
    mirror.style.overflowWrap = area ? 'break-word' : 'normal';
    const value = el.type === 'password' ? '•'.repeat(el.value.length) : el.value;
    const mark = document.createElement('span');
    mark.textContent = '​';
    mirror.replaceChildren(value.slice(0, at), mark, value.slice(at));
    const scale = el.offsetWidth ? box.width / el.offsetWidth : 1; // boards are zoomed
    const size = parseFloat(css.fontSize), tall = Math.round(size * 1.25);
    const x = box.left + (mark.offsetLeft + parseFloat(css.borderLeftWidth) - el.scrollLeft) * scale;
    const y = area
      ? box.top + (mark.offsetTop + parseFloat(css.borderTopWidth) - el.scrollTop + (mark.offsetHeight - tall) / 2) * scale
      : box.top + (box.height - tall * scale) / 2;
    caret.hidden = x < box.left - 2 || x > box.right || y < box.top - 2 || y + tall * scale > box.bottom + 4;
    // under a bar, a menu or a panel it is not drawn (user, 2026-12-27)
    const root = el.getRootNode();
    if (!caret.hidden) caret.hidden = [y + 2, y + tall * scale - 2].some(py => root.elementFromPoint(Math.min(x + 1, box.right - 1), py) !== el);
    caret.style.cssText = `left:${x}px;top:${y}px;height:${tall * scale}px`;
  };
  // typing or moving shows the caret solid and starts the blink again
  const later = () => {
    if (!el) return;
    caret.classList.remove('off');
    clearInterval(blink);
    blink = setInterval(() => { place(); caret.classList.toggle('off'); }, 530);
    queued ||= requestAnimationFrame(place);
  };

  const QUIET = ['caret-color', 'outline', 'box-shadow', 'border-color'];
  let before = [];
  function leave() {
    if (!el) return;
    for (const [p, v, important] of before) el.style.setProperty(p, v, important);
    if (el.dataset.wasNumber) { el.type = 'number'; delete el.dataset.wasNumber; }
    el = null; clearInterval(blink); caret.hidden = true;
  }
  function enter(node) {
    if (node === el || !node?.matches?.(TEXT)) return;
    leave();
    el = node;
    // a number field doesn't say where its cursor is, so it is a text field while you type in it
    if (el.type === 'number') { el.dataset.wasNumber = '1'; el.inputMode = 'decimal'; el.type = 'text'; }
    before = QUIET.map(p => [p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)]);
    const edge = el.classList.contains('tk-input') ? 'var(--ds-line)' : 'transparent';
    [['caret-color', 'transparent'], ['outline', 'none'], ['box-shadow', 'none'], ['border-color', edge]].forEach(([p, v]) => el.style.setProperty(p, v, 'important'));
    later();
  }

  // composedPath()[0] reaches fields inside the task list's shadow root
  document.addEventListener('focusin', e => enter(e.composedPath()[0]), true);
  document.addEventListener('focusout', e => { if (e.composedPath()[0] === el) leave(); }, true);
  // arrows still step a number
  document.addEventListener('keydown', e => {
    if (!el) return;
    if (el.dataset.wasNumber && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.composedPath()[0] === el) {
      e.preventDefault();
      const num = (v, or) => (v === '' || v == null || Number.isNaN(Number(v)) ? or : Number(v));
      const next = num(el.value, 0) + (e.key === 'ArrowUp' ? 1 : -1) * num(el.getAttribute('step'), 1);
      el.value = String(Math.min(num(el.getAttribute('max'), Infinity), Math.max(num(el.getAttribute('min'), -Infinity), next)));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    later();
  }, true);
  for (const type of ['input', 'keyup', 'pointerup', 'selectionchange', 'scroll']) document.addEventListener(type, later, true);
  addEventListener('resize', later);
  enter(document.activeElement);
}

export function installFields() {
  drawChoices();
  ownCaret();
}
