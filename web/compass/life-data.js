// The Life timeline's data: moments on lines. No DOM; tested in test/compass.test.js. Screen: life.js.
// A moment is { id, lane, from, to, text, shape, icon?, color, at }. `from` and `to` are years with a fraction for the month
// (2003.5 is July 2003); `to` is null for a point in time. A removed one stays as { id, gone, at } so it can't come back.
export const COLORS = ['#D9D9D9', '#4CD313', '#00C875', '#3B7BD9', '#8B36D4', '#E23FDC', '#E03C34', '#FFC61A', '#2D2D2D'];
export const LIGHT = ['#D9D9D9', '#4CD313', '#00C875', '#FFC61A']; // dark words read on these
// what a colour says, in words
export const FEELINGS = [['#00C875', 'Great'], ['#4CD313', 'Good'], ['#3B7BD9', 'Calm'], ['#FFC61A', 'Proud'], ['#E23FDC', 'Love'], ['#8B36D4', 'Change'], ['#E03C34', 'Hard'], ['#2D2D2D', 'Dark'], ['#D9D9D9', 'Unsure']];
// what the first lines are called until you name them
export const LINE_NAMES = ['My life', 'Work', 'People', 'Places', 'Health'];
export const SHAPE_NAMES = { blob: 'Blob', flower: 'Flower', burst: 'Burst', hexagon: 'Hexagon', star: 'Star', circle: 'Circle', triangle: 'Triangle' };
// Pictures that can sit inside a point (names from ../icons-all.js).
export const ICONS = ['heart', 'home', 'book', 'briefcase', 'plane', 'car', 'gift', 'birthday', 'music', 'trophy', 'flag', 'rocket', 'first-aid', 'skull', 'fire', 'bolt', 'smile', 'frown', 'cat'];
export const MAX_LANES = 8;

export const emptyTimeline = () => ({ born: null, lanes: 2, moments: [], at: 0 });
export const liveMoments = t => (t?.moments || []).filter(m => !m.gone).sort((a, b) => a.from - b.from);

/** Two copies: each moment by itself, the newer one wins; the birth year and the lines go with the newer copy. */
export function mergeTimeline(a = emptyTimeline(), b = emptyTimeline()) {
  const map = new Map((a.moments || []).map(m => [m.id, m]));
  for (const m of b.moments || []) if (!map.has(m.id) || m.at > map.get(m.id).at) map.set(m.id, m);
  const s = (b.at || 0) > (a.at || 0) ? b : a;
  const names = s.names ?? a.names ?? b.names;
  return { born: s.born ?? a.born ?? b.born ?? null, lanes: Math.max(2, s.lanes || 2), ...(names && { names }), moments: [...map.values()], at: s.at || 0 };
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
