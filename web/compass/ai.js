// The optional help from the model on this computer. With none connected, nothing here is shown.
import { api } from '../ui.js';

export const aiReady = host => host.state.status?.model?.state === 'loaded' && (host.state.serverless ? !!host.state.relay : host.has('compass'));
export const followUp = async (question, text) => (await api('/api/m/compass/ask', { method: 'POST', body: { question, text } })).question || '';
export const moreQuestions = async (stage, have) => (await api('/api/m/compass/cards', { method: 'POST', body: { stage, have } })).questions || [];
