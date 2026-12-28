// The Benchroom head as code. Its eye changes shape in a loop, one whole frame at a time (light.css). Add an eye to
// EYES (and a frame to the keyframes) for a new variation.
const HEAD = 'M0 22.3455V58H25.9638V45.5H48.2052V32.6751H58.0006C58.0006 19.2745 59.5486 0 28.0012 0C7.15572 0 0 11.4574 0 22.3455Z';
const EYES = [
  'M37.6 9.7C31.19 9.7 26 14.89 26 21.3C26 27.71 31.19 32.9 37.6 32.9C44.01 32.9 49.2 27.71 49.2 21.3C49.2 14.89 44.01 9.7 37.6 9.7Z',
  'M34.939 10.085C34.853 8.611 36.973 8.283 37.336 9.714L38.318 13.598C38.571 14.593 39.864 14.849 40.476 14.026L42.867 10.811C43.747 9.625 45.582 10.737 44.94 12.067L43.197 15.674C42.751 16.598 43.577 17.626 44.575 17.389L48.472 16.462C49.909 16.121 50.6 18.152 49.254 18.758L45.599 20.4C44.664 20.821 44.636 22.14 45.553 22.6L49.134 24.395C50.454 25.057 49.679 27.057 48.258 26.655L44.402 25.565C43.415 25.286 42.546 26.278 42.953 27.22L44.542 30.897C45.128 32.253 43.248 33.286 42.417 32.065L40.165 28.752C39.589 27.903 38.284 28.105 37.991 29.088L36.845 32.927C36.421 34.342 34.317 33.925 34.466 32.455L34.87 28.47C34.975 27.449 33.846 26.765 32.99 27.33L29.643 29.533C28.41 30.346 27.065 28.673 28.125 27.643L30.996 24.85C31.732 24.135 31.307 22.886 30.288 22.768L26.308 22.305C24.842 22.135 24.887 19.989 26.36 19.881L30.355 19.587C31.379 19.512 31.856 18.282 31.151 17.536L28.4 14.624C27.386 13.551 28.799 11.937 29.998 12.8L33.247 15.143C34.08 15.743 35.235 15.108 35.174 14.084L34.939 10.085Z',
  'M35.212 11.718C35.345 10.801 36.586 10.609 36.99 11.444L40.3 18.276C40.464 18.614 40.813 18.823 41.188 18.806L50.12 18.42C51.243 18.371 51.491 19.976 50.405 20.269L41.774 22.598C41.411 22.696 41.142 23 41.088 23.371L39.996 30.884C39.862 31.802 38.622 31.994 38.217 31.159L34.908 24.327C34.744 23.989 34.396 23.78 34.02 23.797L25.088 24.183C23.965 24.232 23.717 22.627 24.802 22.334L33.434 20.005C33.796 19.907 34.066 19.603 34.12 19.232L35.212 11.718Z',
  'M33.704 9.65C33.766 8.912 34.729 8.654 35.152 9.262L38.888 14.643C39.109 14.96 39.531 15.071 39.883 14.904L45.863 12.075C46.54 11.755 47.242 12.451 46.919 13.121L44.062 19.042C43.893 19.391 44.005 19.808 44.326 20.027L49.761 23.726C50.375 24.144 50.115 25.098 49.369 25.159L42.776 25.699C42.387 25.731 42.077 26.038 42.044 26.423L41.499 32.951C41.438 33.689 40.475 33.948 40.052 33.339L36.316 27.958C36.094 27.641 35.673 27.53 35.32 27.697L29.34 30.526C28.664 30.846 27.961 30.15 28.285 29.481L31.142 23.559C31.31 23.21 31.198 22.793 30.877 22.574L25.442 18.875C24.828 18.457 25.088 17.503 25.835 17.442L32.428 16.902C32.817 16.87 33.126 16.563 33.159 16.178L33.704 9.65Z',
];

/** The head for the small loader (loading.js): the user's orange, with the eye in their green, changing frame by frame. */
export const loaderHead = height => `<svg class="lg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 58.5 58" width="${height}" height="${height}" aria-hidden="true"><path d="${HEAD}" fill="#FF3B00"/>${EYES.map((eye, i) => `<path class="lg-f lg-f${i}" d="${eye}" fill="#9CFF66"/>`).join('')}</svg>`;

// The app's mark (user, 2026-12-28): the same head, its neck running off the bottom of a tile. Drawn in a 180 box, for
// the browser tab's icon.
const TILE_HEAD = 'M25 180V76C25 44 45 18.5 92 18.5C168 18.5 165 67 165 102H142V140H88V180Z';
// the eyes above, moved and sized to where the tile's eye sits
const TILE_EYES = EYES.map(d => { let n = 0; return d.replace(/-?\d+(\.\d+)?/g, v => +(Number(v) * 2.474 + (n++ % 2 ? 13.8 : 32.5)).toFixed(2)); });

/** The mark on a coloured ground, still, for the browser's tab. */
export const tileIcon = ground => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180"><rect width="180" height="180" fill="${ground}"/><path d="${TILE_HEAD}${TILE_EYES[0]}" fill-rule="evenodd"/></svg>`)}`;

/** The head as an SVG string: one path a frame, only one showing at a time. */
export function logoSvg({ height = 24, fill = 'currentColor' } = {}) {
  const frames = EYES.map((eye, i) => `<path class="lg-f lg-f${i}" d="${HEAD}${eye}" fill-rule="evenodd" fill="${fill}"/>`).join('');
  const w = Math.round(height * 58.5 / 58);
  return `<svg class="lg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 58.5 58" width="${w}" height="${height}" aria-hidden="true">${frames}</svg>`;
}
