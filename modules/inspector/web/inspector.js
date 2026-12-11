// Inspector: a right-side panel on the canvas. v0.3 has the Pipeline tab: the 12 stages of a run,
// each expandable, updating live. A run paused in Step mode shows its request so it can be edited and sent.
// The API, Context and Model tabs arrive in v0.4 and v0.5.
const STAGES = ['input', 'resolve', 'scope', 'compact', 'buildPrompt', 'budget', 'queue', 'send', 'receive', 'postProcess', 'write', 'hooks'];
const NAMES = { input: 'Input', resolve: 'Resolve', scope: 'Scope', compact: 'Compact', buildPrompt: 'Build prompt', budget: 'Budget', queue: 'Queue', send: 'Send', receive: 'Receive', postProcess: 'Post-process', write: 'Write', hooks: 'Hooks' };

export default function register(host) {
  const { h, api, toast } = host;
  host.registerPanel({
    id: 'inspector', where: 'right', title: 'Inspector',
    render(root, { canvasId, close }) {
      let runs = [], current = null, focusStage = null, open = new Set();
      const select = h('select.field', { on: { change: e => load(e.target.value) } });
      const body = h('div.insp-body');
      root.append(
        h('div.insp-head', h('h3', 'Inspector'), h('span.grow'),
          h('button.icon-btn', { title: 'Close (I)', html: host.ui.icon('x'), on: { click: close } })),
        h('div.tabs', h('button.on', 'Pipeline'), h('button', { disabled: true, title: 'Coming in v0.4' }, 'API'), h('button', { disabled: true, title: 'Coming in v0.5' }, 'Context'), h('button', { disabled: true, title: 'Coming in v0.4' }, 'Model')),
        body);

      async function refreshList(selectId) {
        runs = (await api('/api/runs?limit=100').catch(() => [])).filter(r => r.canvasId === canvasId);
        if (selectId && !runs.some(r => r.runId === selectId)) selectId = null; // a run from another canvas
        select.replaceChildren(...runs.map(r => h('option', { value: r.runId, selected: r.runId === (selectId || current?.runId) },
          `${new Date(r.createdAt).toLocaleTimeString()} · ${r.kind === 'send' ? '' : r.kind + ' · '}${r.status} · ${r.label || ''}`)));
        if (!runs.length) { body.replaceChildren(h('div.empty', 'Nothing has run on this canvas yet. Send a message, or use Dry run to see the first six stages without calling the model.')); return; }
        if (!current || selectId) await load(selectId || runs[0].runId);
      }

      async function load(runId) {
        if (!runId) return;
        current = await api(`/api/runs/${runId}`).catch(() => null);
        if (!current) { body.replaceChildren(h('div.empty', 'That run’s record isn’t available.')); return; }
        if (select.value !== runId) select.value = runId;
        paint();
      }

      function paint() {
        const r = current;
        const head = h('div.runsel', select, h('span.chip', { title: 'Status' }, r.status));
        const parts = [head];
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
        const cancel = h('button.btn.sm', { on: { click: () => api(`/api/runs/${r.runId}/cancel`, { method: 'POST' }).catch(e => toast(e.message)) } }, 'Cancel');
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
            paint();
          } else if (!runs.some(r => r.runId === p.runId)) refreshList(root.hidden ? undefined : p.runId); // a new run: follow it while open
        }),
        host.on('run.finished', p => { if (current && p.runId === current.runId) load(p.runId); refreshList(); }),
        host.on('run.paused', p => { if (current && p.runId === current.runId) load(p.runId); }),
      ];
      const shown = () => refreshList();

      return {
        shown,
        focus(runId, stage) { focusStage = stage || null; refreshList(runId); },
        destroy() { for (const off of offs) off(); },
      };
    },
  });
}

const fmt = v => typeof v === 'string' ? v : JSON.stringify(v, null, 2);
