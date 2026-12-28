// Talking to the model from places that aren't a canvas (the document screen). Each conversation is a small private
// canvas kept in the local app's memory only (POST /api/scratch), run through the same pipeline as everything else,
// so memory, budgets and logs behave the same. The reply is read back by polling the canvas.
import { api } from './ui.js';
import { newCanvas, newNode, newEdge } from './canvas/canvas-ops.js';
import { memoryText } from './prefs.js';
import { BLEEPS, LOOPS } from './bleeps.js';

/** "Voices" for documents: a tone of voice added to the question. (The canvas voices need a local module; these always work.) */
export const DOC_VOICES = [
  { id: 'model', name: 'Model', style: '' },
  { id: 'editor', name: 'Editor', style: 'Answer as a sharp, kind editor: concrete, specific, about the writing itself.' },
  { id: 'critic', name: 'Critic', style: 'Answer as a skeptical critic: find the weak points and say what is missing. Be brief and fair.' },
  { id: 'explainer', name: 'Explainer', style: 'Answer as a patient explainer: plain words, short sentences, an example if it helps.' },
  { id: 'coach', name: 'Coach', style: 'Answer as a supportive writing coach: say what works, then one or two next steps.' },
];

export class AiThread {
  constructor(host, title = 'Page chat') {
    this.host = host; this.canvas = newCanvas({ title }); this.last = null; this.runId = null; this.usage = null;
  }

  /** The words the model is sent again with the next question: each question and reply so far. */
  sent() {
    const out = [], seen = new Set();
    for (let id = this.last; id && !seen.has(id); id = this.canvas.edges.find(e => e.to === id)?.from) {
      seen.add(id);
      const n = this.canvas.nodes.find(x => x.id === id);
      if (n) out.unshift(n.text);
    }
    return out;
  }

  /** Takes an older block out of what will be sent again (an earlier copy of the open file, an earlier lookup). */
  forget(name, note) {
    const block = new RegExp(`<<${name}>>[\\s\\S]*?<<end of ${name}>>`, 'g');
    for (const n of this.canvas.nodes) if (n.type === 'prompt') n.text = n.text.replace(block, note);
  }

  /** Send `text` (with an optional quoted `excerpt`). Resolves with the reply text; onUpdate(text) fires while it is written. */
  async ask(text, { excerpt = '', onUpdate, signal, inspect = false, thinking, onRun, instructions } = {}) {
    if (this.host.state.serverless && !(await this.host.connectRelay())) throw new Error('Couldn’t reach the Benchroom app on this computer. Start it (with LM Studio) and try again.');
    const prompt = newNode({ type: 'prompt', text, status: 'done', w: 380, h: 90, x: 0, y: this.canvas.nodes.length * 220 });
    this.canvas.nodes.push(prompt);
    if (this.last) this.canvas.edges.push(newEdge(this.last, prompt.id));
    await api('/api/scratch', { method: 'POST', body: { canvas: this.canvas } });
    const r = await api('/api/run', { method: 'POST', body: { request: { canvasId: this.canvas.id, parentId: prompt.id, text, excerpt: excerpt || undefined, memory: await memoryText(), inspect: inspect || undefined, thinking, stream: true, instructions: instructions || undefined } } });
    this.runId = r.runId;
    if (r.runId) onRun?.(r.runId);
    const stop = () => { if (this.runId) api(`/api/runs/${this.runId}/cancel`, { method: 'POST' }).catch(() => {}); };
    signal?.addEventListener('abort', stop);
    if (signal?.aborted) stop(); // pressed before there was anything to stop
    const until = Date.now() + 4 * 60 * 1000;
    BLEEPS.thinking();
    let quiet = null; // slow ticks while the reply is being written; only that it is, never what
    try { while (Date.now() < until) {
      await new Promise(res => setTimeout(res, 300));
      if (signal?.aborted) throw new Error('Stopped.');
      const { canvas } = await api(`/api/canvases/${this.canvas.id}`);
      const edge = canvas.edges.find(e => e.from === prompt.id), reply = edge && canvas.nodes.find(n => n.id === edge.to);
      if (!reply) continue;
      // while it is being written the words are on the run, not yet on the box
      const live = reply.status === 'streaming' && r.runId ? (await api(`/api/runs/${r.runId}`).catch(() => null))?.live?.text : '';
      const soFar = reply.text || String(live || '').replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trimStart();
      if (soFar) { quiet ||= LOOPS.writing(); onUpdate?.(soFar); }
      if (reply.status === 'error') throw new Error(reply.error || 'The model didn’t answer.');
      if (reply.status === 'cancelled') throw new Error('Stopped.');
      if (reply.status === 'done') { this.canvas = canvas; this.last = reply.id; this.usage = reply.generation?.usage || null; return reply.text; }
    } } finally { quiet?.(); }
    throw new Error('The model took too long.');
  }
}

/** Runs what a message asks to look up (web/ai-intent.js). A file named in the message is read in full. */
export async function lookUp(toolbox, { look, args }, onStep) {
  const found = [];
  const run = async (name, input) => { const result = await toolbox.run(name, input); found.push(`${name}: ${result.slice(0, 6500)}`); onStep?.(toolbox.label(name, input)); return result; };
  if (args.sure) { // only said, and only used, when something close turns up
    const result = await toolbox.run(look, args);
    if (!JSON.parse(result).files?.length) return '';
    onStep?.('Found in your files');
    return `${look}: ${result.slice(0, 6500)}`;
  }
  const first = await run(look, args);
  if (look === 'search_files' && args.meaning) {
    const named = JSON.parse(first).files?.find(f => args.meaning.toLowerCase().includes(f.title.toLowerCase()));
    if (named) await run('read_file', { id: named.id });
  }
  return found.join('\n');
}

/** The words for something to be added: one quick call with one tool (server/core/pick.js). '' if the model gave none. */
export async function wording(host, tool, question, { turns = [], signal } = {}) {
  if (host.state.serverless && !(await host.connectRelay())) return '';
  return (await api('/api/pick', { method: 'POST', body: { question, turns, tool }, signal }).catch(() => null))?.args || '';
}

/** One question, no conversation: used by the slash commands. Resolves with the reply, cleaned of fences and chatter. */
export async function oneShot(host, instruction, material, opts = {}) {
  const t = new AiThread(host, 'Page edit');
  const reply = await t.ask(`${instruction}\n\n"""\n${material}\n"""\n\nReply with only the resulting text, nothing before or after it.`, opts);
  return cleanReply(reply);
}

export function cleanReply(s) {
  let t = String(s || '').trim().replace(/^```[a-z]*\n?|\n?```$/g, '').trim();
  t = t.replace(/^"""\n?|\n?"""$/g, '').trim();
  return t.replace(/^(here(?:'s| is)[^\n:]*:)\s*\n+/i, '').trim();
}

export const INSTRUCTIONS = {
  rewrite: 'Rewrite the text below so it reads better: clearer, tighter, same meaning, same language, same voice.',
  shorten: 'Shorten the text below to about half its length. Keep every important point, same language and voice.',
  continue: 'Continue the text below in the same voice and style. Write one or two natural paragraphs that carry on from the last sentence. Do not repeat the text.',
};
