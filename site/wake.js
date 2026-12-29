// Try it: load a model the way the app's Settings → AI and model does. The drawing is the app's own
// (kit/model-stage.js), next to the
// website's little computer (computer.js); only the run is pretend. Nothing is downloaded and nothing on your computer is touched.
import { h } from './kit/ui.js';
import { createModelStage } from './kit/model-stage.js';
import { createComputer } from './computer.js';

const MODELS = [['gemma-4-e4b', 'Gemma 4 E4B', '5 GB'], ['qwen3.5-9b', 'Qwen 3.5 9B', '6 GB'], ['llama-4-8b', 'Llama 4 8B', '5 GB']];
const FRESH = key => [['Start LM Studio’s server'], [`Load ${key}`], ['Check it answers']];

export function buildWake(root) {
  const stage = createModelStage();
  let picked = 0, loaded = -1, job = null, timer = null;

  const picks = MODELS.map(([, name, size], i) => h('button.pill', { type: 'button', role: 'radio', on: { click: () => { picked = i; paint(); } } }, `${name} · ${size}`));
  const go = h('button.pill.go', { type: 'button', on: { click: () => (job ? stop() : run(loaded === picked ? 'unload' : 'load')) } });
  const pc = createComputer({ onPower: () => (job ? stop() : run(loaded < 0 ? 'load' : 'unload')) });
  const steps = h('div'), log = h('pre.ms-log');
  const el = h('div.ms-sec', h('div.wake-bar', h('div.wake-picks', { role: 'radiogroup', 'aria-label': 'Model' }, picks), go), h('div.wake-screens', pc.el, stage.el),
    h('div.ms-job', h('div.ms-steps', steps), log));
  root.append(el);

  let rows = FRESH(MODELS[0][0]).map(([label]) => ({ label, state: 'Waiting', s: '–' })), lines = ['Pick a model and press Load.'];

  function paint() {
    picks.forEach((b, i) => { b.setAttribute('aria-checked', String(i === picked)); b.disabled = !!job; });
    go.textContent = job ? 'Cancel' : loaded === picked ? 'Unload model' : loaded < 0 ? 'Load model' : 'Switch model';
    steps.replaceChildren(...rows.map((r, i) => h('div.ms-step', h('span', i + 1), h('span', r.label), h('span', r.state), h('span', r.s))));
    log.textContent = lines.join('\n');
    log.scrollTop = log.scrollHeight;
    el.toggleAttribute('data-quiet', !job && loaded < 0);
    const state = job && job.kind !== 'unload' ? 'starting' : loaded >= 0 ? 'ready' : 'off';
    pc.set({ state, model: loaded >= 0 ? MODELS[loaded][0] : '' });
  }

  function show(ms = 0) {
    const name = MODELS[job ? picked : Math.max(loaded, 0)][1];
    const phase = !job ? (loaded < 0 ? 'empty' : 'ready') : job.kind === 'unload' ? 'unloading' : loaded >= 0 ? 'switching' : 'loading';
    stage.set({ phase, name: job || loaded >= 0 ? name : '', from: loaded >= 0 ? MODELS[loaded][1] : '', progress: job?.progress ?? null, ms });
  }

  function end() { clearInterval(timer); timer = null; job = null; }
  function stop() {
    end(); loaded = -1;
    lines.push('Cancelled.'); rows.forEach(r => { if (r.state === 'Working' || r.state === 'Waiting') r.state = 'Cancelled'; });
    show(); paint();
  }

  // a run, a fifth of a second at a time
  function run(kind) {
    const key = MODELS[picked][0], started = Date.now();
    job = { kind, progress: null };
    rows = (kind === 'unload' ? [['Unload all models']] : FRESH(key)).map(([label]) => ({ label, state: 'Waiting', s: '–' }));
    lines = [kind === 'unload' ? '> lms unload --all' : '> lms server start --port 1234'];
    rows[0].state = 'Working';
    let n = 0;
    const done = (i, s, state = 'Done') => { rows[i].state = state; rows[i].s = `${s} s`; if (rows[i + 1]) rows[i + 1].state = 'Working'; };
    timer = setInterval(() => {
      n++;
      if (kind === 'unload') {
        if (n === 3) lines.push('Unloading every model');
        if (n === 12) { done(0, 2); lines.push('Memory is free'); end(); loaded = -1; }
      } else {
        if (n === 5) { done(0, 1); lines.push(`> lms load ${key} -y`); }
        if (n > 5 && n <= 30) {
          job.progress = (n - 5) * 4;
          const line = `Loading ${key} ${job.progress}%`;
          if (lines.at(-1).startsWith('Loading')) lines[lines.length - 1] = line; else lines.push(line);
        }
        if (n === 30) done(1, 5);
        if (n === 35) { done(2, 1); lines.push(`Ready: ${key}, context 8192 tokens.`); loaded = picked; end(); }
      }
      show(Date.now() - started); paint();
    }, 200);
    show(); paint();
  }

  show(); paint();
}
