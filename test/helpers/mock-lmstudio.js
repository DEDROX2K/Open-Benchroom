// A stand-in for LM Studio's OpenAI-compatible API, for tests and for trying the app without a model.
// Run on its own:  node test/helpers/mock-lmstudio.js 1234
import http from 'node:http';

export function startMockLm({ port = 0, model = 'qwen3.5-9b-uncensored', contextLength = 8192, delayMs = 0 } = {}) {
  const state = { requests: [], script: [], model, contextLength, delayMs };
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', c => { raw += c; });
    req.on('end', async () => {
      const json = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (req.url === '/v1/models') return json(200, { data: (state.downloaded || [state.model]).map(id => ({ id, object: 'model' })) });
      if (req.url === '/api/v0/models') return json(200, { data: (state.downloaded || [state.model]).map(id => ({ id, state: id === state.model && !state.empty ? 'loaded' : 'not-loaded', loaded_context_length: id === state.model && !state.empty ? state.contextLength : null })) });
      if (req.url === '/v1/chat/completions' && req.method === 'POST') {
        const body = JSON.parse(raw || '{}');
        state.requests.push({ body, at: Date.now() });
        // Scripted responses first (tests), then a default reply.
        const step = state.script.shift();
        if (state.delayMs || step?.delayMs) await new Promise(r => setTimeout(r, step?.delayMs ?? state.delayMs));
        if (step?.status && step.status !== 200) { res.writeHead(step.status, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: step.error || 'Model is loading' })); }
        const last = [...(body.messages || [])].reverse().find(m => m.role === 'user')?.content || '';
        const pairs = /numbered notes/.test(body.messages?.[0]?.content || '') ? '1 - 7: same hiding\n3 - 24: same stall\n2 - 9: same silence' : null; // Node map suggestions
        const content = step?.content ?? pairs ?? `A first thought on **${last.slice(0, 60)}**:\n\n- What changes if it works\n- What it costs you\n- The smallest next step`;
        if (body.stream) { // a few words at a time, the way LM Studio streams
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          for (const word of content.match(/\S+\s*/g) || []) {
            if (res.destroyed) return;
            res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: word } }] })}\n\n`);
            if (state.wordMs) await new Promise(r => setTimeout(r, state.wordMs));
          }
          res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: Math.ceil(JSON.stringify(body.messages).length / 4), completion_tokens: Math.ceil(content.length / 4) } })}\n\n`);
          return res.end('data: [DONE]\n\n');
        }
        return json(200, {
          choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
          usage: { prompt_tokens: Math.ceil(JSON.stringify(body.messages).length / 4), completion_tokens: Math.ceil(content.length / 4), total_tokens: 0 },
        });
      }
      json(404, { error: 'not found' });
    });
  });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve({ server, state, port: server.address().port, url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(r => server.close(r)) })));
}

if (process.argv[1] && process.argv[1].endsWith('mock-lmstudio.js')) {
  const port = Number(process.argv[2]) || 1234;
  startMockLm({ port, delayMs: Number(process.argv[3]) || 1500 }).then(m => console.log(`Mock LM Studio on ${m.url}`));
}
