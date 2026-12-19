// Where pipeline replies go on a canvas: scope = the thread from the root down to the parent,
// minus private nodes; the reply is a new node under the parent, linked by an edge.
import { ancestorsOf } from './canvasStore.js';
import { PipelineError } from './pipeline.js';
import { radialSpot } from '../../web/canvas/layout.js';

const REPLY_TYPES = new Set(['reply', 'voiceReply', 'lensReply', 'summary', 'argument', 'rebuttal', 'judgeSummary', 'outcome', 'counter']);

// Moves a new box sideways (dir 1 = right, -1 = left) until it overlaps no node. Exported for tests.
export function freeSpot(nodes, pos, w, h, dir = 1, gap = 24) {
  const hits = p => nodes.find(b => p.x < b.x + (b.w || 320) + gap && p.x + w + gap > b.x && p.y < b.y + (b.h || 120) + gap && p.y + h + gap > b.y);
  const p = { ...pos };
  for (let i = 0; i < 40; i++) {
    const b = hits(p);
    if (!b) return p;
    p.x = dir > 0 ? b.x + (b.w || 320) + gap : b.x - w - gap;
  }
  return pos;
}

export function canvasSink(store) {
  const who = n => n.voice?.name || n.voiceName || n.lens?.name || n.lensName || (REPLY_TYPES.has(n.type) ? 'Model' : 'You');

  return {
    async resolve(ctx) {
      const q = ctx.request;
      if (!q.canvasId) throw new PipelineError('no-canvas', 'No canvas given for this message.');
      const { canvas, readOnly } = await store.load(q.canvasId);
      if (readOnly) throw new PipelineError('read-only', 'This canvas is read-only.');
      const parentNode = q.parentId ? canvas.nodes.find(n => n.id === q.parentId) : null;
      if (q.parentId && !parentNode) throw new PipelineError('no-parent', 'The node you replied to no longer exists.');
      ctx.canvas = canvas;
      return { canvasId: canvas.id, parentNode, mode: canvas.mode, isPrivate: !!(canvas.private || parentNode?.private) };
    },

    scopeRules: () => 'ancestors of the node, root first; private nodes only on private canvases or when the reply itself is private',

    async scope(ctx) {
      const c = ctx.canvas, p = ctx.target.parentNode, isPrivate = ctx.target.isPrivate;
      const thread = p ? [...ancestorsOf(c, p.id), p] : [];
      // The prompt node the user just wrote is the message itself, not context.
      if (p && p.type === 'prompt' && p.text.trim() === ctx.request.text.trim()) thread.pop();
      const included = [], excluded = [];
      for (const n of thread) {
        if (n.private && !isPrivate) { excluded.push({ id: n.id, reason: 'private, out of scope' }); continue; }
        if (!n.text.trim()) continue;
        included.push({ id: n.id, role: REPLY_TYPES.has(n.type) ? 'assistant' : 'user', who: who(n), text: n.text, reason: 'ancestor' });
      }
      const inThread = new Set(thread.map(n => n.id));
      for (const n of c.nodes) if (n.private && !isPrivate && !inThread.has(n.id)) excluded.push({ id: n.id, reason: 'private, out of scope' });
      return { included, excluded };
    },

    // The reply node appears (queued) as soon as the request is waiting for a slot.
    async begin(ctx) {
      const t = ctx.target, p = t.parentNode;
      const w = 380;
      // Replies grow outward in rings around the thought they answer (web/canvas/layout.js), like the browser does.
      const pos = ctx.request.position;
      const { x, y } = !p && pos ? freeSpot(ctx.canvas.nodes, { x: pos.x ?? 0, y: pos.y ?? 0 }, w, 160, 1)
        : radialSpot({ nodes: ctx.canvas.nodes, edges: ctx.canvas.edges, parent: p, w, h: 160, hubSolid: false });
      const type = t.lens ? 'lensReply' : t.voice ? 'voiceReply' : 'reply';
      const node = {
        type, x, y, w, h: 160, text: '', status: 'queued',
        voice: t.voice?.id ?? null, lens: t.lens?.id ?? null, private: t.isPrivate || undefined,
        voiceName: t.voice?.name, lensName: t.lens?.name, color: t.voice?.color || t.lens?.color || null,
        generation: { requestId: ctx.requestId, runId: ctx.runId, model: t.model, settings: { temperature: t.temperature, maxTokens: t.maxTokens, thinking: t.thinking }, contextScope: { ancestors: true, linkedNodes: false, voices: t.voice ? [t.voice.id] : [] }, contextPacketPath: null },
      };
      const ops = [{ op: 'addNode', node }];
      const out = await store.applyOps(t.canvasId, ops, { source: 'pipeline' });
      ctx.nodeId = out.results[0].id;
      if (p) {
        const label = t.lens?.name || t.voice?.name || '';
        await store.applyOps(t.canvasId, [{ op: 'addEdge', edge: { from: p.id, to: ctx.nodeId, label, kind: t.lens ? 'lens' : t.voice ? 'voice' : 'reply' } }], { source: 'pipeline' });
      }
    },

    async sending(ctx) {
      await store.applyOps(ctx.target.canvasId, [{ op: 'patchNode', id: ctx.nodeId, patch: { status: 'streaming' }, noHistory: true }], { source: 'pipeline' });
    },

    async write(ctx) {
      const t = ctx.target;
      await store.applyOps(t.canvasId, [{
        op: 'patchNode', id: ctx.nodeId, noHistory: true,
        patch: { text: ctx.text, status: 'done', error: null, thinking: t.thinking ? ctx.thinkingText : undefined,
          generation: { requestId: ctx.requestId, runId: ctx.runId, model: ctx.requestBody.model, settings: { temperature: t.temperature, maxTokens: t.maxTokens, thinking: t.thinking }, contextScope: { ancestors: true, linkedNodes: false, voices: t.voice ? [t.voice.id] : [] }, contextPacketPath: ctx.contextPacketPath,
            usage: ctx.usage ? { prompt: ctx.usage.prompt_tokens ?? null, completion: ctx.usage.completion_tokens ?? null } : null } },
      }], { source: 'pipeline' });
      return { canvasId: t.canvasId, nodeId: ctx.nodeId };
    },

    async fail(ctx, { status, error, code }) {
      await store.applyOps(ctx.target.canvasId, [{ op: 'patchNode', id: ctx.nodeId, noHistory: true,
        patch: { status, error, errorCode: code, partial: ctx.text ? true : undefined } }], { source: 'pipeline' });
    },
  };
}
