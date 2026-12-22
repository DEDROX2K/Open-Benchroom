import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thinkingTree, sentParts, answerLine } from '../web/inspect-model.js';
import { Gateway, weighedWords } from '../server/core/gateway.js';
import { cleanData } from '../web/margin-model.js';

test('numbered thinking with bullets becomes a tree', () => {
  const t = thinkingTree('Thinking Process:\n\n1.  **Analyze the Request:**\n    *   **Role:** assistant\n    *   **Constraints:**\n        *   Plain words\n2.  **Draft:** short');
  assert.deepEqual(t.map(n => n.text), ['Analyze the Request', 'Draft: short']);
  assert.deepEqual(t[0].children.map(n => n.text), ['Role: assistant', 'Constraints']);
  assert.equal(t[0].children[1].children[0].text, 'Plain words');
  assert.deepEqual(thinkingTree('First thought.\n\nSecond thought.').map(n => n.text), ['First thought.', 'Second thought.']);
});

test('the request is cut into named parts, and the answer is summed up', () => {
  const parts = sentParts({ messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'You write short notes.\n\nThe page so far:\n"""\nHello\n"""\n\nThe writer says: ideas' }] });
  assert.deepEqual(parts.map(p => p.title), ['Who it is told to be', 'Margin rules and task', 'Your page', 'What you said']);
  assert.equal(parts[2].text, 'Hello');
  assert.equal(answerLine('```diagram\n{"nodes":[]}\n```'), 'A diagram, with no words');
  assert.equal(answerLine('Try this.'), 'Try this.');
});

test('a streamed reply is gathered, with thinking and word odds, and heard as it grows', async () => {
  const chunk = o => `data: ${JSON.stringify(o)}\n\n`;
  const sse = chunk({ choices: [{ delta: { reasoning_content: 'Hmm' } }] })
    + chunk({ choices: [{ delta: { content: 'Yes' }, logprobs: { content: [{ token: 'Yes', logprob: Math.log(0.6), top_logprobs: [{ token: 'Yes', logprob: Math.log(0.6) }, { token: 'No', logprob: Math.log(0.3) }] }] }, finish_reason: 'stop' }] })
    + chunk({ choices: [], usage: { total_tokens: 7 } }) + 'data: [DONE]\n\n';
  const gateway = new Gateway({ settings: () => ({ lmStudio: { baseUrl: 'http://x', model: 'm' } }), fetchImpl: async () => new Response(sse, { headers: { 'content-type': 'text/event-stream' } }) });
  const heard = [];
  const body = gateway.buildBody({ messages: [], temperature: 0, maxTokens: 10, thinking: true, inspect: true });
  assert.equal(body.stream, true); assert.equal(body.logprobs, true); assert.equal('reasoning_effort' in body, false);
  const { json } = await gateway.post(body, { onDelta: d => heard.push(d) });
  assert.equal(json.choices[0].message.content, 'Yes'); assert.equal(json.choices[0].message.reasoning_content, 'Hmm');
  assert.equal(json.usage.total_tokens, 7); assert.equal(heard.at(-1).text, 'Yes');
  assert.deepEqual(weighedWords(json.choices[0].logprobs), [['Yes', 0.6, [['No', 0.3]]]]);
});

test('a note remembers which request made it', () => {
  assert.equal(cleanData({ notes: [{ text: 'a', runId: 'run_1' }] }).notes[0].runId, 'run_1');
});
