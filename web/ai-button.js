// The AI button in the top bar (user, 2026-12-28): it says "AI on" or "AI off"; when the model comes on it shows the
// model's full name for three seconds. Pointing at it opens a small panel: turn it on now, and whether to turn it on
// by itself when the app is opened. A click still opens Settings > AI and model.
import { h, api, toast, vanish } from './ui.js';
import { play } from './sound.js';

const AUTO = 'benchroom.aiAuto';
export const autoOn = () => localStorage.getItem(AUTO) === '1';
const NAMED_MS = 3000;

/** 'on' | 'off' | 'starting', from what the app (or the relay) last said. */
export function aiState(host) {
  if (host.state.serverless && !host.state.relay) return 'off';
  const s = host.state.status?.model?.state;
  return s === 'loaded' ? 'on' : s === 'loading' || host.state.aiStarting ? 'starting' : 'off';
}
const WORDS = { on: 'AI on', off: 'AI off', starting: 'AI starting' };

/** stamp: the button; dot and text: its mark and word; glyph(state) draws the model's state. */
export function installAiButton(host, { stamp, dot, text, glyph }) {
  let was = null, naming = 0, pop = null, timer = 0;
  const reachable = () => !host.state.serverless || !!host.state.relay;

  function say(words) {
    if (text.textContent === words) return;
    text.textContent = words;
    text.animate?.([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 240, easing: 'steps(3, end)' });
  }
  function paint() {
    const state = aiState(host), name = host.state.status?.model?.model || '';
    if (state !== 'starting') host.state.aiStarting = false;
    dot.className = 'mg'; dot.innerHTML = glyph(state === 'on' ? 'loaded' : state === 'starting' ? 'loading' : reachable() ? host.state.status?.model?.state || 'unloaded' : 'offline');
    stamp.className = `stamp ${state === 'on' ? 'solid' : 'dim'}${naming ? ' naming' : ''}`;
    stamp.setAttribute('aria-label', WORDS[state] + (state === 'on' && name ? `, ${name}` : ''));
    if (state === 'on' && was !== 'on' && name) {
      clearTimeout(naming);
      naming = setTimeout(() => { naming = 0; paint(); }, NAMED_MS);
      stamp.classList.add('naming');
    } else if (state !== 'on') { clearTimeout(naming); naming = 0; stamp.classList.remove('naming'); }
    was = state;
    say(naming && name ? name : WORDS[state]);
    fill();
  }

  async function turnOn() {
    host.state.aiStarting = true; paint();
    try {
      const r = await api('/api/model/start', { method: 'POST' });
      if (r?.error) throw new Error(r.error);
    } catch (e) { host.state.aiStarting = false; paint(); toast(e.status === 403 || e.status === 404 ? 'Restart the desktop app to turn AI on from here.' : `Couldn’t turn AI on: ${e.message}`); }
  }
  async function turnOff() {
    try { await api('/api/model/unload', { method: 'POST' }); host.refreshStatus(); } catch (e) { toast(`Couldn’t turn AI off: ${e.message}`); }
  }
  // by itself, once for each time the app is opened, and only when the app on this computer can be reached
  let tried = false;
  function auto() {
    const s = host.state.status?.model?.state;
    if (tried || !autoOn() || !reachable() || (s !== 'unloaded' && s !== 'offline')) return;
    tried = true; turnOn();
  }

  /* ---------- the panel ---------- */
  function fill() {
    if (!pop) return;
    const state = aiState(host), name = host.state.status?.model?.model;
    const auto_ = h('button.tk-block.ai-switch', { type: 'button', role: 'switch', 'aria-checked': String(autoOn()), 'aria-label': 'Turn on when I open the app', on: { click: () => { localStorage.setItem(AUTO, autoOn() ? '0' : '1'); play('select'); fill(); if (autoOn()) { tried = false; auto(); } } } }, autoOn() ? 'On' : 'Off');
    const run = !reachable() ? h('button.tk-block.ai-run', { type: 'button', on: { click: async () => { if (!(await host.connectRelay())) toast('Couldn’t find the Benchroom app on this computer.'); paint(); } } }, 'Look for the app')
      : state === 'on' ? (host.state.serverless ? null : h('button.tk-block.ai-run', { type: 'button', on: { click: turnOff } }, 'Turn off'))
        : h('button.tk-block.ai-run.go', { type: 'button', disabled: state === 'starting', on: { click: turnOn } }, state === 'starting' ? 'Starting…' : 'Turn on now');
    pop.replaceChildren(...[
      h('div.ai-head', h('b', WORDS[state]), h('span', !reachable() ? 'Open the Benchroom app on this computer.' : name || 'No model loaded')),
      h('div.ai-line', h('span', 'Turn on when I open the app'), auto_),
      run].filter(Boolean));
  }
  const close = () => { clearTimeout(timer); vanish(pop); pop = null; };
  function open() {
    clearTimeout(timer);
    if (pop) return;
    pop = h('div.ai-pop', { role: 'dialog', 'aria-label': 'AI' });
    pop.addEventListener('pointerenter', () => clearTimeout(timer));
    pop.addEventListener('pointerleave', leave);
    document.body.append(pop); fill();
    const r = stamp.getBoundingClientRect();
    pop.style.top = `${r.bottom + 4}px`; pop.style.right = `${Math.max(8, innerWidth - r.right)}px`;
  }
  const leave = () => { clearTimeout(timer); timer = setTimeout(() => { if (pop && !pop.matches(':hover, :focus-within') && !stamp.matches(':hover')) close(); }, 320); };
  stamp.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { clearTimeout(timer); timer = setTimeout(open, 160); } });
  stamp.addEventListener('pointerleave', leave);
  stamp.addEventListener('keydown', e => { if (e.key === 'ArrowDown') { e.preventDefault(); open(); pop.querySelector('button')?.focus(); } });
  addEventListener('keydown', e => { if (e.key === 'Escape' && pop) close(); });
  addEventListener('pointerdown', e => { if (pop && !pop.contains(e.target) && !stamp.contains(e.target)) close(); }, true);
  host.on('routed', close);

  host.on('status', () => { paint(); auto(); });
  host.on('relay', () => { paint(); auto(); });
  paint(); auto();
}
