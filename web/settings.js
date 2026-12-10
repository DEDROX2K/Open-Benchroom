// Settings: Vault, Model, Defaults, Quick chat, Sound, Modules, Logs, Theme.
// Sections that belong to a module only appear while that module is on.
import { api, h, icon, toast } from './ui.js';

export async function renderSettings(root, host) {
  const s = await host.refreshSettings();
  const status = await host.refreshStatus();
  const modules = await api('/api/modules');
  const page = h('div.settings');
  const screen = h('div.screen', topbar(host), page);
  root.append(screen);
  page.append(h('h1', 'Settings'));

  const save = async (patch, msg = 'Saved') => {
    try { const r = await api('/api/settings', { method: 'PATCH', body: patch }); host.state.settings = r.settings; toast(r.restart ? 'Saved. Restart Open Benchroom to use the new vault folder.' : msg); return r; }
    catch (e) { toast(`Couldn’t save: ${e.message}`); throw e; }
  };
  const field = (label, input, help) => h('div.frow', h('label', label), input, help ? h('div.help', help) : null);
  const num = (val, on, attrs = {}) => h('input.field', { type: 'number', value: val ?? '', ...attrs, on: { change: e => on(e.target.value === '' ? null : Number(e.target.value)) } });
  const text = (val, on, attrs = {}) => h('input.field', { type: 'text', value: val ?? '', ...attrs, on: { change: e => on(e.target.value) } });
  const toggle = (val, on) => h('label.switch', h('input', { type: 'checkbox', checked: !!val, on: { change: e => on(e.target.checked) } }), h('i'));

  // Vault
  page.append(h('section.sset', h('h2', 'Vault'),
    field('Folder', text(s.vaultPath, v => save({ vaultPath: v })), 'Where everything you make is kept. Changing it takes effect after a restart; existing files are not moved.'),
    h('div.row', { style: { marginLeft: '212px' } },
      h('button.btn.sm', { on: { click: () => api('/api/open-folder', { method: 'POST', body: { which: 'vault' } }) } }, 'Open folder'),
      h('button.btn.sm', { on: { click: async e => {
        e.target.disabled = true; e.target.textContent = 'Backing up…';
        try { const r = await api('/api/backup', { method: 'POST' }); toast(`Backup saved: ${r.file}`); } catch (err) { toast(err.message); }
        e.target.disabled = false; e.target.textContent = 'Back up now';
      } } }, 'Back up now'),
      h('span.faint', { style: { fontSize: '12px' } }, `Daily backups in backups/, last ${s.backups?.keep ?? 14} kept.`))));

  // Model
  const m = status?.model || {};
  const models = (m.available?.length ? m.available : [s.lmStudio.model]).filter(Boolean);
  if (s.lmStudio.model && !models.includes(s.lmStudio.model)) models.unshift(s.lmStudio.model);
  const picker = h('select.field', { on: { change: e => save({ lmStudio: { model: e.target.value } }, 'Model saved') } },
    models.map(id => h('option', { value: id, selected: id === s.lmStudio.model }, id + (id === s.lmStudio.model && m.missing ? ' (not found in LM Studio)' : ''))));
  page.append(h('section.sset', h('h2', 'Model'),
    field('LM Studio address', text(s.lmStudio.baseUrl, v => save({ lmStudio: { baseUrl: v } })), 'Only 127.0.0.1 addresses are used; nothing else is ever contacted.'),
    field('Model', picker, m.state === 'offline' ? 'LM Studio is offline, so the list of models can’t be read.' : m.missing ? 'The configured model isn’t in LM Studio. Pick one from the list.' : `State: ${m.state || 'unknown'}`),
    field('Max concurrent requests', num(s.lmStudio.maxConcurrent, v => save({ lmStudio: { maxConcurrent: v } }), { min: 1, max: 8 })),
    field('Retry attempts', num(s.retry.maxAttempts, v => save({ retry: { maxAttempts: v } }), { min: 1, max: 10 }), `Waits between attempts: ${s.retry.backoffMs.map(x => x / 1000 + ' s').join(', ')}`),
    field('First-token timeout (s)', num(s.timeouts.firstTokenMs / 1000, v => save({ timeouts: { firstTokenMs: v * 1000 } }), { min: 5 })),
    field('Total timeout (s)', num(s.timeouts.totalMs / 1000, v => save({ timeouts: { totalMs: v * 1000 } }), { min: 10 })),
    field('Context token limit', num(s.contextTokenLimit, v => save({ contextTokenLimit: v }), { min: 512, step: 512, placeholder: m.contextLength ? `LM Studio says ${m.contextLength}` : 'Not set' }),
      m.contextLength ? `LM Studio reports ${m.contextLength} for the loaded model. Leave empty to use that.` : 'Set this to the context length the model is loaded with in LM Studio. It isn’t guessed.')));

  // Defaults
  page.append(h('section.sset', h('h2', 'Defaults'),
    field('Temperature', num(s.defaults.temperature, v => save({ defaults: { temperature: v } }), { min: 0, max: 2, step: 0.05 })),
    field('Max tokens', num(s.defaults.maxTokens, v => save({ defaults: { maxTokens: v } }), { min: 16, step: 50 })),
    field('Thinking', toggle(s.defaults.thinking, v => save({ defaults: { thinking: v } })), 'Off sends reasoning_effort "none". On lets the model reason first: deeper, much slower on this PC.')));

  // Quick chat
  if (host.has('quick-chat')) {
    const hk = status?.hotkey;
    page.append(h('section.sset', h('h2', 'Quick chat'),
      field('Hotkey', text(s.quickChatHotkey, v => save({ quickChatHotkey: v }, 'Hotkey saved')),
        status?.platform !== 'win32' ? 'The global hotkey works on Windows only.' : hk?.state === 'error' ? hk.error : hk?.state === 'ready' ? `${hk.hotkey} is active.` : 'Like Ctrl+Alt+Space.')));
  }

  // Sound (the sound module adds its own controls here)
  for (const sec of host.settingsSections) {
    const el = h('section.sset', h('h2', sec.title));
    page.append(el);
    try { await sec.render(el, { settings: s, save, field, toggle, num, text }); } catch (e) { el.append(h('div.me', e.message)); }
  }

  // Modules
  const modSec = h('section.sset', h('h2', 'Modules'));
  for (const mod of modules) {
    const on = mod.state === 'running';
    const sw = h('input', { type: 'checkbox', checked: on || mod.state === 'error', disabled: mod.state === 'error' && !mod.version });
    sw.onchange = async () => {
      sw.disabled = true;
      try { await api(`/api/modules/${mod.id}`, { method: 'POST', body: { enabled: sw.checked } }); }
      catch (e) { toast(e.message); sw.disabled = false; }
    };
    modSec.append(h('div.mod',
      h('label.switch', sw, h('i')),
      h('div.mi',
        h('div.mn', mod.name, h('span.ms', `  ${mod.id}${mod.version ? ' · ' + mod.version : ''} · ${mod.state}`)),
        mod.description ? h('div.md', mod.description) : null,
        mod.reason ? h('div.ms', mod.reason) : null,
        mod.error ? h('div.me', mod.error) : null,
        mod.webError ? h('div.me', `Screen: ${mod.webError}`) : null)));
  }
  modSec.append(h('div.ms', { style: { marginTop: '8px' } }, 'Core (always on): canvas, storage, gateway, pipeline, telemetry.'));
  page.append(modSec);

  // Logs
  page.append(h('section.sset', h('h2', 'Logs'),
    field('Keep logs for (days)', num(s.logs.retentionDays, v => save({ logs: { retentionDays: v } }), { min: 1 })),
    h('div.row', { style: { marginLeft: '212px' } }, h('button.btn.sm', { on: { click: () => api('/api/open-folder', { method: 'POST', body: { which: 'logs' } }) } }, 'Open logs folder'))));

  // Theme
  if (host.has('themes')) {
    page.append(h('section.sset', h('h2', 'Theme'),
      field('Theme', h('select.field', { on: { change: async e => { await save({ theme: e.target.value }); host.emit('theme', e.target.value); } } },
        h('option', { value: 'light', selected: s.theme !== 'dark' }, 'Light (Open Benchroom)'),
        h('option', { value: 'dark', selected: s.theme === 'dark' }, 'Dark')))));
  }
}

export function topbar(host, ...extra) {
  return h('header.topbar',
    h('button.icon-btn', { title: 'Home', 'aria-label': 'Home', html: icon('back'), on: { click: () => host.navigate('#/') } }),
    h('button.brand', { title: 'Home', on: { click: () => host.navigate('#/') } }, h('span', 'Open'), h('span', 'Benchroom')),
    ...extra);
}
