// Light and shadow: one quality, two sides, each backed by a moment from the person's life. No good or bad traits, no
// score. Pure, no DOM: tested in test/compass.test.js.
//
// Saved as a list of { id, helped, cost, at }. The four starting pairs keep their names here and are saved only once
// something is written in them. A pair the person adds also holds { light, shadow, pos }; a removed one stays as
// { id, gone, at } so that an older copy elsewhere can't bring it back.

export const STARTERS = [
  { id: 'persistence', light: 'Persistence', shadow: 'Stubbornness' },
  { id: 'care', light: 'Care', shadow: 'People pleasing' },
  { id: 'caution', light: 'Caution', shadow: 'Fear' },
  { id: 'ambition', light: 'Ambition', shadow: 'Never enough' },
];
/** `name` is the field that names a side, `moment` the field that holds what happened. */
export const SIDES = [
  { name: 'light', moment: 'helped', head: 'Light: where it helped', ask: n => `When did ${n} help you?` },
  { name: 'shadow', moment: 'cost', head: 'Shadow: where it cost', ask: n => `When did ${n} cost you something?` },
];

const said = t => !!String(t ?? '').trim();
export const isStarter = id => STARTERS.some(s => s.id === id);
export const blankPair = (id, pos) => ({ id, light: '', shadow: '', helped: '', cost: '', pos, at: 0 });
/** One the person added and then left with nothing in it at all. */
export const isEmpty = p => !isStarter(p.id) && !['light', 'shadow', 'helped', 'cost'].some(k => said(p[k]));

/** What the screen shows: the starting pairs, then the person's own in their order. */
export function livePairs(list) {
  const by = new Map((list || []).map(p => [p.id, p]));
  return [
    ...STARTERS.map(s => ({ helped: '', cost: '', at: 0, ...by.get(s.id), ...s })),
    ...(list || []).filter(p => !p.gone && !isStarter(p.id)).sort((a, b) => a.pos - b.pos),
  ];
}
export const hasMoment = list => livePairs(list).some(p => said(p.helped) || said(p.cost));
/** A place for a new pair right under `after`, or at the end. */
export function posAfter(list, after) {
  const own = livePairs(list).filter(p => !isStarter(p.id));
  const i = own.findIndex(p => p.id === after);
  if (i < 0 || i === own.length - 1) return (own.at(-1)?.pos || 0) + 1;
  return (own[i].pos + own[i + 1].pos) / 2;
}

/** A moment as plain words, for the few lines shown on its side of the pair. */
export const preview = md => String(md ?? '')
  .replace(/<!--[\s\S]*?-->|<[^>]+>/g, ' ')
  .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
  .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/^\s*(#{1,6}|>|[-*+]( \[[ xX]\])?|\d+\.)\s+/gm, '')
  .replace(/[*_~`]+/g, '')
  .replace(/\\(.)/g, '$1')
  .replace(/\s+/g, ' ')
  .trim();
