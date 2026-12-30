// The timeline's numbers, no DOM (web/loglines.js draws them). Times are milliseconds. Tested in test/loglines.test.js.

/** Each column shows eight times as long as the one on its left: about a day, a week, two months, a year and more. */
export const STEP = 8;
export const COLUMNS = 4;
export const HOUR = 3600000, DAY = 24 * HOUR;
/** How long each column shows, when the first one shows `first`. */
export const spans = first => Array.from({ length: COLUMNS }, (_, i) => first * STEP ** i);

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
/**
 * Column `moved` has a new middle. The others follow only as far as they must, so that every column still shows all of
 * what its neighbour on the left shows (its window stays in view).
 */
export function follow(centres, span, moved) {
  const out = [...centres];
  const room = i => (span[i] - span[i - 1]) / 2;
  for (let i = moved + 1; i < out.length; i++) out[i] = clamp(out[i], out[i - 1] - room(i), out[i - 1] + room(i));
  for (let i = moved; i > 0; i--) out[i - 1] = clamp(out[i - 1], out[i] - room(i), out[i] + room(i));
  return out;
}

/** The share of [from, to) taken by the timed items, counting hours that overlap once. */
export function busy(items, from, to) {
  const spans_ = items.filter(x => !x.allDay && !x.due && x.end > from && x.start < to).map(x => [Math.max(from, +x.start), Math.min(to, +x.end)]).sort((a, b) => a[0] - b[0]);
  let total = 0, until = from;
  for (const [a, b] of spans_) { if (b <= until) continue; total += b - Math.max(a, until); until = b; }
  return total / (to - from);
}
