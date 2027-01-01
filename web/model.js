// The model, as one section of Settings (#/settings/ai): nothing loaded, loading, running, unloading (the screen is
// model-load.js). The job runs on the server (server/core/modelStarter.js), so leaving doesn't stop it.
// What is real here: the model's name and size, its state, lms's percentage and lines, the context length, the
// computer's memory. The steps, layers, trays, memory split and first words are for the fun of it (user, 2027-01-01:
// it is a game, and they carry no label).
import { api, h, toast, dropdown, icon } from './ui.js';
import { modelLoad } from './model-load.js';
import { BLEEPS } from './bleeps.js';
import { play } from './sound.js';

const LAYERS = 36, ON_CARD = 24, BEAT = 80;
const secs = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`; };
const WORD = { loading: 'Loading', running: 'Running', unloading: 'Unloading', empty: 'Nothing loaded' };

/** Builds the section. Returns { el, destroy }. */
export function modelSection(host) {
  let job = null, status = host.state.status?.model, models = [], memory = null, listed = false;
  // `moved` walks towards where the job says it is, a square a beat, so loading and unloading are seen happening
  let moved = null, was = '';
  const picker = dropdown({ title: 'Models downloaded in LM Studio', placeholder: 'No model', className: '.tk-input', onChange: () => paint() });

  const act = async (path, body) => {
    try {
      const r = await api(path, { method: 'POST', ...(body ? { body } : {}) });
      if (r.job) job = r.job;
      if (r.error) toast(r.error);
      paint();
    } catch (e) { toast(e.message); }
  };
  const load = () => {
    const key = picker.value;
    if (key && host.state.settings?.lmStudio) host.state.settings.lmStudio.model = key;
    act('/api/model/start', { model: key });
  };
  const unload = () => act('/api/model/unload');
  const view = modelLoad();

  const btn = (label, run, cls = '', title) => h(`button.btn.sm${cls}`, { type: 'button', title, on: { click: run } }, label);
  const unloadBtn = btn('Unload model', unload, '', 'Free the memory the model uses (lms unload --all)');
  const checkBtn = h('button.icon-btn', { type: 'button', title: 'Check again', 'aria-label': 'Check again', html: icon('refresh', 14), on: { click: async () => { await api('/api/model/refresh', { method: 'POST' }).catch(() => {}); host.refreshStatus(); } } });
  // the one model the app can fetch for you, offered until LM Studio has it
  const getBtn = btn('Download Gemma 4 E4B (5 GB)', () => act('/api/model/download'), '.primary', 'LM Studio downloads it from Hugging Face. Its safety refusals have been removed.');
  getBtn.hidden = true;
  const have = () => models.some(m => /gemma-4-e4b-it-obliterated/i.test(m.key));

  const err = h('p.set-error', { hidden: true }), found = h('p.set-fine'), uses = h('p.set-fine');
  const el = h('section.tk-sec.ms-sec', { 'data-find': 'model lm studio load unload' },
    h('div.tk-bar', h('h2.tk-title', 'Model'), h('div.tk-long', picker, getBtn, unloadBtn, checkBtn)),
    view.el, err, found, uses);

  function paint() {
    const m = host.state.status?.model || status || {};
    const st = m.state || 'unknown';
    const running = job?.state === 'running', kind = running ? job.kind || 'load' : '';
    const picked = picker.value, other = st === 'loaded' && picked && m.model && picked !== m.model;
    const key = (running && job.kind !== 'download' ? job.model : null) || (st === 'loaded' || st === 'loading' ? m.model : picked) || picked || m.model || '';
    const info = models.find(x => x.key === key);

    // where the squares are heading, and what that is called
    const coming = running && kind === 'load' || !running && st === 'loading';
    const done = running && kind === 'download' ? job.progress || 0
      // lms says how far it is; while it says nothing, creep on so there is something to watch
      : coming ? Math.max(job?.progress || 0, Math.min(85, running ? (Date.now() - job.startedAt) / 400 : 30)) : 0;
    const goal = coming ? Math.round(done / 100 * LAYERS) : st === 'loaded' && !running ? LAYERS : 0;
    moved = moved === null ? goal : moved + Math.sign(goal - moved);
    const draining = !coming && moved > goal;
    const state = running && kind === 'unload' || draining ? 'unloading' : running || st === 'loading' || (st === 'loaded' && moved < goal) ? 'loading' : st === 'loaded' ? 'running' : 'empty';
    const failed = !running && job?.state === 'error';
    const word = state === 'loading' && running ? `${kind === 'download' ? 'Downloading' : 'Loading'} · ${secs(Date.now() - job.startedAt)}`
      : failed && state === 'empty' ? 'Failed' : state === 'empty' && st === 'offline' ? 'LM Studio offline' : state === 'empty' && st === 'unknown' ? 'Checking' : WORD[state];

    const share = moved / LAYERS;
    const stage = state === 'running' ? 5 : state !== 'loading' ? -1 : !coming && !running ? 4
      : running && job.steps.some(s => s.id === 'check' && s.state === 'running') ? 4 : share < .03 ? 0 : share < .34 ? 1 : share < .67 ? 2 : 3;

    // the computer's memory is real; how much of it is the model, its context and working space is a guess for show
    const total = memory ? memory.total / 1048576 : 16384;
    const size = info?.size ? info.size / 1048576 : 2400;
    const tokens = m.contextLength || host.state.settings?.contextTokenLimit || info?.maxContext || 4096;
    const context = Math.min(tokens * 144 / 1024, total * .15);
    const parts = { weights: size * (LAYERS - ON_CARD) / LAYERS * share, context: context * share, scratch: 300 * share };
    const base = memory ? Math.max(1000, (memory.total - memory.free) / 1048576 - (st === 'loaded' ? parts.weights + parts.context + parts.scratch : 0)) : 5200;

    const go = running && kind !== 'unload' ? { label: 'Cancel', icon: 'stop', cls: 'stop', run: () => act('/api/model/cancel') }
      : state === 'unloading' ? { label: 'Working', icon: 'clock', disabled: true }
        : other ? { label: 'Switch model', icon: 'play', run: load }
          : st === 'loaded' || st === 'loading' ? { label: 'Unload', icon: 'stop', cls: 'stop', run: unload }
            : { label: 'Load model', icon: 'play', run: load };

    view.set({
      state, word, go, stage, moved, gpuLayers: ON_CARD,
      name: info ? [info.name, info.quant].filter(Boolean).join(' · ') : key || 'No model',
      file: info ? `${info.key} · ${(info.size / 1e9).toFixed(1)} GB` : '',
      memory: { base, ...parts, total },
      context: { tokens, reserved: share, note: 'Reserved at load, filled as you talk.' },
      words: state === 'running' ? 'Hi, there.' : '', rate: state === 'running' ? '7 words a second' : '',
      log: (job?.lines || []).map(l => `${new Date(l.at).toLocaleTimeString()}  ${l.text}`),
    });

    // one cue for each change, and none for what was already so when the screen opened
    if (was && was !== state) {
      if (state === 'loading') other || was === 'running' ? BLEEPS.switch() : BLEEPS.loadStart();
      if (state === 'unloading') BLEEPS.unload();
      if (state === 'running' || (state === 'empty' && was === 'unloading')) play('success');
    }
    was = state;

    getBtn.hidden = running || !listed || have();
    unloadBtn.hidden = running || !(other || st === 'loading');
    picker.disabled = running;
    err.hidden = !job?.error || running; err.textContent = job?.error || '';
  }

  const ask = () => api('/api/model/start').then(r => {
    job ||= r.job; status = r.status || status; memory = r.memory || null;
    uses.textContent = `Uses LM Studio’s own command line tool: ${r.lms || 'lms'}. Only 127.0.0.1 is contacted.`;
    paint();
  }).catch(() => {});
  ask();
  const list = () => api('/api/model/list').catch(() => ({ models: [], error: 'Couldn’t reach the app.' })).then(r => {
    models = r.models || []; listed = true;
    const cur = host.state.settings?.lmStudio?.model;
    const opts = models.map(m => ({ value: m.key, label: [m.name, m.params, m.quant, m.size ? `${(m.size / 1e9).toFixed(1)} GB` : ''].filter(Boolean).join(' · ') }));
    if (cur && !models.some(m => m.key === cur)) opts.unshift({ value: cur, label: `${cur} (not downloaded)` });
    if (!cur) opts.unshift({ value: '', label: 'Whatever LM Studio has loaded' });
    picker.setOptions(opts, cur || '');
    paint();
    found.textContent = r.error || (models.length ? `${models.length} downloaded model${models.length === 1 ? '' : 's'} found in LM Studio.` : 'No downloaded models found.');
  });
  list();

  // a beat while the squares are moving or a job runs
  let beat = 0;
  const tick = setInterval(() => {
    beat++;
    const m = host.state.status?.model || status || {};
    const settled = job?.state !== 'running' && m.state !== 'loading' && moved === (m.state === 'loaded' ? LAYERS : 0);
    if (!settled) paint();
    else if (beat % 60 === 0 && el.isConnected) ask();
  }, BEAT);
  const offs = [host.on('model.start', j => {
    if (!j) return;
    const got = j.kind === 'download' && j.state === 'done' && job?.state === 'running';
    const ended = job?.state === 'running' && j.state !== 'running';
    job = j; paint(); if (got) list();
    if (ended && j.state === 'error') BLEEPS.stuck();
    if (ended) ask();
  }), host.on('status', paint)];
  paint();
  return { el, destroy: () => { clearInterval(tick); offs.forEach(f => f()); view.destroy(); } };
}
