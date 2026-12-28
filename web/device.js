// Phone detection. Canvases are for the web and the desktop app only; on a phone the app shows documents and
// workbenches (and Home, Settings) and keeps canvases out of sight.
// Half of a split screen (split.js) is narrow, but it is no phone: it asks the whole window.
export const inPane = typeof window === 'object' && window.parent !== window && new URLSearchParams(window.location?.search).has('pane');
const q = typeof matchMedia === 'function' ? (inPane ? window.parent : globalThis).matchMedia('(max-width: 700px), (hover: none) and (pointer: coarse)') : null;
// No model to talk to: phones never have one, and the web version only once a relay answers. app.js marks <html> with
// .no-ai then, and every [data-ai] control goes.
export const noAi = () => document.documentElement.classList.contains('no-ai');

export const isPhone = () => !!q?.matches;
