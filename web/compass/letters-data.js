// A letter to yourself (user, 2027-01-02): written now, sealed, and opened on the day you set. No DOM.
// { id, text, opens: 'YYYY-MM-DD', sealed: ms when it was sealed (0 = still being written), opened: ms, gone, at }

export const newLetter = now => ({ id: `l${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, text: '', opens: '', sealed: 0, opened: 0, at: now });
/** Two copies of the letters as one: for each letter, the one changed last. */
export function mergeLetters(a = [], b = []) {
  const map = new Map(a.map(l => [l.id, l]));
  for (const l of b) if (!map.has(l.id) || (l.at || 0) > (map.get(l.id).at || 0)) map.set(l.id, l);
  return [...map.values()];
}
export const live = list => list.filter(l => !l.gone);
export const draftOf = list => live(list).find(l => !l.sealed);
/** Sealed letters, the one that opens soonest first. */
export const sealed = list => live(list).filter(l => l.sealed).sort((x, y) => x.opens.localeCompare(y.opens));
/** Its day has come. `today` is 'YYYY-MM-DD'. */
export const isDue = (l, today) => !!l.sealed && !l.gone && l.opens <= today;
export const waiting = (list, today) => sealed(list).filter(l => isDue(l, today) && !l.opened);
