// Automatic titles and tags without a model: a title from the first line of what was written, and up to three
// tags from the words that come up most. Pure functions (tested in test/autotag.test.js).
const STOP = new Set(('about above after again also always among another because been before being between both could does doing done down during each ' +
  'either else even ever every from further gets give goes going gone have having here hers himself into itself just kind know like made make many ' +
  'maybe might more most much must need never next only onto other oursover really same should since some still such take than that their them then ' +
  'there these they thing things think this those though through under until upon very want well were what when where which while will with within ' +
  'without would your yours please write tell explain give help can how why who whom whose shall todo note notes first second third').split(' '));

/** A short title from the first sentence or heading of `text`; '' if there is nothing to go on. */
export function suggestTitle(text, max = 60) {
  const line = String(text || '').split('\n').map(l => l.replace(/^[#>*\-\s\d.)]+/, '').replace(/[*_`~]+/g, '').trim()).find(Boolean) || '';
  let t = line.split(/(?<=[.!?])\s/)[0].replace(/[.!?]+$/, '').replace(/\s+/g, ' ').trim();
  if (t.length > max) t = t.slice(0, max).replace(/\s+\S*$/, '') + '…';
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}

/** Up to `n` lowercase tags: the most repeated meaningful words (a word seen once only counts in a short text). */
export function suggestTags(text, n = 3) {
  const words = String(text || '').toLowerCase().replace(/https?:\/\/\S+/g, ' ').match(/[a-z][a-z'-]{3,}/g) || [];
  const count = new Map();
  for (const w of words) if (!STOP.has(w)) count.set(w, (count.get(w) || 0) + 1);
  const short = words.length < 40;
  return [...count].filter(([, c]) => c >= 2 || short).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, n).map(([w]) => w);
}
