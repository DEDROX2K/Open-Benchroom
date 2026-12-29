// The tab's icon: the head on a background that changes colour once a second. Only Firefox plays an animated GIF as a
// favicon (img/favicon.gif, made by scripts/favicon.js, shows its first frame elsewhere), so the tick is done here.
const COLOURS = ['#24CB71', '#F8C537', '#D98BC9', '#55CDDA', '#57DB87', '#FFAC2F'];
const HEAD = 'M0 22.3455V58H25.9638V45.5H48.2052V32.6751H58.0006C58.0006 19.2745 59.5486 0 28.0012 0C7.15572 0 0 11.4574 0 22.3455ZM37.6 9.7C31.19 9.7 26 14.89 26 21.3C26 27.71 31.19 32.9 37.6 32.9C44.01 32.9 49.2 27.71 49.2 21.3C49.2 14.89 44.01 9.7 37.6 9.7Z';

export function tickFavicon() {
  const link = document.querySelector('link[rel="icon"]');
  if (!link || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const frames = COLOURS.map(c => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><rect width="600" height="600" fill="${c}"/><g transform="translate(153.75 155) scale(5)"><path fill-rule="evenodd" d="${HEAD}"/></g></svg>`)}`);
  let n = 0;
  link.type = 'image/svg+xml';
  setInterval(() => { link.href = frames[++n % frames.length]; }, 1000);
}
