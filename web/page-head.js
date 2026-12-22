// Around the title, as in a wiki: who wrote it, how long it takes to read, and reading it aloud.
import { h, icon, toast } from './ui.js';

export const initials = name => String(name || '').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || 'Y';
export const avatar = name => h('span.pg-avatar', { title: name, 'aria-label': name }, initials(name));

/** opts: { name, minutes(), text() -> the page as plain words } */
export function createByline({ name, minutes, text }) {
  const time = h('span');
  const speech = globalThis.speechSynthesis;
  let speaking = false;
  const label = h('span', 'Listen');
  const stop = () => { if (!speaking) return; speaking = false; label.textContent = 'Listen'; speech.cancel(); };
  const listen = () => {
    if (speaking) return stop();
    // Only a voice on this computer: the online ones would send the page away.
    const voices = speech.getVoices().filter(v => v.localService);
    const voice = voices.find(v => v.lang.startsWith(navigator.language.slice(0, 2))) || voices[0];
    const words = text().trim();
    if (!words) return toast('There is nothing to read yet.');
    if (!voice) return toast('This computer has no voice of its own to read with.');
    const u = new SpeechSynthesisUtterance(words);
    u.voice = voice; u.onend = u.onerror = () => { speaking = false; label.textContent = 'Listen'; };
    speech.cancel(); speech.speak(u); speaking = true; label.textContent = 'Stop';
  };
  const el = h('div.pg-byline', avatar(name), h('span', name), h('span.pg-by', h('span', { html: icon('clock', 14) }), time),
    speech && h('button.pg-by.pg-listen', { type: 'button', on: { click: listen } }, h('span', { html: icon('sound', 14) }), label));
  const update = () => { time.textContent = `${Math.max(1, minutes())} min read`; };
  update();
  return { el, update, stop };
}
