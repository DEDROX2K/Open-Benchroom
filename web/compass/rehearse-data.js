// Rehearsal Room: who you can practise with, and what the model on this computer is told. Pure, no DOM: used by the
// screen (rehearse.js) and by the module's route (modules/compass/index.js); tested in test/rehearse.test.js.
// Data: data.rehearse = { people: [person], pick }. What is said in a rehearsal is never part of it: it is not saved.
import { hasCrisis } from './safety.js';

/** The model the website suggests (site/index.html, "The model"). */
export const SUGGESTED = { name: 'Gemma 4 E4B OBLITERATED', search: 'OBLITERATUS/gemma-4-E4B-it-OBLITERATED', url: 'https://huggingface.co/OBLITERATUS/gemma-4-E4B-it-OBLITERATED' };
export const isSuggested = model => { const id = String(model || '').toLowerCase().replace(/[^a-z0-9]/g, ''); return id.includes('gemma4e4b') && id.includes('obliterated'); };

export const TONES = ['Calm', 'Warm', 'Cold', 'Formal', 'Blunt', 'Sarcastic', 'Impatient', 'Angry', 'Defensive', 'Dismissive', 'Guilt-tripping', 'Tearful', 'Anxious', 'Cheerful', 'Tired', 'Evasive'];
export const CHARACTER = ['Reasonable', 'Kind', 'Stubborn', 'Proud', 'Sensitive', 'Controlling', 'Passive-aggressive', 'Talks over you', 'Changes the subject', 'Plays the victim', 'Turns it back on you', 'Denies it happened', 'Goes quiet', 'Jokes it away', 'Wants to be right', 'Avoids conflict', 'Gives advice', 'Listens properly'];
export const LEVELS = ['They want this to go well', 'A little guarded', 'They push back', 'Hard work', 'As hard as they get'];

export const emptyRehearse = () => ({ people: [], pick: '', at: 0 });
export const newPartner = () => ({ id: `r${Math.random().toString(36).slice(2, 9)}`, name: '', relation: '', voice: '', tones: [], traits: [], level: 3, scene: '', goal: '', notes: '', at: Date.now(), made: Date.now() });
export const partners = r => (r?.people || []).filter(p => !p.gone).sort((a, b) => a.made - b.made);
/** One nobody has written anything about. */
export const blank = p => !['name', 'relation', 'voice', 'scene', 'goal', 'notes'].some(k => p[k]?.trim()) && !p.tones?.length && !p.traits?.length;
export function mergeRehearse(a, b) {
  const x = { ...emptyRehearse(), ...a }, y = { ...emptyRehearse(), ...b };
  const people = new Map(x.people.map(p => [p.id, p]));
  for (const p of y.people) if (!people.has(p.id) || p.at > people.get(p.id).at) people.set(p.id, p);
  const newer = y.at > x.at ? y : x;
  return { people: [...people.values()], pick: newer.pick, at: newer.at };
}

export const tokens = text => Math.ceil(String(text || '').length / 4); // the app's rough count: 4 characters a token
export const REPLY = 400; // tokens kept free for the answer
const ASSUMED = 4096;     // when LM Studio doesn't say how much the model holds
/** Pictures and link addresses mean nothing to the model. */
const plain = md => String(md || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

function brief(p, notes) {
  const name = p.name?.trim() || 'the other person';
  return [
    `This is a rehearsal. The user is practising a hard conversation, and you play ${name}${p.relation?.trim() ? `, who is their ${p.relation.trim()}` : ''}.`,
    `Speak only as ${name}, in the first person, as spoken words: usually one to four sentences. No narration, no stage directions, no advice, no comments about the rehearsal. Never speak for the user.`,
    'React the way this person really would, and do not give in just because the user asks well.',
    p.tones?.length ? `Tone: ${p.tones.join(', ').toLowerCase()}.` : '',
    p.traits?.length ? `Character: ${p.traits.join(', ').toLowerCase()}.` : '',
    p.voice?.trim() ? `How they talk: ${p.voice.trim()}` : '',
    `How hard they make it, from 1 to 5: ${p.level || 3} (${LEVELS[(p.level || 3) - 1].toLowerCase()}).`,
    p.scene?.trim() ? `The scene: ${p.scene.trim()}` : '',
    p.goal?.trim() ? `What the user is trying to say or get (you do not know this in advance; do not bring it up yourself): ${p.goal.trim()}` : '',
    notes ? `What is known about ${name}:\n${notes}` : '',
    'Never write sexual content. Never threaten physical violence, and never tell the user to hurt themself or that they would be better off gone, however the character feels.',
  ].filter(Boolean).join('\n');
}

/**
 * The messages for the next reply, fitted to what the model can hold: the notes are cut at the end if they alone are
 * too long, and the oldest turns are left out first. `said`: [{ who: 'me' | 'them', text }].
 */
export function messages(p, said, contextLength) {
  const room = (contextLength || ASSUMED) - REPLY - 200;
  let notes = plain(p.notes), cut = false;
  const most = Math.max(0, Math.floor(room * 0.65) - tokens(brief(p, ''))) * 4; // some of the room is for the talk itself
  if (notes.length > most) { notes = notes.slice(0, most); cut = true; }
  const system = brief(p, notes);
  let left = room - tokens(system);
  const kept = [];
  for (let i = said.length - 1; i >= 0; i--) {
    left -= tokens(said[i].text) + 4;
    if (left < 0 && kept.length) break;
    kept.unshift({ role: said[i].who === 'me' ? 'user' : 'assistant', content: said[i].text });
  }
  if (kept[0]?.role === 'assistant') kept.unshift({ role: 'user', content: '(The conversation begins.)' }); // most models want to be spoken to first
  return { messages: [{ role: 'system', content: system }, ...kept], cut, used: tokens(system), room, dropped: said.length - kept.filter(m => m.content !== '(The conversation begins.)').length };
}

/** Anything about this person or said to them that is on the safety list: it is never sent to the model. */
export const unsafe = (p, said = []) => [p.name, p.relation, p.voice, p.scene, p.goal, p.notes, ...said.filter(s => s.who === 'me').map(s => s.text)].some(hasCrisis);
/** A reply as it may be shown: no thinking, no name in front. */
export function reply(raw, name = '') {
  let text = String(raw || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  const lead = `${name.trim()}:`;
  if (name.trim() && text.toLowerCase().startsWith(lead.toLowerCase())) text = text.slice(lead.length).trim();
  return text.replace(/^["“]([\s\S]*)["”]$/, '$1').trim();
}
