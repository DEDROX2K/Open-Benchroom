// Settings: one page of blocks and rows, split into tabs, with a search across all of them. Account, Look and sound
// always show; the model, vault, modules and logs need the local server. #/settings/<tab> opens a tab.
import { theme, setTheme } from './theme.js';
import { BOOT_HIDDEN } from './boot.js';
import { api, h, toast, dropdown, icon } from './ui.js';
import * as auth from './auth.js';
import { isPhone } from './device.js';
import { canZoom, zoomLevel, changeZoom } from './zoom.js';
import { relayAddress, setRelayAddress, probeRelay } from './relay.js';
import { look, setLook } from './look.js';
import { remindersOn, setReminders } from './notify.js';
import { briefingAuto, setBriefingAuto } from './briefing.js';
import { CURRENCIES, automatic, chosen, choose, sign } from './currency.js';
import { soundOn, setSound, soundVolume, setVolume, play } from './sound.js';
import { canBuzz, hapticsOn, setHaptics } from './haptics.js';
import { prices, setPrices, prompts, savePrompt, forgetPrompt, memoryOn, setMemoryOn, memoryFile, forgetMemoryCache } from './prefs.js';
import { mountWriter } from './writer.js';
import { KINDS, instruction, isChanged, setInstruction } from './instructions.js';
import { modelSection } from './model.js';
import { screenHead, arrive } from './game.js';

const BARE = ['general', 'instructions'];
const TAB_ICONS = { general: 'settings', ai: 'model', instructions: 'prompt', look: 'palette', memory: 'memory', computer: 'folder' };
const TABS = [['general', 'General'], ['ai', 'AI and model'], ['instructions', 'Instructions'], ['look', 'Look and sound'], ['memory', 'Memory and prompts'], ['computer', 'This computer']];

