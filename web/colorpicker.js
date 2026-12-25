// The app's own colour picker (the browser's native one is not used anywhere).
// A grid of dots snaps to hue (across) and strength (down), a strip on the left snaps to lightness, and the knob steps to the
// nearest dot in three frames like all the motion in the app. Below: the colour, its hex code (type one, or copy it), an
// eyedropper where the browser has one, and the app's preset colours.
import { play } from './sound.js';
import { icon } from './ui.js';

const HUES = 12, SATS = 9, LIGHTS = 11;
const hueAt = c => c * (360 / HUES), satAt = r => 100 - r * (80 / (SATS - 1)), lightAt = k => 92 - k * (84 / (LIGHTS - 1));

export function hexToRgb(hex) { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim()); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
export function rgbToHex(r, g, b) { return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase(); }
export function hslToHex(h, s, l) {
  s /= 100; l /= 100;
  const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255);
}
export function hexToHsl(hex) {
  const rgb = hexToRgb(hex); if (!rgb) return null;
  const [r, g, b] = rgb.map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  let h = 0; if (d) h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: d ? d / (1 - Math.abs(2 * l - 1)) * 100 : 0, l: l * 100 };
}
const nearest = (v, count, at) => { let best = 0, gap = Infinity; for (let k = 0; k < count; k++) { const d = Math.abs(at(k) - v); if (d < gap) { gap = d; best = k; } } return best; };
const hueNearest = h => { let best = 0, gap = Infinity; for (let c = 0; c < HUES; c++) { const d = Math.min(Math.abs(hueAt(c) - h), 360 - Math.abs(hueAt(c) - h)); if (d < gap) { gap = d; best = c; } } return best; };

