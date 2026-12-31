// The Life timeline's data: moments on lines. No DOM; tested in test/compass.test.js. Screen: life.js.
// A moment is { id, lane, from, to, text, shape, color, tag?, at }; `tag` is [across, down] in pixels from its mark to
// where its name tag was put by hand. `from` and `to` are years with a fraction for the month
// (2003.5 is July 2003); `to` is null for a point in time. A removed one stays as { id, gone, at } so it can't come back.
// The tag colours of the user's design (2026-12-31), grey first: a moment is grey until a colour is chosen. A moment
// made before keeps the colour it has.
export const COLORS = ['#D9D9D9', '#2EE54B', '#A9FF4F', '#BDBDFB', '#E5A82F', '#FBA9F5', '#332EE0', '#FF5A57', '#000000', '#E8E22D', '#F4A6CC'];
// what a colour says, in words (the swatches' hover words)
export const FEELINGS = [['#D9D9D9', 'Unsure'], ['#2EE54B', 'Great'], ['#A9FF4F', 'Good'], ['#BDBDFB', 'Calm'], ['#E5A82F', 'Proud'], ['#FBA9F5', 'Love'], ['#332EE0', 'Change'], ['#FF5A57', 'Hard'], ['#000000', 'Dark'], ['#E8E22D', 'Lively'], ['#F4A6CC', 'Tender']];
// what the first lines are called until you name them
export const LINE_NAMES = ['My Life', 'Work', 'People', 'Places', 'Health'];
export const SHAPE_NAMES = { circle: 'Circle', dot: 'Dot', diamond: 'Diamond', burst: 'Scallop', star: 'Star', blob: 'Blob', flower: 'Flower', hexagon: 'Hexagon', triangle: 'Triangle' };
export const MAX_LANES = 8;

export const emptyTimeline = () => ({ born: null, lanes: 1, moments: [], at: 0 });
export const liveMoments = t => (t?.moments || []).filter(m => !m.gone).sort((a, b) => a.from - b.from);

/** Two copies: each moment by itself, the newer one wins; the birth year, the lines and the name go with the newer copy. */
export function mergeTimeline(a = emptyTimeline(), b = emptyTimeline()) {
  const map = new Map((a.moments || []).map(m => [m.id, m]));
  for (const m of b.moments || []) if (!map.has(m.id) || m.at > map.get(m.id).at) map.set(m.id, m);
  const s = (b.at || 0) > (a.at || 0) ? b : a;
  const names = s.names ?? a.names ?? b.names;
  const title = s.title ?? a.title ?? b.title;
  return { born: s.born ?? a.born ?? b.born ?? null, lanes: Math.max(1, s.lanes || 1), ...(names && { names }), ...(title != null && { title }), moments: [...map.values()], at: s.at || 0 };
}

export const snap = year => Math.round(year * 12) / 12;
/** "2003", or "2007/08" for a stretch that runs into another year. */
export const dateLabel = m => {
  const a = Math.floor(m.from + 1e-6), b = m.to == null ? a : Math.floor(m.to - 1e-6);
  return b > a ? `${a}/${String(b).slice(-2)}` : String(a);
};
/** The years on show, [from, to]: all of a life, the last few, or two years picked by hand (both included). */
export function rangeFor(choice, born, thisYear) {
  const end = thisYear + 1;
  if (typeof choice === 'number') return [Math.max(born, end - choice), end];
  if (Array.isArray(choice)) { const [x, y] = [...choice].sort((p, q) => p - q); return [Math.max(born, x), Math.min(end, y + 1)]; }
  return [born, end];
}
