// Loads Throughline's questions: reads docs/THROUGHLINE-NET.md and writes web/compass/map-net.js from it.
// Run after editing the questions:  node scripts/throughline-net.js
import fs from 'node:fs';
import { TYPES, AGES } from '../web/compass/map-data.js';

const at = path => new URL(`../${path}`, import.meta.url);
const text = fs.readFileSync(at('docs/THROUGHLINE-NET.md'), 'utf8').replace(/\r/g, '');
const ZONE = { P: 'p', T: 't', F: 'f', R: 'r' };
const CARD = /^([PTFR]\d{1,3}) · (\w+) · (.*)$/;

// the cluster index at the end: a card it names belongs to that group, whether or not its own line says so
const grouped = new Map();
for (const [, tag, ids] of text.matchAll(/^\* `([\w-]+)`: ([PTFR\d, ]+)$/gm)) for (const id of ids.split(', ')) grouped.set(id.trim(), tag);

const seeds = [], links = [], odd = [];
for (const line of text.split('\n')) {
  const m = CARD.exec(line.trim());
  if (!m) { if (/^[PTFR]\d/.test(line.trim())) odd.push(`not read as a card: ${line.trim().slice(0, 60)}`); continue; }
  const [, id, type, rest] = m;
  const [ask, after = ''] = rest.split(' why → ');
  const [why, ...marks] = after.split(' · ');
  const seed = { id, zone: ZONE[id[0]], type, ask: ask.trim() };
  if (!TYPES[type]) odd.push(`${id}: there is no kind "${type}"`);
  else if (!TYPES[type].zones.includes(seed.zone)) odd.push(`${id}: "${type}" is not a kind this day offers under Add`);
  if (/^[PTFR]\d+$/.test(why)) { links.push([id, why, 'linked']); odd.push(`${id}: its why is just "${why}", taken as a link`); }
  else if (why.trim()) seed.why = why.trim();
  for (const mark of marks) {
    let x;
    if ((x = /^(.+?) (→|←) ([PTFR]\d+(?:, [PTFR]\d+)*)$/.exec(mark))) for (const to of x[3].split(', ')) links.push(x[2] === '→' ? [id, to, x[1]] : [to, id, x[1]]);
    else if ((x = /^tag: `(.+)`$/.exec(mark))) seed.tag = x[1];
    else if ((x = /^alt: (.+)$/.exec(mark))) seed.alt = x[1];
    else odd.push(`${id}: not read "${mark}"`);
  }
  if (!seed.tag && grouped.has(id)) seed.tag = grouped.get(id);
  if (seeds.some(s => s.id === id)) odd.push(`${id}: used twice, the second is left out`);
  else seeds.push(seed);
}
if (!seeds.length) throw new Error('No cards found: a card is one line, "P01 · event · The question? why → The why?"');

const have = new Set(seeds.map(s => s.id)), seen = new Set(), kept = [];
for (const [a, b, rel] of links) {
  if (!have.has(a) || !have.has(b)) { odd.push(`link ${a} - ${b}: no such card`); continue; }
  const key = [a, b].sort().join('~');
  if (a === b || seen.has(key)) continue;
  seen.add(key); kept.push([a, b, rel]);
}
for (const id of Object.keys(AGES)) if (!have.has(id)) odd.push(`${id} is gone but still has ages in web/compass/map-data.js (AGES)`);

const q = v => `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const obj = s => `  { ${Object.entries(s).map(([k, v]) => `${k}: ${q(v)}`).join(', ')} },`;
fs.writeFileSync(at('web/compass/map-net.js'), `// The question net (user, 2026-12-29): the cards the map is covered in before anything is written, and how one leads to
// the next. Made from docs/THROUGHLINE-NET.md by scripts/throughline-net.js: edit that file, not this one. A question
// becomes a node once it is answered.
export const SEEDS = [
${seeds.map(obj).join('\n')}
];

/** [from, to, word]: shown when a card is picked. They are the net's, not the person's: nothing here counts as a link. */
export const NET = [
${kept.map(l => `  [${l.map(q).join(', ')}],`).join('\n')}
];
`);
console.log(`${seeds.length} cards, ${kept.length} links written to web/compass/map-net.js`);
if (odd.length) console.log(`\nWorth a look:\n${odd.map(o => `  ${o}`).join('\n')}`);
