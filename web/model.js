// Model screen (#/model): what LM Studio is doing while the model starts. Loading takes minutes on this PC,
// so this shows each step (server, load, check), the progress, every line lms prints, and the elapsed time.
// The job runs on the server (server/core/modelStarter.js), so leaving this screen doesn't stop it.
import * as ui from './ui.js';
import { api, h, toast } from './ui.js';
import { topbar } from './settings.js';

const secs = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`; };
const STATE_WORD = { loaded: 'Ready', loading: 'Loading', unloaded: 'No model loaded', offline: 'LM Studio offline', unknown: 'Checking' };

export async function renderModel(root, host) {
  let { job, status, lms } = await api('/api/model/start').catch(() => ({ job: null, status: host.state.status?.model, lms: '' }));

  const dot = h('span.dot'), stateText = h('b'), modelText = h('span.mono.faint');
  const picker = ui.dropdown({ title: 'Models downloaded in LM Studio', placeholder: 'No model', className: '.field' });
  const pickInfo = h('span.faint', { style: { fontSize: '12px' } });
  let models = [];
  const fmt = m => `${m.name}${m.params ? ` · ${m.params}` : ''}${m.quant ? ` · ${m.quant}` : ''}${m.size ? ` · ${(m.size / 1e9).toFixed(1)} GB` : ''}`;
  async function loadList() {
    const r = await api('/api/model/list').catch(() => ({ models: [], error: 'Couldn’t reach the app.' }));
    models = r.models || [];
    const cur = host.state.settings?.lmStudio?.model;
    const opts = models.map(m => ({ value: m.key, label: fmt(m) }));
    if (cur && !models.some(m => m.key === cur)) opts.unshift({ value: cur, label: `${cur} (not downloaded)` });
    picker.setOptions(opts, cur || opts[0]?.value || '');
    pickInfo.textContent = r.error || (models.length ? `${models.length} downloaded model${models.length === 1 ? '' : 's'} found in LM Studio.` : 'No downloaded models found.');
  }
  const startBtn = h('button.btn.primary', { on: { click: async () => {
    const key = picker.value;
    if (key && host.state.settings?.lmStudio) host.state.settings.lmStudio.model = key;
    try { const r = await api('/api/model/start', { method: 'POST', body: { model: key } }); if (r.job) job = r.job; paint(); } catch (e) { toast(e.message); }
  } } }, 'Load selected model');
  const cancelBtn = h('button.btn', { on: { click: () => act('/api/model/cancel') } }, 'Cancel');
  const unloadBtn = h('button.btn', { title: 'Free the memory the model uses (lms unload --all)', on: { click: () => act('/api/model/unload') } }, 'Unload model');
  const checkBtn = h('button.btn.ghost', { on: { click: async () => { await api('/api/model/refresh', { method: 'POST' }).catch(() => {}); host.refreshStatus(); } } }, 'Check again');
  const head = h('section.sset.mdl-head',
    h('div.mdl-state', dot, stateText, modelText),
    h('div.row.mdl-actions', picker, startBtn, cancelBtn, unloadBtn, h('span.grow'), checkBtn), pickInfo);

  const bar = h('div.mdl-bar', h('i'));
  const elapsed = h('span.mono.faint');
  const steps = h('ol.mdl-steps');
  const err = h('div.errbox', { hidden: true });
  const log = h('pre.json.mdl-log');
  const jobBox = h('section.sset', h('div.row', h('h2', { style: { margin: 0 } }, 'Last start'), h('span.grow'), elapsed), bar, steps, err,
    h('h2', { style: { margin: '16px 0 8px' } }, 'Output from LM Studio'), log);
  const empty = h('section.sset', h('div.empty', 'Nothing started from here yet. Start LM Studio above, or load the model in LM Studio itself: this page shows its state either way.'));

  const page = h('div.settings', h('div.poster.set-poster', h('div', 'Model')), head, jobBox, empty,
    h('p.faint', { style: { fontSize: '12px' } }, `Uses LM Studio’s own command line tool: ${lms || 'lms'}. Only 127.0.0.1 is contacted.`));
  root.append(h('div.screen', topbar(host), page));

  loadList();

  async function act(path) {
    try {
      const r = await api(path, { method: 'POST' });
      if (r.job) job = r.job;
      if (r.error) toast(r.error);
      paint();
    } catch (e) { toast(e.message); }
  }

  let follow = true;
  log.addEventListener('scroll', () => { follow = log.scrollTop + log.clientHeight >= log.scrollHeight - 8; });

  function paint() {
    const m = host.state.status?.model || status || {};
    const st = m.state || 'unknown';
    const running = job?.state === 'running';
    dot.className = 'dot ' + ({ loaded: 'ok', offline: 'bad', loading: 'warn', unloaded: 'warn' }[st] || '');
    stateText.textContent = STATE_WORD[st] || st;
    modelText.textContent = m.model || host.state.settings?.lmStudio?.model || '';
    startBtn.hidden = running; picker.disabled = running;
    startBtn.textContent = st === 'loaded' ? 'Switch to selected model' : 'Load selected model';
    cancelBtn.hidden = !running;
    unloadBtn.hidden = running || !(st === 'loaded' || st === 'loading');

    empty.hidden = !!job; jobBox.hidden = !job;
    if (!job) return;
    const end = job.endedAt || Date.now();
    elapsed.textContent = `${job.state === 'running' ? 'running' : job.state} · ${secs(end - job.startedAt)}`;
    bar.firstChild.style.width = `${job.state === 'done' ? 100 : job.progress ?? 0}%`;
    bar.classList.toggle('busy', running && job.progress == null);
    steps.replaceChildren(...job.steps.map(s => h('li',
      h(`span.st.${s.state === 'done' ? 'ok' : s.state}`, s.state === 'done' ? 'ok' : s.state),
      h('span.grow', s.label),
      s.startedAt ? h('span.mono.faint', secs((s.endedAt || Date.now()) - s.startedAt)) : null)));
    err.hidden = !job.error; err.textContent = job.error || '';
    log.textContent = job.lines.map(l => `${new Date(l.at).toLocaleTimeString()}  ${l.text}`).join('\n') || 'Waiting for output…';
    if (follow) log.scrollTop = log.scrollHeight;
  }

  const tick = setInterval(() => { if (job?.state === 'running') paint(); }, 1000);
  const offs = [
    host.on('model.start', j => { if (j) { job = j; paint(); } }),
    host.on('status', () => paint()),
  ];
  paint();
  return () => { clearInterval(tick); offs.forEach(f => f()); };
}
