// The model, as one section of Settings (#/settings/ai): what LM Studio is doing while the model starts. Loading
// takes minutes on this PC, so this shows each step (server, load, check) as a row, the progress, every line lms
// prints, and the elapsed time. The job runs on the server (server/core/modelStarter.js), so leaving doesn't stop it.
import { api, h, toast, dropdown, icon } from './ui.js';
import { createModelStage } from './model-stage.js';

const secs = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`; };
const STATE_WORD = { loaded: 'Ready', loading: 'Loading', unloaded: 'No model loaded', offline: 'LM Studio offline', unknown: 'Checking' };
const STEP = { done: 'Done', running: 'Working', error: 'Failed', pending: 'Waiting', skipped: 'Skipped', cancelled: 'Cancelled' };

/** Builds the section. Returns { el, destroy }. */
export function modelSection(host) {
  let job = null, status = host.state.status?.model, models = [], follow = true;
  // the model that was in memory when a load was asked for: if it isn't the one asked for, this is a switch
  let from = '';
  const stage = createModelStage();
  const nameOf = key => models.find(m => m.key === key)?.name || key || '';

  const picker = dropdown({ title: 'Models downloaded in LM Studio', placeholder: 'No model', className: '.tk-input' });
  const stateText = h('span'), pickInfo = h('span.tk-note');
  const fmt = m => `${m.name}${m.params ? ` · ${m.params}` : ''}${m.quant ? ` · ${m.quant}` : ''}${m.size ? ` · ${(m.size / 1e9).toFixed(1)} GB` : ''}`;

  const btn = (label, run, cls = '', title) => h(`button.btn.sm${cls}`, { type: 'button', title, on: { click: run } }, label);
  const act = async path => {
    try {
      const r = await api(path, { method: 'POST' });
      if (r.job) job = r.job;
      if (r.error) toast(r.error);
      paint();
    } catch (e) { toast(e.message); }
  };
  const startBtn = btn('Load selected model', async () => {
    const key = picker.value, old = host.state.status?.model;
    from = old?.state === 'loaded' && key && old.model !== key ? old.model : '';
    if (key && host.state.settings?.lmStudio) host.state.settings.lmStudio.model = key;
    try { const r = await api('/api/model/start', { method: 'POST', body: { model: key } }); if (r.job) job = r.job; paint(); } catch (e) { toast(e.message); }
  }, '.primary');
  const cancelBtn = btn('Cancel', () => act('/api/model/cancel'));
  const unloadBtn = btn('Unload model', () => { from = ''; act('/api/model/unload'); }, '', 'Free the memory the model uses (lms unload --all)');
  const checkBtn = h('button.icon-btn', { type: 'button', title: 'Check again', 'aria-label': 'Check again', html: icon('refresh', 14), on: { click: async () => { await api('/api/model/refresh', { method: 'POST' }).catch(() => {}); host.refreshStatus(); } } });

  // the one model the app can fetch for you, offered until LM Studio has it
  const getBtn = btn('Download Gemma 4 E4B (5 GB)', () => act('/api/model/download'), '.primary', 'LM Studio downloads it from Hugging Face. Its safety refusals have been removed.');
  getBtn.hidden = true;
  const have = () => models.some(m => /gemma-4-e4b-it-obliterated/i.test(m.key));
  let listed = false;
  const steps = h('div');
  const err = h('p.set-error', { hidden: true });
  const log = h('pre.ms-log');
  log.addEventListener('scroll', () => { follow = log.scrollTop + log.clientHeight >= log.scrollHeight - 8; });
  const jobBox = h('div.ms-job', { hidden: true }, h('div.ms-steps', steps, err), log);
  const uses = h('p.set-fine');

  const el = h('section.tk-sec.ms-sec', { 'data-find': 'model lm studio load unload' },
    h('div.tk-bar', h('h2.tk-title', 'Model'), h('div.tk-long', stateText, picker, getBtn, startBtn, cancelBtn, unloadBtn, checkBtn)),
    stage.el, pickInfo, jobBox, uses);

  function paint() {
    const m = host.state.status?.model || status || {};
    const st = m.state || 'unknown';
    const running = job?.state === 'running';
    stateText.textContent = STATE_WORD[st] || st;
    startBtn.hidden = running; picker.disabled = running;
    startBtn.textContent = st === 'loaded' ? 'Switch to selected model' : 'Load selected model';
    cancelBtn.hidden = !running;
    getBtn.hidden = running || !listed || have();
    unloadBtn.hidden = running || !(st === 'loaded' || st === 'loading');
    jobBox.hidden = !job;
    show(m, st, running);
    if (!job) return;
    steps.replaceChildren(...job.steps.map((s, i) => h('div.ms-step', h('span', String(i + 1)), h('span', s.label), h('span', STEP[s.state] || s.state),
      h('span', s.startedAt ? secs((s.endedAt || Date.now()) - s.startedAt) : '–'))));
    err.hidden = !job.error; err.textContent = job.error || '';
    log.textContent = job.lines.map(l => `${new Date(l.at).toLocaleTimeString()}  ${l.text}`).join('\n') || 'Waiting for output…';
    if (follow) log.scrollTop = log.scrollHeight;
  }

  // what the bay shows: the job while one runs, and otherwise what LM Studio reports
  function show(m, st, running) {
    const unload = running && job.kind === 'unload';
    const wanted = job?.model || m.model;
    const phase = running ? (unload ? 'unloading' : from && from !== wanted ? 'switching' : 'loading')
      : job?.kind === 'download' && job.state === 'error' ? 'failed' : st === 'loaded' ? 'ready' : job?.state === 'error' ? 'failed' : st === 'loading' ? 'loading' : st === 'offline' ? 'offline' : st === 'unloaded' ? 'empty' : 'checking';
    if (!running) from = '';
    el.toggleAttribute('data-quiet', ['empty', 'offline', 'failed'].includes(phase));
    stage.set({
      phase, name: nameOf(phase === 'ready' ? m.model || wanted : unload ? m.model || wanted : wanted), from: nameOf(from),
      progress: running ? job.progress : null,
      ms: running ? Date.now() - job.startedAt : 0,
    });
  }

  api('/api/model/start').then(r => { job ||= r.job; status = r.status || status; uses.textContent = `Uses LM Studio’s own command line tool: ${r.lms || 'lms'}. Only 127.0.0.1 is contacted.`; paint(); }).catch(() => {});
  const list = () => api('/api/model/list').catch(() => ({ models: [], error: 'Couldn’t reach the app.' })).then(r => {
    models = r.models || []; listed = true;
    const cur = host.state.settings?.lmStudio?.model;
    const opts = models.map(m => ({ value: m.key, label: fmt(m) }));
    if (cur && !models.some(m => m.key === cur)) opts.unshift({ value: cur, label: `${cur} (not downloaded)` });
    if (!cur) opts.unshift({ value: '', label: 'Whatever LM Studio has loaded' });
    picker.setOptions(opts, cur || '');
    paint();
    pickInfo.textContent = r.error || (models.length ? `${models.length} downloaded model${models.length === 1 ? '' : 's'} found in LM Studio.` : 'No downloaded models found.');
  });
  list();

  const tick = setInterval(() => { if (job?.state === 'running') paint(); }, 1000);
  const offs = [host.on('model.start', j => { if (!j) return; const got = j.kind === 'download' && j.state === 'done' && job?.state === 'running'; job = j; paint(); if (got) list(); }), host.on('status', paint)];
  paint();
  return { el, destroy: () => { clearInterval(tick); offs.forEach(f => f()); stage.destroy(); } };
}
