// Blindspot's use of the model: one follow-up question, or a few new questions. The screens are in web/compass/, so the
// hosted web app has them too. Nothing written is logged, and text that mentions self-harm never reaches the model.
import { hasCrisis } from '../../web/compass/safety.js';
import { messages as rehearsal, unsafe, REPLY } from '../../web/compass/rehearse-data.js';
import { suggestMessages, parsePairs } from '../../web/compass/map-data.js';

const VOICE = `You are an AI model helping someone who is writing about their own life. Write in plain, short English.
Never write their answers for them. Never tell them what to do with their life. Never diagnose and never describe their character.
You may name what they did or avoided, using their own words. No praise, no comfort phrases, no moralising.`;

export const askMessages = (question, text) => [
  { role: 'system', content: `${VOICE}\nAsk exactly one open follow-up question about what they wrote, under 30 words. Reply with the question only.` },
  { role: 'user', content: `The question was: ${question}\n\nThey wrote:\n${text.slice(-4000)}` },
];
export const cardMessages = (stage, have) => [
  { role: 'system', content: `${VOICE}\nWrite 5 new open questions that help someone reflect on their ${stage}. Each under 20 words, one per line, no numbers. Do not repeat the questions given. Do not use wording from any published programme.` },
  { role: 'user', content: have.join('\n').slice(0, 4000) || 'No questions yet.' },
];
export const parseQuestions = reply => String(reply ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').split('\n')
  .map(l => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/^["“]+|["”]+$/g, '').replace(/\*\*/g, '').trim())
  .filter(l => l.endsWith('?') && l.length <= 200);

const bad = msg => Object.assign(new Error(msg), { status: 400 });

export function init(api) {
  // Rehearsal Room: the next thing the other person says. Nothing of it is kept here, and an error is handed back to the
  // screen rather than thrown, so that no part of the talk can reach the app's log.
  api.http.route('POST', 'rehearse', async ({ body }) => {
    const person = body?.person && typeof body.person === 'object' ? body.person : {};
    const said = (Array.isArray(body?.said) ? body.said : []).map(s => ({ who: s?.who === 'me' ? 'me' : 'them', text: String(s?.text || '') })).filter(s => s.text.trim());
    if (unsafe(person, said)) return { reply: '', paused: true };
    try {
      const { messages } = rehearsal(person, said, api.gateway.status().contextLength);
      return { reply: await api.gateway.chat(messages, { maxTokens: REPLY, temperature: 0.9, timeoutMs: 180000 }) };
    } catch (e) { return { reply: '', failed: String(e.message || 'No reply') }; }
  });
  // Node map: which of the person's notes show the same thing. A pair is only a suggestion until they accept it. As
  // with the rehearsal, an error is handed back rather than thrown, so none of the notes can reach the app's log.
  api.http.route('POST', 'links', async ({ body }) => {
    const nodes = (Array.isArray(body?.nodes) ? body.nodes : []).map(n => ({ zone: String(n?.zone || ''), type: String(n?.type || ''), title: String(n?.title || ''), text: String(n?.text || '') }));
    const have = (Array.isArray(body?.have) ? body.have : []).filter(p => Array.isArray(p) && p.length === 2).map(p => p.map(Number));
    if (nodes.length < 2) throw bad('Nothing to compare yet');
    if (nodes.some(n => hasCrisis(`${n.title}\n${n.text}`))) return { pairs: [], paused: true };
    try {
      const reply = await api.gateway.chat(suggestMessages(VOICE, nodes, have), { maxTokens: 300, temperature: 0.4, timeoutMs: 180000 });
      return { pairs: parsePairs(reply, nodes.length, have) };
    } catch (e) { return { pairs: [], failed: String(e.message || 'No reply') }; }
  });
  api.http.route('POST', 'ask', async ({ body }) => {
    const question = String(body?.question || ''), text = String(body?.text || '');
    if (!text.trim()) throw bad('Nothing written yet');
    if (hasCrisis(`${question}\n${text}`)) return { question: '', paused: true };
    const reply = await api.gateway.chat(askMessages(question, text), { maxTokens: 120, temperature: 0.6, timeoutMs: 90000 });
    return { question: parseQuestions(reply)[0] || '' };
  });
  api.http.route('POST', 'cards', async ({ body }) => {
    const stage = ['past', 'present', 'future'].includes(body?.stage) ? body.stage : '';
    if (!stage) throw bad('Which stage?');
    const have = (Array.isArray(body.have) ? body.have : []).map(String).filter(q => !hasCrisis(q));
    const reply = await api.gateway.chat(cardMessages(stage, have), { maxTokens: 300, temperature: 0.9, timeoutMs: 90000 });
    return { questions: parseQuestions(reply).slice(0, 5) };
  });
}
