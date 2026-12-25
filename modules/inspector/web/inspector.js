// Inspector: a right-side panel on the canvas. v0.3 has the Pipeline tab: the 12 stages of a run,
// each expandable, updating live. A run paused in Step mode shows its request so it can be edited and sent.
// API: the exact request and response of a run (with Copy as curl). Context: what went into the prompt and how full the
// model's window is. Model: which model is loaded and how fast it is answering.
const STAGES = ['input', 'resolve', 'scope', 'compact', 'buildPrompt', 'budget', 'queue', 'send', 'receive', 'postProcess', 'write', 'hooks'];
const NAMES = { input: 'Input', resolve: 'Resolve', scope: 'Scope', compact: 'Compact', buildPrompt: 'Build prompt', budget: 'Budget', queue: 'Queue', send: 'Send', receive: 'Receive', postProcess: 'Post-process', write: 'Write', hooks: 'Hooks' };

export default function register(host) {
  const { h, api, toast } = host;
  host.registerPanel({
    id: 'inspector', where: 'right', title: 'Inspector',
    render(root, { canvasId, close }) {
      let runs = [], current = null, focusStage = null, open = new Set(), tab = 'pipeline';
      const select = host.ui.dropdown({ className: '.field', placeholder: 'No runs yet', onChange: v => load(v) });
      const body = h('div.insp-body'), tabsEl = h('div.tabs');
      root.append(
        h('div.insp-head', h('h3', 'Inspector'), h('span.grow'),
          h('button.icon-btn', { title: 'Close (I)', html: host.ui.icon('x'), on: { click: close } })),
        tabsEl, body);
      const TABS = [['pipeline', 'Pipeline'], ['api', 'API'], ['context', 'Context'], ['model', 'Model']];
      function paintTabs() { tabsEl.replaceChildren(...TABS.map(([id, label]) => h('button' + (tab === id ? '.on' : ''), { type: 'button', on: { click: () => { tab = id; paintTabs(); render(); } } }, label))); }
      paintTabs();

      async function refreshList(selectId) {
        runs = (await api('/api/runs?limit=100').catch(() => [])).filter(r => r.canvasId === canvasId);
        if (selectId && !runs.some(r => r.runId === selectId)) selectId = null; // a run from another canvas
        select.setOptions(runs.map(r => ({ value: r.runId, label: `${new Date(r.createdAt).toLocaleTimeString()} · ${r.kind === 'send' ? '' : r.kind + ' · '}${r.status} · ${r.label || ''}` })), selectId || current?.runId || runs[0]?.runId);
        if (!runs.length) { current = null; render(); return; }
        if (!current || selectId) await load(selectId || runs[0].runId);
      }

      async function load(runId) {
        if (!runId) return;
        current = await api(`/api/runs/${runId}`).catch(() => null);
        if (!current) { body.replaceChildren(h('div.empty', 'That run’s record isn’t available.')); return; }
        if (select.value !== runId) select.value = runId;
        render();
      }

      function render() {
        if (tab === 'model') return paintModel();
        if (!current) { body.replaceChildren(h('div.empty', 'Nothing has run on this board yet. Send a message and each stage of the request shows up here.')); return; }
        ({ pipeline: paint, api: paintApi, context: paintContext })[tab]();
      }

      const runHead = r => h('div.runsel', select, h('span.chip', { title: 'Status' }, r.status));
      const kv = (k, v) => h('div.kv', h('span.k', k), h('span.v', v == null || v === '' ? '—' : String(v)));
      const copy = (text, what) => navigator.clipboard.writeText(text).then(() => toast(`${what} copied.`), () => toast('Couldn’t copy. Select the text and copy it by hand.'));
      const stageOf = (r, name) => r.stages.find(s => s.name === name);

      // ----- API: exactly what was sent and what came back -----
      function paintApi() {
        const r = current, body_ = r.requestBody, res = r.response, send = stageOf(r, 'send');
        const url = (r.endpoint || send?.input?.endpoint || '').replace(/^POST\s+/, '');
        const parts = [runHead(r)];
        if (!body_) { parts.push(h('div.empty', r.status === 'running' || r.status === 'queued' ? 'This run hasn’t sent its request yet.' : 'This run never reached the model, so there is no request to show.')); body.replaceChildren(...parts); return; }
        const curl = `curl ${url} \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(body_).replace(/'/g, `'\\''`)}'`;
        parts.push(h('div.row', { style: { margin: '8px 0' } }, h('button.btn.sm', { type: 'button', on: { click: () => copy(curl, 'curl command') } }, 'Copy as curl'), h('button.btn.sm', { type: 'button', on: { click: () => copy(JSON.stringify(body_, null, 2), 'Request') } }, 'Copy request')),
          h('h5', 'Request'), kv('Endpoint', `POST ${url}`), kv('Model', body_.model), kv('Temperature', body_.temperature), kv('Max tokens', body_.max_tokens), kv('Messages', body_.messages?.length),
          h('pre.json', fmt(body_)),
          h('h5', 'Response'));
        if (res) {
          parts.push(kv('Status', res.status), kv('Finish reason', res.finishReason), kv('Tokens', res.usage ? `${res.usage.prompt_tokens} in · ${res.usage.completion_tokens} out` : null), kv('Time', res.timing?.totalMs != null ? `${res.timing.totalMs} ms` : null), kv('Speed', tps(res) ? `${tps(res)} tokens/s` : null),
            h('pre.json', res.text || ''), res.thinking ? [h('h5', 'Thinking'), h('pre.json', res.thinking)] : null);
        } else parts.push(h('div.faint', r.error ? `No response: ${r.error.message}` : 'Waiting for the reply…'));
        body.replaceChildren(...parts);
      }

      // ----- Context: what went into the prompt, and how full the window is -----
      function paintContext() {
        const r = current, scope = stageOf(r, 'scope')?.output, bud = stageOf(r, 'budget')?.output, real = r.response?.usage?.prompt_tokens;
        const parts = [runHead(r)];
        const used = real ?? bud?.tokenEstimate, limit = bud?.tokenLimit, pct = used != null && limit ? Math.min(100, Math.round(used / limit * 100)) : null;
        parts.push(h('h5', 'Token budget'),
          h('div.ctxbar', { title: pct != null ? `${pct}% of the window` : '' }, h('i', { style: { width: (pct ?? 0) + '%' }, class: pct > 85 ? 'hi' : '' })),
          kv(real != null ? 'Used (real count)' : 'Used (estimate)', used != null ? `${used} tokens` : null), kv('Window', limit ? `${limit} tokens` : 'not set (Settings → Model)'), kv('Full', pct != null ? `${pct}%` : null));
        const inc = scope?.included || [], exc = scope?.excluded || [];
        parts.push(h('h5', `In the prompt (${inc.length})`));
        parts.push(...(inc.length ? inc.map(i => h('div.ctxrow', h('span.who', i.who || i.reason || 'node'), h('span.rs', i.reason), h('span.tk', `${i.tokens} tk`), h('div.tx', i.text))) : [h('div.faint', 'Nothing else was added: only your message went in.')]));
        parts.push(h('h5', `Left out (${exc.length})`));
        parts.push(...(exc.length ? exc.map(x => h('div.ctxrow', h('span.who', x.id), h('span.rs', x.reason))) : [h('div.faint', 'Nothing was left out.')]));
        const summ = stageOf(r, 'compact')?.output;
        if (summ?.summarized?.length || summ?.compacted) parts.push(h('h5', 'Compacted'), h('pre.json', fmt(summ)));
        body.replaceChildren(...parts);
      }

      // ----- Model: which model is running, and how fast it answers -----
      const tps = res => { const t = res?.usage?.completion_tokens, ms = res?.timing?.totalMs; return t && ms ? Math.round(t / (ms / 1000) * 10) / 10 : null; };
      function paintModel() {
        const st = host.state.status, m = st?.model || {}, last = [...runs].find(x => x.response) ;
        const state = m.state || 'unknown';
        const word = { loaded: 'Loaded and running', loading: 'Loading', unloaded: 'Not loaded', offline: 'LM Studio is not running' }[state] || 'Checking…';
        const parts = [h('div.mstate', h('span.mdot.' + state), h('b', m.model ? String(m.model).split('/').pop() : 'No model'), h('span.grow'), h('span.chip', word))];
        if (host.state.serverless) parts.push(h('div.faint', 'This page talks to the model through the Open Benchroom app on your computer.'));
        parts.push(h('h5', 'Now'), kv('Model id', m.model), kv('Context window', m.contextLength ? `${m.contextLength} tokens` : null), kv('Token limit used', st?.contextTokenLimit || null), kv('Waiting in the queue', st?.queueDepth), kv('Answering now', st?.active), m.error ? kv('Problem', m.error) : null);
        if (m.available?.length) parts.push(h('h5', 'Other models LM Studio offers'), h('div.faint', m.available.filter(x => x !== m.model).join(', ') || '—'));
        parts.push(h('div.row', { style: { marginTop: '10px' } }, h('button.btn.sm', { type: 'button', on: { click: () => host.navigate('#/settings/ai') } }, 'Open model settings')));
        body.replaceChildren(...parts.flat().filter(Boolean));
        // speed of the latest answer: fetch the newest finished run (the list only carries summaries)
        const lastId = runs.find(x => x.status === 'done')?.runId;
        if (lastId) api(`/api/runs/${lastId}`).then(rr => { const v = tps(rr?.response); if (v && tab === 'model') body.append(h('h5', 'Last answer'), kv('Speed', `${v} tokens/s`), kv('Tokens out', rr.response.usage?.completion_tokens), kv('Time', `${rr.response.timing?.totalMs} ms`)); }).catch(() => {});
      }

      function paint() {
        const r = current;
        const parts = [runHead(r)];
        if (r.error) parts.push(h('div.errbox', `${r.error.stage ? NAMES[r.error.stage] + ': ' : ''}${r.error.message}`, r.error.hint ? h('div', r.error.hint) : null));
        if (r.status === 'paused') parts.push(pauseBox(r));
        STAGES.forEach((name, i) => {
          const st = r.stages.find(s => s.name === name) || { name, status: 'not-run', warnings: [] };
          const d = h('details.stage' + (focusStage === name ? '.focus' : ''), { open: open.has(name) || focusStage === name },
            h('summary', h('span.n', i + 1), h('span.nm', NAMES[name]),
              st.warnings?.length ? h('span.wn', `⚠ ${st.warnings.length}`) : null,
              st.durationMs ? h('span.ms', `${st.durationMs} ms`) : null,
              h(`span.st.${st.status}`, st.status)),
            h('div.detail',
              ...(st.warnings || []).map(w => h('div.warnline', w)),
              st.error ? h('div.errbox', st.error.message) : null,
              st.input != null ? [h('h5', 'Input'), h('pre.json', fmt(st.input))] : null,
              st.output != null ? [h('h5', 'Output'), h('pre.json', fmt(st.output))] : null,
              st.input == null && st.output == null && !st.warnings?.length ? h('div.faint', st.status === 'skipped' ? 'Skipped.' : 'Not run.') : null));
          d.addEventListener('toggle', () => { d.open ? open.add(name) : open.delete(name); });
          parts.push(d);
        });
        body.replaceChildren(...parts);
        // A paused run's editable request matters more than the focused stage: show it first.
        const pb = body.querySelector('.pausebox');
        if (pb) { pb.scrollIntoView({ block: 'start' }); pb.querySelector('textarea')?.focus({ preventScroll: true }); }
        else if (focusStage) body.querySelector('.stage.focus')?.scrollIntoView({ block: 'nearest' });
      }

      function pauseBox(r) {
        const ta = h('textarea.field', { spellcheck: false, value: JSON.stringify(r.requestBody?.messages ?? [], null, 2) });
        const err = h('div.me');
        const sendBtn = h('button.btn.primary.sm', { on: { click: async () => {
          let messages;
          try { messages = JSON.parse(ta.value); } catch (e) { err.textContent = `Not valid JSON: ${e.message}`; return; }
          sendBtn.disabled = true;
          try { await api(`/api/runs/${r.runId}/resume`, { method: 'POST', body: { messages } }); } catch (e) { err.textContent = e.message; sendBtn.disabled = false; }
        } } }, 'Send');
        const cancel = h('button.btn.sm', { on: { click: () => api(`/api/runs/${r.runId}/cancel`, { method: 'POST' }).catch(e => toast(e.message, null, 'failure')) } }, 'Cancel');
        const rest = { ...r.requestBody }; delete rest.messages;
        return h('div.pausebox',
          h('div', { style: { fontSize: '13px', marginBottom: '6px' } }, h('b', 'Paused after stage 6.'), ' This is exactly what will be sent. Edit the messages if you like, then press Send.'),
          h('pre.json', { style: { maxHeight: '80px', marginBottom: '6px' } }, JSON.stringify(rest, null, 2)),
          ta, err, h('div.row', { style: { marginTop: '6px' } }, h('span.grow'), cancel, sendBtn));
      }

      // Live updates
      const offs = [
        host.on('run.stage', p => {
          if (current && p.runId === current.runId) {
            const i = current.stages.findIndex(s => s.name === p.stage.name);
            if (i >= 0) current.stages[i] = p.stage; else current.stages.push(p.stage);
            if (current.status === 'paused') current.status = 'running';
            render();
          } else if (!runs.some(r => r.runId === p.runId)) refreshList(root.hidden ? undefined : p.runId); // a new run: follow it while open
        }),
        host.on('run.finished', p => { if (current && p.runId === current.runId) load(p.runId); refreshList(); }),
        host.on('run.paused', p => { if (current && p.runId === current.runId) load(p.runId); }),
        host.on('status', () => { if (tab === 'model') paintModel(); }),
      ];
      const shown = () => { if (tab === 'model') paintModel(); return refreshList(); };

      return {
        shown,
        focus(runId, stage) { focusStage = stage || null; refreshList(runId); },
        destroy() { for (const off of offs) off(); },
      };
    },
  });
}

const fmt = v => typeof v === 'string' ? v : JSON.stringify(v, null, 2);