export async function renderSettings(root, host, wanted) {
  const local = !host.state.serverless, phone = isPhone();
  const tabs = TABS.filter(([id]) => !phone || id === 'general' || id === 'look');
  let tab = tabs.some(([id]) => id === wanted) ? wanted : 'general', q = '', model = null, gone = false, offStatus = null;

  // ---------- the pieces ----------
  const panes = Object.fromEntries(tabs.map(([id]) => [id, h('div.set-pane')]));
  const section = (pane, title, ...rows) => {
    const long = h('div.tk-long'), el = h('section.tk-sec.gm-a', h('div.tk-bar', h('h2.tk-title', title), long), ...rows);
    el.style.setProperty('--n', Math.min(6, 2 + (panes[pane]?.childElementCount || 0)));
    panes[pane]?.append(el);
    return el;
  };
  // A row: its name, "?" for the explanation (hover, or click to keep it open), a note about its state, the control.
  const row = (label, control, help, note) => {
    const text = help ? h('p.set-help', { hidden: true }, help) : null;
    const q2 = help ? h('button.set-q', { type: 'button', title: help, 'aria-label': `About ${label}`, 'aria-expanded': 'false', on: { click: () => { text.hidden = !text.hidden; q2.setAttribute('aria-expanded', String(!text.hidden)); } } }, h('span', { html: icon('help', 14) })) : null;
    return h('div.set-item', { 'data-find': `${label} ${help || ''}`.toLowerCase() },
      h('div.tk-row.set-row', h('span.tk-name', h('span.tk-text', label)), q2, h('span.tk-gap'), note || null, control), text);
  };
  const toggle = (val, on, label = 'Setting') => {
    const b = h('button.tk-block.set-toggle', { type: 'button', role: 'switch', 'aria-label': label });
    const paint = v => { b.setAttribute('aria-checked', String(!!v)); b.textContent = v ? 'On' : 'Off'; };
    paint(val);
    b.addEventListener('click', () => { const v = b.getAttribute('aria-checked') !== 'true'; paint(v); on(v); });
    return b;
  };
  const num = (val, on, attrs = {}) => h('input.tk-input.num', { type: 'number', value: val ?? '', ...attrs, on: { change: e => on(e.target.value === '' ? null : Number(e.target.value)) } });
  // The number, and a few words that fill it in (user, 2027-01-01). The box is typed in directly; a word is pressed only
  // while the box holds exactly its number.
  const pick = (val, on, label, choices, attrs) => {
    const field = num(val, v => { if (v === null) return; press(v); on(v); }, { ...attrs, 'aria-label': label });
    const buttons = choices.map(([name, v]) => h('button.tk-block.set-pick', { type: 'button', on: { click: () => { field.value = v; press(v); on(v); } } }, name));
    const press = n => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(choices[i][1] === n)));
    press(val);
    return h('div.set-picks', { role: 'group', 'aria-label': label }, field, buttons);
  };
  /** A length of time, as minutes and seconds: "5 min 20 sec". Never under `least` seconds. */
  const time = (val, on, label, least) => {
    const box = (unit, max) => h('input.tk-input.num.set-time', { type: 'number', min: 0, ...(max ? { max } : {}), 'aria-label': `${label}, ${unit}`, on: { change: () => change() } });
    const mins = box('minutes'), secs = box('seconds', 59);
    const show = n => { mins.value = Math.floor(n / 60); secs.value = Math.round(n % 60); };
    // 90 in the seconds box reads back as 1 min 30 sec
    const change = () => { const n = Math.max(least, Math.round((Number(mins.value) || 0) * 60 + (Number(secs.value) || 0))); show(n); on(n); };
    show(val);
    return h('div.set-picks', { role: 'group', 'aria-label': label }, mins, h('span.set-unit', 'min'), secs, h('span.set-unit', 'sec'));
  };
  const text = (val, on, attrs = {}) => h('input.tk-input', { type: 'text', value: val ?? '', spellcheck: false, ...attrs, on: { change: e => on(e.target.value) } });
  const act = (label, run, cls = '') => h(`button.tk-block.set-act${cls}`, { type: 'button', on: { click: run } }, label);

  // ---------- General ----------
  const me = auth.getProfile();
  section('general', 'Account',
    row(`Signed in as ${me?.email || me?.name || 'Google account'}`, act('Sign out', () => auth.signOut()), 'Your files live in this Google account’s hidden app folder on Drive. Nothing else is stored online.'),
    row('Desktop reminders', toggle(remindersOn(), async v => { const ok = await setReminders(v); if (v && !ok) { toast('Notifications are blocked for this site. Allow them in the browser, then try again.'); setTimeout(() => location.reload(), 1800); } }, 'Desktop reminders'), 'Once a day, a notification lists tasks that are overdue or due today. The bell in the top bar always shows them.'),
    row('Currency', dropdown({
      value: chosen(), title: 'Currency', onChange: v => choose(v),
      options: [{ value: '', label: `Automatic (${automatic()} ${sign(automatic())})` }, ...[...new Set([...CURRENCIES, chosen()])].filter(Boolean).map(c => ({ value: c, label: sign(c) === c ? c : `${c} ${sign(c)}` }))],
    }), 'The sign shown with task costs. Automatic goes by where this computer is. Only the sign changes: the figures are not converted.'),
    row('Widest tab', h('input.tk-input.num', { type: 'number', min: 120, max: 480, step: 20, value: look().tabMax, 'aria-label': 'Widest tab', on: { change: e => { const v = Math.max(120, Math.min(480, Number(e.target.value) || look().tabMax)); e.target.value = v; setLook({ tabMax: v }); } } }), 'Tabs are as wide as their title, up to this many pixels.'));

  // ---------- Look and sound ----------
  const vol = h('input.set-range', { type: 'range', min: 0, max: 100, value: Math.round(soundVolume() * 100), 'aria-label': 'Volume', on: { input: e => setVolume(e.target.value / 100), change: () => play('select') } });
  // how large everything is drawn; a computer's browser keeps that to itself
  const zoomRow = () => {
    const help = 'How large everything is drawn, on this device only.';
    if (!canZoom()) return row('Zoom', h('span.tk-note', 'Ctrl + and Ctrl −'), `${help} In a web browser the browser zooms: Ctrl + and Ctrl −, and Ctrl 0 to go back.`);
    const value = h('span.set-zoom-n'), paintZoom = () => { value.textContent = `${Math.round(zoomLevel() * 100)}%`; if (!value.isConnected && gone) removeEventListener('benchroom-zoom', paintZoom); };
    const btn = (label, content, dir) => h('button.tk-block.set-act', { type: 'button', 'aria-label': label, title: label, html: content, on: { click: () => changeZoom(dir) } });
    paintZoom(); addEventListener('benchroom-zoom', paintZoom);
    return row('Zoom', h('span.set-zoom', btn('Zoom out', icon('minus', 14), -1), value, btn('Zoom in', icon('plus', 14), 1), btn('Back to 100%', 'Reset', 0)), help);
  };
  section('look', 'Look',
    zoomRow(),
    row('Dark mode', toggle(theme() === 'dark', v => setTheme(v ? 'dark' : 'light'), 'Dark mode'), 'Until you choose, it follows your computer.'),
    !BOOT_HIDDEN && row('Startup screen', toggle(look().boot, v => setLook({ boot: v }), 'Startup screen'), 'A short typed boot sequence, once each time you open the app. Any key skips it.'),
    phone ? null : row('Summary on Home', toggle(briefingAuto(), v => setBriefingAuto(v), 'Summary on Home'), 'Writes the AI summary by itself when Home opens (it needs the model). Off: press Summarize my day when you want it.'));
  section('look', 'Sound',
    row('Sound effects', toggle(soundOn(), v => setSound(v), 'Sound effects'), 'Soft, low sounds for what you do, made live by tonette. You can also switch it at the bottom of the left panel.'),
    row('Volume', vol),
    canBuzz() ? row('Vibration', toggle(hapticsOn(), v => setHaptics(v), 'Vibration'), 'Short taps from your phone when you press things, when they arrive and when something is done.') : null);

  // ---------- AI (the relay, on the web) ----------
  if (!local && !phone) {
    const state = h('span.tk-block', '…');
    const paintAi = () => { const on = !!host.state.relay; state.textContent = on ? 'Found' : 'Not found'; state.style.background = on ? '#33D391' : '#FF8A98'; };
    const addr = h('input.tk-input', { type: 'text', value: relayAddress(), spellcheck: false, 'aria-label': 'Relay address' });
    section('ai', 'AI',
      row('Desktop app', state, 'AI runs on your computer: the Benchroom desktop app talks to LM Studio.'),
      row('Relay address', addr, 'Where the desktop app listens. Default is http://localhost:3000.'),
      row('Look for it again', act('Save and look', async e => {
        const b = e.currentTarget; b.disabled = true;
        setRelayAddress(addr.value.trim().replace(/\/+$/, '') || '');
        const st = await probeRelay(2500);
        host.state.relay = !!st; if (st) { host.state.status = st; host.emit('status', st); }
        host.emit('relay', !!st); paintAi(); b.disabled = false;
        toast(st ? 'Found the app. AI is on.' : 'Couldn’t reach the app at that address.');
      })));
    paintAi();
    offStatus = host.on('relay', paintAi);
  }

  // ---------- Instructions: the standing words sent ahead of every chat message, yours to rewrite ----------
  const writers = [], boxes = [];
  let written = false;
  if (!phone) {
    for (const k of KINDS) {
      const box = h('div.set-writer'), reset = act('Put the built-in words back', () => { setInstruction(k.id, null); fill(k, box, reset); toast('Saved'); });
      boxes.push([k, box, reset]);
      section('instructions', k.name, h('p.set-fine', { 'data-find': `instructions system prompt tone ${k.name}`.toLowerCase() }, k.help), box, h('div', { 'data-find': 'reset built-in' }, reset));
    }
  }
  // the writing boxes are built the first time the tab is looked at
  async function fill(k, box, reset) {
    reset.hidden = !isChanged(k.id);
    writers[KINDS.indexOf(k)]?.destroy();
    const w = await mountWriter(box, { value: instruction(k.id), toolbar: false, placeholder: 'Nothing extra. Write how you want it to answer…', onChange: md => { setInstruction(k.id, md); reset.hidden = !isChanged(k.id); } });
    if (gone) return w.destroy();
    writers[KINDS.indexOf(k)] = w;
  }

  // ---------- Memory, prompts and cost (this browser and your Drive; with or without the local app) ----------
  if (!phone) {
    section('memory', 'Memory',
      row('Use memory', toggle(memoryOn(), v => setMemoryOn(v), 'Use memory'), 'Sends your memory file to the model with every message, so it always knows what you tell it to.'),
      row('Memory file', act('Open it', async () => {
        try { const f = await memoryFile(true); forgetMemoryCache(); host.navigate(`#/page/${encodeURIComponent(f.id)}`); }
        catch (e) { toast(`Couldn’t open the memory file: ${e.message}`); }
      }), 'A normal page called Memory in your files. Write things like who you are, your projects and how you like answers. Keep it short: only the first 6000 characters are sent.'));

    const promptList = h('div.tk-sec');
    const paintPrompts = () => {
      const ps = prompts();
      promptList.replaceChildren(...(ps.length ? ps.map(p => row(`/${p.name}`, act('Delete', () => { forgetPrompt(p.name); paintPrompts(); }, '.danger'), p.text, h('span.tk-note.set-clip', p.text.replace(/\s+/g, ' ').slice(0, 40))))
        : [h('p.tk-empty', 'Nothing saved yet.')]));
    };
    const pName = h('input.tk-input', { type: 'text', placeholder: 'name, e.g. summary', spellcheck: false, 'aria-label': 'Command name' });
    const pText = h('textarea.tk-input', { rows: 3, placeholder: 'The text it types into the chat box…', 'aria-label': 'Prompt text' });
    section('memory', 'Saved prompts', promptList,
      h('div.set-form', { 'data-find': 'new prompt save' }, pName, pText, h('div', act('Save prompt', () => {
        const n = savePrompt(pName.value, pText.value);
        if (!n) return toast('Give it a name and some text.');
        pName.value = ''; pText.value = ''; paintPrompts(); toast(`Saved. Type /${n} in a board chat box.`);
      })), h('p.set-fine', 'Type / in the chat box to use them. You can also save any of your thoughts from its … menu.')));
    paintPrompts();

    const price = prices();
    section('memory', 'Cost',
      row('Input price', num(price.in, v => setPrices({ ...prices(), in: v }), { min: 0, step: 'any', 'aria-label': 'Input price' }), 'US dollars per million tokens sent. Leave at 0 for a local model: replies then show only a token count.'),
      row('Output price', num(price.out, v => setPrices({ ...prices(), out: v }), { min: 0, step: 'any', 'aria-label': 'Output price' }), 'US dollars per million tokens the model writes. Each reply shows its tokens and, once prices are set, a cost estimate.'));

    if (!local) panes.computer.append(h('p.tk-empty', 'Vault, model, defaults, quick chat, modules and logs live in the desktop app. Open it and visit its Settings.'));
  }

  // ---------- the page ----------
  const find = h('input.tk-input', { placeholder: isPhone() ? 'Find' : 'Find a setting', 'aria-label': 'Find a setting', autocomplete: 'off', spellcheck: false });
  const tabBtns = tabs.map(([id, label]) => h('button.set-tab', { type: 'button', 'data-tab': id, on: { click: () => { tab = id; find.value = q = ''; history.replaceState(null, '', `#/settings/${id}`); paint(); arrive(page); } } }, h('span.set-pic', { html: icon(TAB_ICONS[id], 14) }), BARE.includes(id) ? null : label));
  // the gear and the prompt say it alone (user)
  for (const [i, [id, label]] of tabs.entries()) if (BARE.includes(id)) { tabBtns[i].classList.add('bare'); tabBtns[i].title = label; tabBtns[i].setAttribute('aria-label', label); }
  const none = h('p.tk-empty', 'No setting matches.');
  const head = screenHead('Settings', find);
  head.firstChild.replaceWith(h('button.gh-back', { type: 'button', title: 'Back to Home', 'aria-label': 'Back to Home', html: icon('chevron-left', 14), on: { click: () => { location.hash = '#/'; } } }));
  const page = h('div.screen.tk-page.set-page', head, h('div.tk-col',
    h('nav.set-tabs.gm-a', { 'aria-label': 'Sections', style: '--n:1' }, tabBtns),
    ...Object.values(panes), none));
  arrive(page);
  root.append(page);
  document.title = 'Settings — Benchroom';

  // A tab shows one pane. A search shows every pane, cut down to the rows and sections that match.
  function paint() {
    for (const b of tabBtns) { const on = !q && b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    let found = 0;
    for (const [id, pane] of Object.entries(panes)) {
      let inPane = 0;
      for (const sec of pane.querySelectorAll(':scope > section')) {
        const whole = !q || sec.querySelector('.tk-title').textContent.toLowerCase().includes(q) || (sec.dataset.find || '').includes(q);
        let n = 0;
        for (const item of sec.querySelectorAll('[data-find]')) { const hit = whole || item.dataset.find.includes(q); item.hidden = !hit; if (hit) n++; }
        sec.hidden = !(whole || n);
        if (!sec.hidden) inPane++;
      }
      pane.hidden = q ? !inPane : id !== tab;
      if (q) found += inPane;
    }
    none.hidden = !q || !!found;
    if (!written && boxes.length && !panes.instructions.hidden) { written = true; boxes.forEach(b => fill(...b)); }
  }
  find.addEventListener('input', () => { q = find.value.trim().toLowerCase(); paint(); });
  paint();

  // ---------- local server settings ----------
  if (local) await localSections();
  if (!gone) paint();
  return () => { gone = true; writers.forEach(w => w?.destroy()); model?.destroy(); offStatus?.(); };

  async function localSections() {
    let s, status, modules;
    try { [s, status, modules] = [await host.refreshSettings(), await host.refreshStatus(), await api('/api/modules')]; }
    catch (e) { panes.computer?.append(h('p.set-error', `Couldn’t read the local app’s settings: ${e.message}`)); return; }
    if (gone) return;

    const save = async (patch, msg = 'Saved') => {
      try { const r = await api('/api/settings', { method: 'PATCH', body: patch }); host.state.settings = r.settings; toast(r.restart ? 'Saved. Restart Benchroom to use the new vault folder.' : msg); return r; }
      catch (e) { toast(`Couldn’t save: ${e.message}`); throw e; }
    };

    if (!phone) {
      model = modelSection(host);
      panes.ai.append(model.el);
      const m = status?.model || {};
      const models = (m.available?.length ? [...m.available] : [s.lmStudio.model]).filter(Boolean);
      if (s.lmStudio.model && !models.includes(s.lmStudio.model)) models.unshift(s.lmStudio.model);
      const picker = dropdown({ className: '.tk-input', value: s.lmStudio.model, onChange: v => save({ lmStudio: { model: v } }, 'Model saved'),
        options: [{ value: '', label: 'Whatever LM Studio has loaded' },
          ...models.map(id => ({ value: id, label: id + (id === s.lmStudio.model && m.missing ? ' (not found in LM Studio)' : '') }))] });
      section('ai', 'Connection',
        row('LM Studio address', text(s.lmStudio.baseUrl, v => save({ lmStudio: { baseUrl: v } })), 'Only 127.0.0.1 addresses are used; nothing else is ever contacted.'),
        row('Model for replies', picker, m.state === 'offline' ? 'LM Studio is offline, so the list of models can’t be read.' : m.missing ? 'The configured model isn’t in LM Studio. Pick one from the list.' : `State: ${m.state || 'unknown'}`),
        row('Max concurrent requests', num(s.lmStudio.maxConcurrent, v => save({ lmStudio: { maxConcurrent: v } }), { min: 1, max: 8 })),
        row('Retry attempts', num(s.retry.maxAttempts, v => save({ retry: { maxAttempts: v } }), { min: 1, max: 10 }), `Waits between attempts: ${s.retry.backoffMs.map(x => x / 1000 + ' s').join(', ')}`),
        row('First-token timeout', time(s.timeouts.firstTokenMs / 1000, v => save({ timeouts: { firstTokenMs: v * 1000 } }), 'First-token timeout', 5)),
        row('Total timeout', time(s.timeouts.totalMs / 1000, v => save({ timeouts: { totalMs: v * 1000 } }), 'Total timeout', 10)),
        row('Context token limit', num(s.contextTokenLimit, v => save({ contextTokenLimit: v }), { min: 512, step: 512, placeholder: m.contextLength ? `${m.contextLength}` : 'Not set' }),
          m.contextLength ? `LM Studio reports ${m.contextLength} for the loaded model. Leave empty to use that.` : 'Set this to the context length the model is loaded with in LM Studio. It isn’t guessed.'));
      section('ai', 'Replies',
        row('Creativity', pick(s.defaults.temperature, v => save({ defaults: { temperature: v } }), 'Creativity', [['Steady', 0.3], ['Balanced', 0.7], ['Imaginative', 1.1]], { min: 0, max: 2, step: 0.05 }), 'Steady keeps to what is likely. Imaginative takes more chances with its words and ideas.'),
        row('Reply length', pick(s.defaults.maxTokens, v => save({ defaults: { maxTokens: v } }), 'Reply length', [['Short', 300], ['Medium', 800], ['Long', 2000]], { min: 16, step: 50 }), 'The most a reply can run to: Short is 300 tokens, Medium 800, Long 2000. The box takes any number of your own.'),
        row('Thinking', toggle(s.defaults.thinking, v => save({ defaults: { thinking: v } }), 'Thinking'), 'Off sends reasoning_effort "none". On lets the model reason first: deeper, much slower on this PC.'));
      if (host.has('quick-chat')) {
        const hk = status?.hotkey;
        section('ai', 'Quick chat', row('Hotkey', text(s.quickChatHotkey, v => save({ quickChatHotkey: v }, 'Hotkey saved')),
          status?.platform !== 'win32' ? 'The global hotkey works on Windows only.' : hk?.state === 'error' ? hk.error : hk?.state === 'ready' ? `${hk.hotkey} is active.` : 'Like Ctrl+Alt+Space.'));
      }
    }
    if (!panes.computer) return;

    section('computer', 'Vault',
      row('Folder', text(s.vaultPath, v => save({ vaultPath: v }), { 'aria-label': 'Vault folder' }), 'Where the local AI relay and older modules keep files. Changing it takes effect after a restart; existing files are not moved.'),
      row('Open the folder', act('Open folder', () => api('/api/open-folder', { method: 'POST', body: { which: 'vault' } }))),
      row('Back up', act('Back up now', async e => {
        const b = e.currentTarget; b.disabled = true; b.textContent = 'Backing up…';
        try { const r = await api('/api/backup', { method: 'POST' }); toast(`Backup saved: ${r.file}`); } catch (err) { toast(err.message, null, 'failure'); }
        b.disabled = false; b.textContent = 'Back up now';
      }), `Daily backups in backups/, last ${s.backups?.keep ?? 14} kept.`));

    // Sections that modules add. They get the same helpers the screen uses.
    for (const sec of host.settingsSections) {
      const body = h('div.tk-sec');
      section('computer', sec.title, body);
      try { await sec.render(body, { settings: s, save, field: row, toggle, num, text }); } catch (e) { body.append(h('p.set-error', e.message)); }
    }

    section('computer', 'Modules', ...modules.map(mod => {
      const sw = toggle(mod.state === 'running' || mod.state === 'error', async v => {
        sw.disabled = true;
        try { await api(`/api/modules/${mod.id}`, { method: 'POST', body: { enabled: v } }); }
        catch (e) { toast(e.message, null, 'failure'); sw.disabled = false; }
      }, mod.name);
      sw.disabled = mod.state === 'error' && !mod.version;
      const problem = mod.error || (mod.webError ? `Screen: ${mod.webError}` : '');
      const about = [mod.description, mod.reason, `${mod.id}${mod.version ? ' · ' + mod.version : ''}`].filter(Boolean).join(' ');
      return row(mod.name, sw, about, h('span.tk-note' + (problem ? '.set-bad' : ''), problem || mod.state));
    }), h('p.set-fine', 'Core (always on): board, storage, gateway, pipeline, telemetry.'));

    section('computer', 'Logs',
      row('Keep logs for (days)', num(s.logs.retentionDays, v => save({ logs: { retentionDays: v } }), { min: 1 })),
      row('Log files', act('Open logs folder', () => api('/api/open-folder', { method: 'POST', body: { which: 'logs' } }))));
  }
}

// The tools that float over a screen (canvas: title, mode, frame, fit, graph, Inspector). The logo menu and the
// window buttons live in the shell bar (chrome.js), so a screen with nothing to add gets an empty bar.
export function topbar(host, ...extra) {
  return h('header.topbar', ...extra.filter(Boolean));
}
