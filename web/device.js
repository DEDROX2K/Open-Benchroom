// Phone detection. Canvases are for the web and the desktop app only; on a phone the app shows documents and
// workbenches (and Home, Settings) and keeps canvases out of sight.
const q = typeof matchMedia === 'function' ? matchMedia('(max-width: 700px), (hover: none) and (pointer: coarse)') : null;
export const isPhone = () => !!q?.matches;
