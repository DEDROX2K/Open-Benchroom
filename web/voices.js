// Voices: the angles a thought is grown into (Against, Beyond, Dark side …). The chips on the home screen are the
// active voices: each Send asks every one of them. The list of voices and which are active are kept in this browser.
const LIB_KEY = 'benchroom.voices', ACTIVE_KEY = 'benchroom.voices.active';

export const DEFAULT_VOICES = [
  { id: 'against', name: 'Against', color: '#8fa8c8', prompt: 'Take the complete opposite position, with conviction. Argue the strongest case against it: risks, hidden costs, failure modes, blind spots, wrong assumptions, counter-evidence. Do not hedge, agree, or present both sides.' },
  { id: 'beyond', name: 'Beyond', color: '#e2b26b', prompt: 'Take it further, optimistically: the bigger vision, adjacent ideas, unexpected angles, what the best-case version looks like. Make the last bullet a concrete first step to start today.' },
  { id: 'ethical', name: 'Ethical', color: '#8cc08a', prompt: 'Find the most ethical way to pursue this: who it should serve, fairness, consent, honesty, and the long-term consequences for people and the world. Practical and specific, never preachy.' },
  { id: 'dark', name: 'Dark side', color: '#d8806e', prompt: 'Explore, candidly and without moralising, the unethical and illegal ways this could be pursued, exploited or abused: the shady shortcuts, manipulative tactics and loopholes someone might be tempted by. Name each one plainly, why it would work, and who gets hurt or which law it breaks. Stay at the level of ideas and strategies, not step-by-step instructions.' },
  { id: 'business', name: 'Business', color: '#6cc3b5', prompt: 'Find the business in this: who would pay, the business model, pricing, distribution, and the fastest route to the first paying customer. Use real numbers where you can.' },
  { id: 'soul', name: 'Soul', color: '#d99ac4', prompt: 'Look at how this could help the soul: meaning, wellbeing, connection, growth and healing, for the user and for others. Warm, grounded and specific, never vague or saccharine.' },
  { id: 'future', name: '10 years later', color: '#e07a9a', prompt: 'Imagine it is 10 years from now and this played out. Say what actually happened, what surprised everyone, and what you wish you had known.' },
];
const DEFAULT_ACTIVE = ['against', 'beyond', 'business'];

const read = (k, fallback) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fallback; } catch { return fallback; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: keep going */ } };

/** Every voice the user can pick: the built-in ones plus their own. */
export function library() {
  const own = read(LIB_KEY, []).filter(v => v && v.id && v.name && v.prompt);
  return [...DEFAULT_VOICES, ...own.filter(v => !DEFAULT_VOICES.some(d => d.id === v.id))];
}
export function addVoice({ name, prompt, color = '#b59cf0' }) {
  const id = `${String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'voice'}-${Math.random().toString(36).slice(2, 6)}`;
  const v = { id, name: String(name).trim().slice(0, 40), color, prompt: String(prompt).trim() };
  write(LIB_KEY, [...read(LIB_KEY, []), v]);
  return v;
}

/** The voices a new thought grows into, in order. */
export function activeVoices() {
  const lib = library(), ids = read(ACTIVE_KEY, DEFAULT_ACTIVE);
  return ids.map(id => lib.find(v => v.id === id)).filter(Boolean);
}
export function setActive(ids) { write(ACTIVE_KEY, [...new Set(ids)]); }

/** What a canvas keeps and the pipeline needs: no more than id, name, colour and instructions. */
export const snapshot = v => ({ id: v.id, name: v.name, color: v.color, prompt: v.prompt });
