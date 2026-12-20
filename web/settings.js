// Settings: one OPTIONS-style window per section. Account and AI (the relay) always show; Vault, Model, Defaults,
// Quick chat, module sections, Modules and Logs need the local server and show an OFFLINE stamp without it.
import { api, h, toast, dropdown } from './ui.js';
import * as auth from './auth.js';
import { isPhone } from './device.js';
import { relay, relayAddress, setRelayAddress, probeRelay } from './relay.js';
import { ACCENTS, look, setLook } from './look.js';
import { remindersOn, setReminders } from './notify.js';
import { briefingAuto, setBriefingAuto } from './briefing.js';
import { soundOn, setSound, soundVolume, setVolume, play } from './sound.js';
import { prices, setPrices, prompts, savePrompt, forgetPrompt, memoryOn, setMemoryOn, memoryFile, forgetMemoryCache } from './prefs.js';

export async function renderSettings(root, host) {
  const local = !host.state.serverless;
  const page = h('div.settings');
  const longest = Math.max(0, ...[...page.querySelectorAll('.set-row > label, .set-body .frow > label')].map(x => x.textContent.length));
  page.style.setProperty('--lblw', Math.min(280, Math.max(140, Math.round(longest * 8.2 + 8))) + 'px');
  root.append(h('div.screen', topbar(host), page));
  document.title = 'Settings — Open Benchroom';

  const win = (title, ...kids) => h('section.win.set-win', h('span.win-tab', title), h('div.set-body', ...kids));
  const row = (label, control, help) => h('div.set-row', h('label', label), h('div.set-ctl', control), help ? h('div.set-help', help) : null);
  const toggle = (val, on) => {
    const b = h('button.tg', { type: 'button', role: 'switch' });
    const paint = v => { b.setAttribute('aria-checked', String(!!v)); b.textContent = v ? 'On' : 'Off'; };
    paint(val);
    b.addEventListener('click', () => { const v = b.getAttribute('aria-checked') !== 'true'; paint(v); on(v); });
    return b;
  };
  const num = (val, on, attrs = {}) => h('input.field', { type: 'number', value: val ?? '', ...attrs, on: { change: e => on(e.target.value === '' ? null : Number(e.target.value)) } });
  const text = (val, on, attrs = {}) => h('input.field', { type: 'text', value: val ?? '', ...attrs, on: { change: e => on(e.target.value) } });
  const btn = (label, run, cls = '') => h(`button.btn.sm${cls}`, { on: { click: run } }, label);

  // ---------- Account (always) ----------
  const me = auth.getProfile();
  page.append(h('div.poster.set-poster', h('div', 'Settings'), h('div.poster-line', 'Account, AI, look and sound')));
  page.append(win('Account',
    row('Signed in as', h('span.set-val', me?.email || me?.name || 'Google account'), 'Your files live in this Google account’s hidden app folder on Drive. Nothing else is stored online.'),
    row('Session', btn('Sign out', () => auth.signOut()))));

  // ---------- AI ----------
  const aiState = h('span.stamp.dim', '…');
  const paintAi = () => {
    const on = local ? true : !!host.state.relay;
    aiState.className = `stamp ${on ? 'solid' : 'hot'}`;
    aiState.textContent = local ? 'Local app' : on ? 'Relay found' : 'Relay not found';
  };
  const aiRows = [];
  if (local) aiRows.push(row('Model screen', btn('Open', () => host.navigate('#/model')), 'Start LM Studio, load or unload the model and watch it happen.'));
  else {
    const addr = h('input.field', { type: 'text', value: relayAddress(), spellcheck: false, 'aria-label': 'Relay address' });
    aiRows.push(
      row('Status', aiState),
      row('Relay address', addr, 'The Open Benchroom desktop app on this computer, which talks to LM Studio. Default is http://localhost:3000.'),
      row('', h('div.row', btn('Save and look again', async e => {
        const b = e.currentTarget; b.disabled = true;
        setRelayAddress(addr.value.trim().replace(/\/+$/, '') || '');
        const st = await probeRelay(2500);
        host.state.relay = !!st; if (st) { host.state.status = st; host.emit('status', st); }
        host.emit('relay', !!st); paintAi(); b.disabled = false;
        toast(st ? 'Found the app. AI is on.' : 'Couldn’t reach the app at that address.');
      }))));
  }
  if (!isPhone()) page.append(win('AI', ...aiRows));
  paintAi();

  // ---------- Look and sound ----------
  const swatches = h('div.row');
  const paintSwatches = () => swatches.replaceChildren(...ACCENTS.map(a => h('button.look-swatch' + (look().accent === a.id ? '.on' : ''), { type: 'button', title: a.name, 'aria-label': a.name, style: { background: a.color }, on: { click: () => { setLook({ accent: a.id }); paintSwatches(); } } })));
  paintSwatches();
  const vol = h('input', { type: 'range', min: 0, max: 100, value: Math.round(soundVolume() * 100), 'aria-label': 'Volume', on: { input: e => setVolume(e.target.value / 100), change: () => play('select') } });
  page.append(win('Look and sound',
    row('Accent colour', swatches, 'The bright colour used for selections and stamps.'),
    row('Startup screen', toggle(look().boot, v => setLook({ boot: v })), 'A short typed boot sequence, once each time you open the app. Any key skips it.'),
    row('Summary on Home', toggle(briefingAuto(), v => setBriefingAuto(v)), 'Writes the AI summary by itself when Home opens (it needs the model). Off: press Summarise my day when you want it.'),
    row('Sound effects', toggle(soundOn(), v => setSound(v)), 'Key clicks, button presses and menu blips, made live by ruido. On by default; you can also switch it at the bottom of the left panel.'),
    row('Volume', vol)));
  const numField = (key, min, max) => h('input.field', { type: 'number', min, max, step: 20, value: look()[key], style: { width: '96px' }, on: { change: e => { const v = Math.max(min, Math.min(max, Number(e.target.value) || look()[key])); e.target.value = v; setLook({ [key]: v }); } } });
  page.append(win('Sizes',
    row('Widest tab', numField('tabMax', 120, 480), 'Tabs are as wide as their title, up to this many pixels.'),
    row('Widest task name', numField('nameMax', 240, 900), 'The Name column in Tasks grows with the text, up to this many pixels.')));
  page.append(win('Reminders',
    row('Desktop reminders', toggle(remindersOn(), async v => { const ok = await setReminders(v); if (v && !ok) { toast('Notifications are blocked for this site. Allow them in the browser, then try again.'); setTimeout(() => location.reload(), 1800); } }), 'Once a day, a notification lists tasks that are overdue or due today. The bell in the top bar always shows them.')));

  // ---------- Memory, prompts and cost (kept in this browser / your Drive; work with or without the local app) ----------
  const price = prices();
  if (!isPhone()) page.append(win('Memory',
    row('Use memory', toggle(memoryOn(), v => setMemoryOn(v)), 'Sends your memory file to the model with every message, so it always knows what you tell it to.'),
    row('Memory file', btn('Open it', async () => {
      try { const f = await memoryFile(true); forgetMemoryCache(); host.navigate(`#/page/${encodeURIComponent(f.id)}`); }
      catch (e) { toast(`Couldn’t open the memory file: ${e.message}`); }
    }), 'A normal page called Memory in your files. Write things like who you are, your projects and how you like answers. Keep it short: only the first 6000 characters are sent.')));

  const promptList = h('div.set-list');
  const paintPrompts = () => {
    const ps = prompts();
    promptList.replaceChildren(...(ps.length ? ps.map(p => h('div.set-row',
      h('label', `/${p.name}`), h('div.set-ctl', h('span.set-val', p.text.replace(/\s+/g, ' ').slice(0, 70)), btn('Delete', () => { forgetPrompt(p.name); paintPrompts(); }, '.danger'))))
      : [h('div.set-help', 'Nothing saved yet.')]));
  };
  const pName = h('input.field', { type: 'text', placeholder: 'name, e.g. summary', spellcheck: false, 'aria-label': 'Command name' });
  const pText = h('textarea.field', { rows: 3, placeholder: 'The text it types into the chat box…', 'aria-label': 'Prompt text' });
  if (!isPhone()) page.append(win('Saved prompts', promptList,
    row('New', h('div.stack', pName, pText, btn('Save prompt', () => {
      const n = savePrompt(pName.value, pText.value);
      if (!n) return toast('Give it a name and some text.');
      pName.value = ''; pText.value = ''; paintPrompts(); toast(`Saved. Type /${n} in a board chat box.`);
    })), 'Type / in the chat box to use them. You can also save any of your thoughts from its … menu.')));
  paintPrompts();

  if (!isPhone()) page.append(win('Cost',
    row('Input price', num(price.in, v => setPrices({ ...prices(), in: v }), { min: 0, step: 'any' }), 'US dollars per million tokens sent. Leave at 0 for a local model: replies then show only a token count.'),
    row('Output price', num(price.out, v => setPrices({ ...prices(), out: v }), { min: 0, step: 'any' }), 'US dollars per million tokens the model writes. Each reply shows its tokens and, once prices are set, a cost estimate.')));

  if (!local) {
    page.append(win('This computer', h('div.set-off', h('span.stamp.hot', 'Offline'),
      h('span', 'Vault, model, defaults, quick chat, modules and logs live in the desktop app. Open it and visit its Settings.'))));
    return;
  }

  // ---------- local server settings ----------
  let s, status, modules;
  try { [s, status, modules] = [await host.refreshSettings(), await host.refreshStatus(), await api('/api/modules')]; }
  catch (e) { page.append(win('Local app', h('div.set-off', h('span.stamp.hot', 'Error'), h('span', e.message)))); return; }

  const save = async (patch, msg = 'Saved') => {
    try { const r = await api('/api/settings', { method: 'PATCH', body: patch }); host.state.settings = r.settings; toast(r.restart ? 'Saved. Restart Open Benchroom to use the new vault folder.' : msg); return r; }
    catch (e) { toast(`Couldn’t save: ${e.message}`); throw e; }
  };

  page.append(win('Vault',
    row('Folder', text(s.vaultPath, v => save({ vaultPath: v })), 'Where the local AI relay and older modules keep files. Changing it takes effect after a restart; existing files are not moved.'),
    row('', h('div.row', btn('Open folder', () => api('/api/open-folder', { method: 'POST', body: { which: 'vault' } })),
      btn('Back up now', async e => {
        const b = e.currentTarget; b.disabled = true; b.textContent = 'Backing up…';
        try { const r = await api('/api/backup', { method: 'POST' }); toast(`Backup saved: ${r.file}`); } catch (err) { toast(err.message); }
        b.disabled = false; b.textContent = 'Back up now';
      })), `Daily backups in backups/, last ${s.backups?.keep ?? 14} kept.`)));

  const m = status?.model || {};
  const models = (m.available?.length ? m.available : [s.lmStudio.model]).filter(Boolean);
  if (s.lmStudio.model && !models.includes(s.lmStudio.model)) models.unshift(s.lmStudio.model);
  const picker = dropdown({ className: '.field', value: s.lmStudio.model, onChange: v => save({ lmStudio: { model: v } }, 'Model saved'),
    options: models.map(id => ({ value: id, label: id + (id === s.lmStudio.model && m.missing ? ' (not found in LM Studio)' : '') })) });
  page.append(win('Model',
    row('LM Studio address', text(s.lmStudio.baseUrl, v => save({ lmStudio: { baseUrl: v } })), 'Only 127.0.0.1 addresses are used; nothing else is ever contacted.'),
    row('Model', picker, m.state === 'offline' ? 'LM Studio is offline, so the list of models can’t be read.' : m.missing ? 'The configured model isn’t in LM Studio. Pick one from the list.' : `State: ${m.state || 'unknown'}`),
    row('Max concurrent requests', num(s.lmStudio.maxConcurrent, v => save({ lmStudio: { maxConcurrent: v } }), { min: 1, max: 8 })),
    row('Retry attempts', num(s.retry.maxAttempts, v => save({ retry: { maxAttempts: v } }), { min: 1, max: 10 }), `Waits between attempts: ${s.retry.backoffMs.map(x => x / 1000 + ' s').join(', ')}`),
    row('First-token timeout (s)', num(s.timeouts.firstTokenMs / 1000, v => save({ timeouts: { firstTokenMs: v * 1000 } }), { min: 5 })),
    row('Total timeout (s)', num(s.timeouts.totalMs / 1000, v => save({ timeouts: { totalMs: v * 1000 } }), { min: 10 })),
    row('Context token limit', num(s.contextTokenLimit, v => save({ contextTokenLimit: v }), { min: 512, step: 512, placeholder: m.contextLength ? `LM Studio says ${m.contextLength}` : 'Not set' }),
      m.contextLength ? `LM Studio reports ${m.contextLength} for the loaded model. Leave empty to use that.` : 'Set this to the context length the model is loaded with in LM Studio. It isn’t guessed.')));

  page.append(win('Defaults',
    row('Temperature', num(s.defaults.temperature, v => save({ defaults: { temperature: v } }), { min: 0, max: 2, step: 0.05 })),
    row('Max tokens', num(s.defaults.maxTokens, v => save({ defaults: { maxTokens: v } }), { min: 16, step: 50 })),
    row('Thinking', toggle(s.defaults.thinking, v => save({ defaults: { thinking: v } })), 'Off sends reasoning_effort "none". On lets the model reason first: deeper, much slower on this PC.')));

  if (host.has('quick-chat')) {
    const hk = status?.hotkey;
    page.append(win('Quick chat', row('Hotkey', text(s.quickChatHotkey, v => save({ quickChatHotkey: v }, 'Hotkey saved')),
      status?.platform !== 'win32' ? 'The global hotkey works on Windows only.' : hk?.state === 'error' ? hk.error : hk?.state === 'ready' ? `${hk.hotkey} is active.` : 'Like Ctrl+Alt+Space.')));
  }

  // Sections that modules add (sound and so on). They get the same helpers the old screen gave them.
  const legacyField = (label, input, help) => row(label, input, help);
  for (const sec of host.settingsSections) {
    const body = h('div.set-body');
    page.append(h('section.win.set-win', h('span.win-tab', sec.title), body));
    try { await sec.render(body, { settings: s, save, field: legacyField, toggle, num, text }); } catch (e) { body.append(h('div.set-off', e.message)); }
  }

  const modBody = h('div.set-body');
  for (const mod of modules) {
    const on = mod.state === 'running';
    const sw = toggle(on || mod.state === 'error', async v => {
      sw.disabled = true;
      try { await api(`/api/modules/${mod.id}`, { method: 'POST', body: { enabled: v } }); }
      catch (e) { toast(e.message); sw.disabled = false; }
    });
    sw.disabled = mod.state === 'error' && !mod.version;
    modBody.append(h('div.mod', sw, h('div.mi',
      h('div.mn', mod.name, h('span.mod-meta', ` ${mod.id}${mod.version ? ' · ' + mod.version : ''} · ${mod.state}`)),
      mod.description ? h('div.md', mod.description) : null, mod.reason ? h('div.mod-meta', mod.reason) : null,
      mod.error ? h('div.me', mod.error) : null, mod.webError ? h('div.me', `Screen: ${mod.webError}`) : null)));
  }
  modBody.append(h('div.set-help', 'Core (always on): board, storage, gateway, pipeline, telemetry.'));
  page.append(h('section.win.set-win', h('span.win-tab', 'Modules'), modBody));

  page.append(win('Logs',
    row('Keep logs for (days)', num(s.logs.retentionDays, v => save({ logs: { retentionDays: v } }), { min: 1 })),
    row('', btn('Open logs folder', () => api('/api/open-folder', { method: 'POST', body: { which: 'logs' } })))));
}

// The tools that float over a screen (canvas: title, mode, frame, fit, graph, Inspector). The logo menu and the
// window buttons live in the shell bar (chrome.js), so a screen with nothing to add gets an empty bar.
export function topbar(host, ...extra) {
  return h('header.topbar', ...extra.filter(Boolean));
}
