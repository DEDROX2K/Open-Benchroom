// A time of day, picked (user, 2026-12-30): the hour and the minutes in two big boxes (type in them, or arrow up and
// down), a.m. / p.m. beside them, and a dial underneath that the hand is dragged round. Values are "HH:MM", 24 hour.
import { h } from './ui.js';
import { play } from './sound.js';

const two = n => String(n).padStart(2, '0');
const R = 92, MID = 120; // the ring of numbers, and the middle of the dial (time-picker.css says the same size)

/** "14:30" as "2:30 pm". */
export const timeLabel = v => { const [hr, min] = v.split(':').map(Number); return `${hr % 12 || 12}:${two(min)} ${hr < 12 ? 'am' : 'pm'}`; };

/** onChange(value or null) as it is picked; onDone() when finished with. */
export function createTimePicker({ value, onChange, onDone }) {
  let [hr, min] = (value || '09:00').split(':').map(Number), part = 'h';

  const box = (p, label) => h('input.tp-box', { type: 'text', inputMode: 'numeric', maxLength: 2, autocomplete: 'off', 'aria-label': label,
    on: { focus: e => { part = p; paint(); e.target.select(); }, blur: () => paint(), input: () => typed(p), keydown: e => {
      const by = { ArrowUp: 1, ArrowDown: -1 }[e.key];
      if (by) { e.preventDefault(); if (p === 'h') set((hr + by + 24) % 24, min); else set(hr, (min + by + 60) % 60); e.target.select(); }
      else if (e.key === 'Enter') { e.preventDefault(); done(); }
    } } });
  const hours = box('h', 'Hour'), mins = box('m', 'Minutes');
  const half = (pm, text) => h('button.tp-half', { type: 'button', on: { click: () => set(hr % 12 + (pm ? 12 : 0), min) } }, text);
  const am = half(false, 'am'), pm = half(true, 'pm');
  const nums = h('div.tp-nums'), hand = h('i.tp-hand'), knob = h('b.tp-knob');
  const dial = h('div.tp-dial', { 'aria-hidden': 'true' }, hand, h('i.tp-pin'), nums, knob);

  const spot = (el, deg) => { const a = deg * Math.PI / 180; el.style.left = `${MID + R * Math.sin(a) - 18}px`; el.style.top = `${MID - R * Math.cos(a) - 18}px`; return el; };
  function paint() {
    const active = el => el.getRootNode().activeElement === el;
    if (!active(hours) || Number(hours.value) % 12 !== hr % 12) hours.value = two(hr % 12 || 12);
    if (!active(mins) || Number(mins.value) !== min) mins.value = two(min);
    hours.classList.toggle('on', part === 'h'); mins.classList.toggle('on', part === 'm');
    for (const [el, on] of [[am, hr < 12], [pm, hr >= 12]]) { el.classList.toggle('on', on); el.setAttribute('aria-pressed', String(on)); }
    if (nums.dataset.part !== part) {
      nums.dataset.part = part;
      nums.replaceChildren(...Array.from({ length: 12 }, (_, n) => spot(h('span', part === 'h' ? String(n || 12) : two(n * 5)), n * 30)));
    }
    const deg = part === 'h' ? (hr % 12) * 30 : min * 6;
    hand.style.transform = `rotate(${deg}deg)`;
    spot(knob, deg).textContent = part === 'h' ? String(hr % 12 || 12) : two(min);
  }
  function set(nextH, nextM) { hr = nextH; min = nextM; paint(); onChange(`${two(hr)}:${two(min)}`); }
  function typed(p) {
    const el = p === 'h' ? hours : mins, text = el.value.replace(/\D/g, ''), n = Number(text);
    el.value = text;
    if (!text) return;
    if (p === 'm') { if (n < 60) set(hr, n); return; }
    if (n > 23) return;
    if (n > 12 || (n === 0 && text.length === 2)) set(n, min); else if (n) set(n % 12 + (hr >= 12 ? 12 : 0), min);
    if (text.length === 2 || n > 2) mins.focus(); // the hour is whole: on to the minutes
  }
  /** The hand goes where the pointer is: a press lands on a number, a drag takes every minute. */
  function aim(e, dragging) {
    const r = dial.getBoundingClientRect(), deg = (Math.atan2(e.clientX - r.left - r.width / 2, r.top + r.height / 2 - e.clientY) * 180 / Math.PI + 360) % 360;
    const h24 = Math.round(deg / 30) % 12 + (hr >= 12 ? 12 : 0), m60 = dragging ? Math.round(deg / 6) % 60 : (Math.round(deg / 30) % 12) * 5;
    if (part === 'h' ? h24 === hr : m60 === min) { if (!dragging) onChange(`${two(hr)}:${two(min)}`); return; }
    play('type', { gain: 0.4 });
    if (part === 'h') set(h24, min); else set(hr, m60);
  }
  dial.addEventListener('pointerdown', e => { e.preventDefault(); dial.setPointerCapture(e.pointerId); aim(e, false); });
  dial.addEventListener('pointermove', e => { if (dial.hasPointerCapture(e.pointerId)) aim(e, true); });
  dial.addEventListener('pointerup', () => { if (part === 'h') { part = 'm'; paint(); } });

  function done() { onChange(`${two(hr)}:${two(min)}`); onDone(); }
  const el = h('div.tp',
    h('div.tp-top', hours, h('span.tp-colon', ':'), mins, h('div.tp-halves', am, pm)),
    dial,
    h('div.tp-foot',
      h('button.tp-btn', { type: 'button', on: { click: () => { onChange(null); onDone(); } } }, 'Clear'),
      h('button.tp-btn.tp-done', { type: 'button', on: { click: done } }, 'Done')));
  paint();
  return { el, focus: () => hours.focus({ preventScroll: true }) };
}