/** colorPicker({ value, presets, onInput(hex) while it changes, onCommit(hex) when a choice is made }) -> { el, set(hex), destroy() } */
export function colorPicker({ value = '#000DC0', presets = [], onInput, onCommit } = {}) {
  let cur = /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : '#000DC0';
  const hsl0 = hexToHsl(cur);
  let ci = hueNearest(hsl0.h), ri = nearest(hsl0.s, SATS, satAt), li = nearest(hsl0.l, LIGHTS, lightAt);
  const el = document.createElement('div');
  el.className = 'cp'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Pick a colour');
  el.innerHTML = `
    <div class="cp__top">
      <div class="cp__strip" role="slider" aria-label="Lightness" aria-valuemin="0" aria-valuemax="${LIGHTS - 1}" tabindex="0"><i class="cp__thumb"></i></div>
      <div class="cp__grid" role="application" aria-label="Hue and strength" tabindex="0">${Array.from({ length: SATS * HUES }, (_, n) => `<i class="cp__dot" style="--h:${hueAt(n % HUES)};--s:${satAt(Math.floor(n / HUES))}"></i>`).join('')}<i class="cp__knob"></i></div>
    </div>
    <div class="cp__row">
      <span class="cp__sw"></span>
      <label class="cp__hex"><input spellcheck="false" maxlength="7" aria-label="Hex colour"><button type="button" class="cp__copy" aria-label="Copy the colour code" title="Copy">${icon('copy', 16)}</button></label>
      ${typeof window !== 'undefined' && 'EyeDropper' in window ? `<button type="button" class="cp__eye" aria-label="Pick a colour from the screen" title="Pick from the screen">${icon('pipette', 18)}</button>` : ''}
    </div>
    <div class="cp__presets">${presets.map(c => `<button type="button" class="cp__chip" style="--c:${c}" data-c="${c}" aria-label="${c}"></button>`).join('')}</div>`;
  const $ = s => el.querySelector(s);
  const grid = $('.cp__grid'), strip = $('.cp__strip'), knob = $('.cp__knob'), thumb = $('.cp__thumb'), hexIn = $('.cp__hex input'), sw = $('.cp__sw');
  const dots = [...grid.querySelectorAll('.cp__dot')];
  const CELL = 18, PAD = 4;                                  // keep in step with the CSS

  const snapHex = () => hslToHex(hueAt(ci), satAt(ri), lightAt(li));
  function paint() {
    el.style.setProperty('--l', lightAt(li));
    el.style.setProperty('--cur', cur);
    knob.style.transform = `translate(${PAD + ci * CELL}px, ${PAD + ri * CELL}px)`;
    thumb.style.transform = `translateY(${PAD + li * ((strip.clientHeight || 162) - 2 * PAD - 12) / (LIGHTS - 1)}px)`;
    strip.setAttribute('aria-valuenow', String(li));
    dots.forEach((d, n) => d.classList.toggle('is-line', n % HUES === ci || Math.floor(n / HUES) === ri));
    if (document.activeElement !== hexIn) hexIn.value = cur;
    sw.style.background = cur;
    el.querySelectorAll('.cp__chip').forEach(c => c.classList.toggle('is-on', c.dataset.c.toUpperCase() === cur));
  }
  const emit = () => onInput?.(cur);
  const commit = () => onCommit?.(cur);
  const pick = () => { cur = snapHex(); paint(); emit(); };

  const cellAt = (e, box, cols, rows) => {
    const r = box.getBoundingClientRect();
    return [Math.max(0, Math.min(cols - 1, Math.floor((e.clientX - r.left - PAD) / CELL))), Math.max(0, Math.min(rows - 1, Math.floor((e.clientY - r.top - PAD) / CELL)))];
  };
  const drag = (box, move) => {
    box.addEventListener('pointerdown', e => {
      e.preventDefault(); box.setPointerCapture(e.pointerId); box.focus({ preventScroll: true }); move(e);
      const mv = ev => move(ev), up = () => { box.removeEventListener('pointermove', mv); box.removeEventListener('pointerup', up); box.removeEventListener('pointercancel', up); commit(); };
      box.addEventListener('pointermove', mv); box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
    });
  };
  drag(grid, e => { const [c, r] = cellAt(e, grid, HUES, SATS); if (c !== ci || r !== ri || cur !== snapHex()) { ci = c; ri = r; pick(); } });
  drag(strip, e => {
    const rect = strip.getBoundingClientRect(), k = Math.max(0, Math.min(LIGHTS - 1, Math.round((e.clientY - rect.top - PAD - 6) / ((rect.height - 2 * PAD - 12) / (LIGHTS - 1)))));
    if (k !== li || cur !== snapHex()) { li = k; pick(); }
  });
  grid.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return;
    e.preventDefault(); ci = (ci + d[0] + HUES) % HUES; ri = Math.max(0, Math.min(SATS - 1, ri + d[1])); pick(); commit();
  });
  strip.addEventListener('keydown', e => {
    const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (!d) return;
    e.preventDefault(); li = Math.max(0, Math.min(LIGHTS - 1, li + d)); pick(); commit();
  });

  function setHex(hex, announce) {
    const h = hexToHsl(hex); if (!h) return false;
    cur = hex.toUpperCase().replace(/^([^#])/, '#$1');
    ci = hueNearest(h.h); ri = nearest(h.s, SATS, satAt); li = nearest(h.l, LIGHTS, lightAt);
    paint(); if (announce) emit(); return true;
  }
  hexIn.addEventListener('input', () => { const v = hexIn.value.trim(); if (/^#?[0-9a-f]{6}$/i.test(v)) setHex(v.startsWith('#') ? v : '#' + v, true); });
  hexIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); hexIn.blur(); } });
  hexIn.addEventListener('blur', () => { hexIn.value = cur; commit(); });
  $('.cp__copy').addEventListener('click', async e => {
    try { await navigator.clipboard.writeText(cur); play('copy'); const b = e.currentTarget; b.classList.add('is-done'); b.innerHTML = icon('check', 16); setTimeout(() => { b.classList.remove('is-done'); b.innerHTML = icon('copy', 16); }, 900); } catch { hexIn.select(); }
  });
  $('.cp__eye')?.addEventListener('click', async () => { try { const r = await new window.EyeDropper().open(); if (setHex(r.sRGBHex, true)) commit(); } catch { /* cancelled */ } });
  el.querySelector('.cp__presets').addEventListener('click', e => { const c = e.target.closest('.cp__chip'); if (c && setHex(c.dataset.c, true)) commit(); });

  paint();
  requestAnimationFrame(paint);                              // the strip has its height once it is on the page
  return { el, set: v => setHex(v, false), destroy() { el.remove(); } };
}
