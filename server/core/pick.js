// Words what the chat is about to add (docs/DECISIONS.md, "AI harness"). Which thing to add is already decided by plain
// rules (web/ai-intent.js); the model is given that one tool and made to fill it in. One quick call straight to the
// model: no canvas, no run record, nothing logged.

const SYSTEM = 'The user asks for something to be added. Fill in the tool with their words, short and without the request itself ("Add a task to call the bank tomorrow" adds "Call the bank"). Earlier lines only explain words like “it” or “that”.';
const text = (v, max) => String(v ?? '').slice(0, max);

export function pickMessages({ question, turns = [] }) {
  const earlier = turns.slice(-4).map(t => `${t.who === 'ai' ? 'You answered' : 'They said'}: ${text(t.text, 300)}`).join('\n');
  return [{ role: 'system', content: SYSTEM }, { role: 'user', content: [earlier && `Earlier:\n${earlier}`, `Their message:\n${text(question, 2000)}`].filter(Boolean).join('\n\n') }];
}

/** Resolves with { args } (the tool's arguments as the model wrote them), or { args: null }. */
export async function pick(gateway, input, { timeoutMs = 45000 } = {}) {
  const tool = input?.tool;
  if (!tool?.function?.name || !String(input?.question || '').trim()) return { args: null };
  const body = gateway.buildBody({ messages: pickMessages(input), temperature: 0, maxTokens: 120, thinking: false });
  Object.assign(body, { tools: [tool], tool_choice: 'required' });
  const res = await gateway.post(body, { signal: AbortSignal.timeout(timeoutMs) });
  const c = res.json?.choices?.[0]?.message?.tool_calls?.[0]?.function;
  return { args: c?.name === tool.function.name ? text(c.arguments, 1200) : null };
}
