// The mascot reacts to the model: asleep with no model, idle blinking, "thinking" (eyes dart side to side) while a
// request runs, happy for a couple of seconds after one finishes. Two frames only, swapped every 450 ms: choppy on purpose.
import { mascotFrame } from './pixelart.js';
import { play } from './sound.js';

export function mountMascot(host, { px = 3 } = {}) {
  const el = document.createElement('button');
  el.className = 'mascot'; el.type = 'button'; el.title = 'Benchmate';
  let mood = 'idle', frame = 0, busy = 0, happyUntil = 0;
  const modelUp = () => (host.state.serverless ? !!host.state.relay : host.state.status?.model?.state === 'loaded');
  const pick = () => (busy > 0 ? 'thinking' : Date.now() < happyUntil ? 'happy' : modelUp() ? 'idle' : 'sleeping');
  const paint = () => { mood = pick(); el.innerHTML = mascotFrame(mood, frame, px); el.dataset.mood = mood; };
  const tick = setInterval(() => { frame ^= 1; paint(); }, 450);
  paint();
  const offs = [
    host.on('request.queued', () => { busy++; paint(); }),
    host.on('request.started', () => { if (!busy) busy = 1; paint(); }),
    host.on('run.finished', p => { busy = Math.max(0, busy - 1); if (p?.status !== 'error') happyUntil = Date.now() + 2500; paint(); }),
    host.on('status', paint), host.on('relay', paint),
  ];
  el.addEventListener('click', () => { happyUntil = Date.now() + 1500; paint(); play('select'); });
  el.cleanup = () => { clearInterval(tick); for (const o of offs) o?.(); };
  return el;
}
