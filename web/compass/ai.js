// The optional help from the model on this computer. With none connected, nothing here is shown.
import { api } from '../ui.js';

export const aiReady = host => host.state.status?.model?.state === 'loaded' && (host.state.serverless ? !!host.state.relay : host.has('compass'));
export const followUp = async (question, text) => (await api('/api/m/compass/ask', { method: 'POST', body: { question, text } })).question || '';
/** Rehearsal Room: what the other person says next. */
export async function rehearse(person, said, signal) {
  const r = await api('/api/m/compass/rehearse', { method: 'POST', body: { person, said }, signal });
  if (r.paused) throw new Error('something here is on the safety list, so it was not sent');
  if (r.failed) throw new Error(r.failed);
  return r.reply;
}
/** Node map: pairs the model thinks belong together, as places in the list sent. Nothing is linked until accepted. */
export async function suggestLinks(nodes, have) {
  const r = await api('/api/m/compass/links', { method: 'POST', body: { nodes, have } });
  if (r.failed) throw new Error(r.failed);
  return r.pairs || [];
}
export const moreQuestions = async (stage, have) => (await api('/api/m/compass/cards', { method: 'POST', body: { stage, have } })).questions || [];
