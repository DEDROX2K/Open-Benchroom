// Split screen: two files side by side, or one above the other (the way Airpaste does it). Drag a tab down onto the left
// or right box, press Split in the top bar, or Ctrl+\. Each half is the app itself in a frame (?pane=1, see device.js and
// app.js), so editors, menus and shortcuts never get crossed, and a file is only ever open in one place.
import { h, icon, toast } from './ui.js';
import { carry } from './carry.js';
import { play } from './sound.js';
import { isPhone } from './device.js';
import { still } from './game.js';

const KEY = 'benchroom.split';
const MIN = { side: 320, stack: 160 }, BAR = 8;
const KINDS = ['page', 'workbench', 'canvas', 'plan'];
const keyOf = f => `${f.k}/${f.id}`;
const hashOf = f => `#/${f.k}/${encodeURIComponent(f.id)}`;
const ok = f => !!f && KINDS.includes(f.k) && typeof f.id === 'string' && !!f.id;
export const roomForSplit = () => !isPhone() && innerWidth >= 800;

export function installSplit(host) {
  let state = null;
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (ok(s?.a) && ok(s?.b) && keyOf(s.a) !== keyOf(s.b)) state = s; } catch { /* nothing kept */ }
  let root = null, settled = Promise.resolve(), recent = []; // recent: files opened this time, newest first
  const save = () => {
    if (state) localStorage.setItem(KEY, JSON.stringify(state)); else localStorage.removeItem(KEY);
    queueMicrotask(() => dispatchEvent(new Event('benchroom-split'))); // the tab bar joins or parts the two tabs
  };
  const hereOf = () => { const m = location.hash.match(/^#\/(page|workbench|canvas|plan)\/([^/?#]+)/); return m ? { k: m[1], id: decodeURIComponent(m[2]) } : null; };
  const has = f => !!state && !!f && [keyOf(state.a), keyOf(state.b)].includes(keyOf(f));
  const redraw = () => dispatchEvent(new HashChangeEvent('hashchange'));
  const go = f => { if (location.hash === hashOf(f)) redraw(); else location.hash = hashOf(f); };

  /* ---------- the two halves ---------- */
  function build() {
    const panes = {};
    for (const side of ['a', 'b']) {
      const frame = h('iframe.split-frame', { src: `${location.pathname}?pane=1${hashOf(state[side])}`, 'aria-label': side === 'a' ? 'First file' : 'Second file', allow: 'clipboard-read; clipboard-write; fullscreen' });
      panes[side] = h('div.split-pane', { data: {} }, frame);
    }
    // a mouse press lets go of the button again, so the buttons don't stay up after the pointer has left
    const tool = (name, label, run) => h('button.icon-btn', { type: 'button', title: label, 'aria-label': label, html: icon(name, 14), on: { click: e => { if (e.detail) e.currentTarget.blur(); run(); }, pointerdown: e => e.stopPropagation() } });
    const bar = h('div.split-bar', { role: 'separator', tabindex: '0', 'aria-label': 'Resize the two halves' },
      h('div.split-tools', tool('refresh', 'Swap the halves', swap), tool('grid', 'Side by side or stacked', stack), tool('x', 'Close split screen (Ctrl+\\)', () => close())));
    bar.addEventListener('pointerdown', resize);
    bar.addEventListener('dblclick', () => { state.ratio = .5; save(); paint(); });
    bar.addEventListener('keydown', e => {
      const [less, more] = state.stacked ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
      if (e.key !== less && e.key !== more) return;
      e.preventDefault(); setRatio(state.ratio + (e.key === more ? .02 : -.02)); save();
    });
    const el = h('div.split', panes.a, bar, panes.b);
    return { el, panes, bar, files: { a: keyOf(state.a), b: keyOf(state.b) } };
  }
  /** Which pane element holds a file: swapping changes their places, never moves them (a moved frame loads again). */
  const paneOf = side => Object.entries(root.files).find(([, key]) => key === keyOf(state[side]))[0];
  function setRatio(r) {
    const total = state.stacked ? root.el.clientHeight : root.el.clientWidth, min = (state.stacked ? MIN.stack : MIN.side) / Math.max(1, total - BAR);
    state.ratio = min >= .5 ? .5 : Math.min(1 - min, Math.max(min, r));
    paint();
  }
  function paint() {
    if (!root) return;
    root.el.classList.toggle('stacked', !!state.stacked);
    const first = root.panes[paneOf('a')], second = root.panes[paneOf('b')], r = state.ratio || .5;
    first.style.order = '1'; root.bar.style.order = '2'; second.style.order = '3';
    first.style.flex = `0 0 calc((100% - ${BAR}px) * ${r})`; second.style.flex = '1 1 0';
    root.bar.setAttribute('aria-orientation', state.stacked ? 'horizontal' : 'vertical');
    root.bar.setAttribute('aria-valuenow', String(Math.round(r * 100)));
  }
  function resize(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    const rect = root.el.getBoundingClientRect(), bar = root.bar, el = root.el;
    bar.setPointerCapture(e.pointerId); el.classList.add('resizing');
    const move = ev => setRatio(state.stacked ? (ev.clientY - rect.top) / rect.height : (ev.clientX - rect.left) / rect.width);
    const done = () => { el.classList.remove('resizing'); bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', done); bar.removeEventListener('pointercancel', done); save(); };
    bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', done); bar.addEventListener('pointercancel', done);
  }
  function swap() { [state.a, state.b] = [state.b, state.a]; state.ratio = 1 - (state.ratio || .5); save(); paint(); }
  function stack() { state.stacked = !state.stacked; save(); setRatio(state.ratio || .5); }

  /** Save what both halves hold, then take them away. */
  function teardown() {
    const old = root; root = null;
    if (!old) return settled;
    old.el.hidden = true;
    const flushed = Object.values(old.panes).map(p => { try { return p.firstChild.contentWindow.benchroomPaneClose?.(); } catch { return null; } });
    settled = Promise.race([Promise.allSettled(flushed), new Promise(r => setTimeout(r, 4000))]).then(() => old.el.remove());
    return settled;
  }

  /* ---------- opening and closing ---------- */
  /** `a` | `b`, showing the one you were on first. */
  async function open(a, b, at = a) {
    if (!ok(a) || !ok(b) || keyOf(a) === keyOf(b)) return;
    if (!roomForSplit()) return toast('Split screen needs a wider window.');
    const old = state;
    state = { a: { k: a.k, id: a.id }, b: { k: b.k, id: b.id }, ratio: old?.ratio || .5, stacked: !!old?.stacked };
    save();
    if (root) await teardown();
    play('expand');
    go(at);
  }
  /** Back to one file: `keep` stays on screen. */
  async function close(keep = hereOf()) {
    if (!state) return;
    const next = has(keep) ? keep : state.a;
    const show = farewell(next); // measured while the two halves are still there
    state = null; save();
    play('drop');
    show?.();
    await teardown();
    go(next);
  }
  /** Unsplitting is shown (user, 2026-12-28): the half that stays spreads over the screen, and the other one flies up into
   *  its tab, saying which file it is, so you see where it went. */
  function farewell(keep) {
    if (!root || root.el.hidden || still()) return null;
    const whole = root.el.getBoundingClientRect();
    const halves = ['a', 'b'].map(side => ({ file: state[side], from: root.panes[paneOf(side)].getBoundingClientRect() }));
    const nameOf = f => host.openTabs?.().find(t => keyOf(t) === keyOf(f))?.t || 'Untitled';
    const tabOf = f => document.querySelector(`.bar-tabs .tab[data-key="${CSS.escape(keyOf(f))}"]`);
    const at = r => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    return () => requestAnimationFrame(() => { // the tabs have parted by now
      for (const { file, from } of halves) {
        const stays = keyOf(file) === keyOf(keep), tab = stays ? null : tabOf(file);
        const to = stays ? whole : tab?.getBoundingClientRect();
        if (!to) continue;
        const ghost = h(`div.split-ghost${stays ? '.stays' : '.leaves'}`, { 'aria-hidden': 'true' }, stays ? null : h('span.split-ghost-arrow', { html: icon('back', 16) }), h('span', nameOf(file)));
        Object.assign(ghost.style, at(from));
        document.body.append(ghost);
        const ms = stays ? 320 : 560;
        ghost.animate([at(from), at(to)], { duration: ms, easing: stays ? 'steps(3, end)' : 'steps(5, end)', fill: 'forwards' });
        setTimeout(() => {
          ghost.remove();
          if (!stays) tabOf(file)?.animate([{ background: '#AEF25F' }, { background: '#AEF25F' }], { duration: 480 });
        }, ms);
      }
    });
  }
  function partnerFor(f) {
    const here = hereOf();
    if (here && keyOf(here) !== keyOf(f)) return here;
    return recent.find(r => keyOf(r) !== keyOf(f)) || host.openTabs?.().find(r => /^(page|workbench|canvas|plan)$/.test(r.k) && keyOf(r) !== keyOf(f)) || null;
  }
  function toggle() {
    const here = hereOf();
    if (has(here)) return close(here);
    const other = here && partnerFor(here);
    if (!here || !other) return toast('Open two files first, then split them.');
    return open(here, other);
  }

  /* ---------- carrying a tab: along the bar to move it, down onto a side to split ---------- */
  // `bar` (chrome.js) moves the tab among the others as it is carried; below the bar, the two sides open.
  function grab(e, file, el, bar) {
    if (e.button !== 0 || e.target.closest('.tx')) return;
    const x0 = e.clientX, y0 = e.clientY, id = e.pointerId, touch = e.pointerType === 'touch';
    let held = null, zones = null, side = null, wait = 0;
    const lift = () => {
      held = carry({ pieces: [[el]], x: x0, y: y0 });
      document.body.classList.add('tab-carrying'); el.setPointerCapture?.(id); play('lift');
      bar?.lift(el);
    };
    // a finger swipes the bar along: it takes a tab only after resting on it
    if (touch) wait = setTimeout(lift, 280);
    const noScroll = ev => { if (held) ev.preventDefault(); };
    addEventListener('touchmove', noScroll, { passive: false });
    const move = ev => {
      if (ev.pointerId !== id) return;
      if (!held) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
        if (touch) return stop();
        lift();
      }
      held.move(ev.clientX, ev.clientY);
      const below = ev.clientY > y0 + 56;
      if (!below) bar?.move(ev.clientX);
      const partner = /^(page|workbench|canvas|plan)$/.test(file.k) && roomForSplit() ? partnerFor(file) : null;
      if (below && !zones && partner) {
        const zone = (s, label) => h(`div.split-zone.${s}`, h('i.split-zone-art', { 'aria-hidden': 'true' }, h('b'), h('b')), h('span', label));
        zones = h('div.split-zones', zone('left', 'Split left'), zone('right', 'Split right'));
        document.body.append(zones);
      } else if (!below && zones) { zones.remove(); zones = null; }
      side = zones ? (ev.clientX < innerWidth / 2 ? 'left' : 'right') : null;
      zones?.querySelectorAll('.split-zone').forEach(z => z.classList.toggle('on', z.classList.contains(side)));
    };
    function stop() {
      clearTimeout(wait);
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); removeEventListener('touchmove', noScroll);
    }
    const end = ev => {
      if (ev.pointerId !== id) return;
      stop();
      if (!held) return;
      document.body.classList.remove('tab-carrying'); zones?.remove();
      // the release of a drag is not a click on the tab
      const eat = c => { c.preventDefault(); c.stopPropagation(); };
      addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 60);
      const partner = side ? partnerFor(file) : null;
      if (partner && ev.type === 'pointerup') { held.remove(); bar?.drop(); side === 'left' ? open(file, partner, file) : open(partner, file, file); return; }
      play('drop');
      const land = el.getBoundingClientRect(), from = bar?.from || land;
      held.drop(land.left - from.left, land.top - from.top).then(() => bar?.drop());
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }

  addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === '\\' || e.code === 'Backslash')) { e.preventDefault(); toggle(); }
  });
  addEventListener('resize', () => { if (root && !root.el.hidden) { if (!roomForSplit()) { teardown(); redraw(); } else setRatio(state.ratio || .5); } });

  const api = {
    has, open, close, toggle, grab,
    get state() { return state; },
    get settled() { return settled; },
    /** The router asks: is this screen part of the split? Then show it; else put it out of sight. */
    async show(file, into) {
      if (file) recent = [file, ...recent.filter(r => keyOf(r) !== keyOf(file))].slice(0, 8);
      if (!has(file) || !roomForSplit()) {
        if (root) { root.el.hidden = true; if (!state) teardown(); }
        await settled;
        return false;
      }
      if (!root) {
        // the files must not be open here as well: save and close this window's copies first
        await Promise.all([settled, host.dropView(state.a.k, state.a.id), host.dropView(state.b.k, state.b.id)]);
        if (!has(file)) return false;
        if (!root) { root = build(); into.append(root.el); }
      }
      root.el.hidden = false;
      paint(); setRatio(state.ratio || .5);
      return true;
    },
    /** A tab was closed: its half goes, the other stays. */
    drop(file) {
      if (!has(file)) return;
      const showing = !!root && !root.el.hidden;
      state = null; save(); teardown();
      // closing the half you weren't on leaves the address as it is, so draw that file again
      if (showing) queueMicrotask(() => { const here = hereOf(); if (here && keyOf(here) !== keyOf(file)) redraw(); });
    },
    // from inside a half
    focus(file) { if (!has(file) || location.hash === hashOf(file)) return; history.replaceState(null, '', hashOf(file)); host.emit('routed', [file.k, file.id]); },
    title(file, name) { dispatchEvent(new CustomEvent('benchroom-tab-title', { detail: { ...file, t: name } })); },
  };
  window.benchroomSplit = api;
  return api;
}
