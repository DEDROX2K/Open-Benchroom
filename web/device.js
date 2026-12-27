// Phone detection. Canvases are for the web and the desktop app only; on a phone the app shows documents and
// workbenches (and Home, Settings) and keeps canvases out of sight.
const q = typeof matchMedia === 'function' ? matchMedia('(max-width: 700px), (hover: none) and (pointer: coarse)') : null;
// No model to talk to: phones never have one, and the web version only once a relay answers. app.js marks <html> with
// .no-ai then, and every [data-ai] control goes.
export const noAi = () => document.documentElement.classList.contains('no-ai');

export const isPhone = () => !!q?.matches;
