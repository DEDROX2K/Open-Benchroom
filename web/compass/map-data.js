// Node map: every answer is a node on one canvas, in Past, Present, Future and the Reckoning, and any node can link to
// any other. Only the person makes a link; the local model may suggest one, which counts once they accept it. Pure, no
// DOM: tested in test/compass.test.js.
//
// Saved in Compass.compass as `map`: { started, nodes: [{ id, zone, type, when, title, text, tag, alt, ask, x, y, at }],
// links: [{ id, a, b, rel, at }], spots: [{ id, x, y, at }] }, a spot being where a question not yet answered was moved to. A removed node or link stays as { id, gone, at } so that an older copy elsewhere
// can't bring it back.

import { SEEDS, NET } from './map-net.js';
export { SEEDS, NET };

export const ZONES = [
  { id: 'p', name: 'Past', day: 1 },
  { id: 't', name: 'Present', day: 2 },
  { id: 'f', name: 'Future', day: 3 },
  { id: 'r', name: 'Reckoning', day: 4 },
];
export const zoneOf = id => ZONES.find(z => z.id === id) || ZONES[0];

/** What a node can be. There is no kind for what went well: this map is for what went wrong and what is missing. */
export const TYPES = {
  context: { icon: 'node-context', name: 'Context', zones: 'pt', ask: 'Where did you come from, and what was expected of you?' },
  event: { icon: 'node-event', name: 'Event', zones: 'ptr', ask: 'What did you do, or not do?' },
  cost: { icon: 'node-cost', name: 'Cost', zones: 'ptfr', ask: 'What did it cost you, or someone else?' },
  excuse: { icon: 'node-excuse', name: 'Excuse', zones: 'ptfr', ask: 'What did you tell yourself?' },
  flip: { icon: 'node-flip', name: 'Flip', zones: 'ptfr', ask: 'What good name do you give this failure?' },
  turn: { icon: 'node-turn', name: 'Turning point', zones: 'ptfr', ask: 'Where could you have made another move?' },
  repeat: { icon: 'node-repeat', name: 'Repeat', zones: 'ptfr', ask: 'What keeps happening, in more than one place?' },
  aim: { icon: 'node-aim', name: 'Aim', zones: 'fr', ask: 'What will be true if this goes as you want?' },
  gap: { icon: 'node-gap', name: 'Gap', zones: 'tfr', ask: 'What is missing: a first step, a person, a date?' },
};
export const typesFor = zone => Object.keys(TYPES).filter(t => TYPES[t].zones.includes(zone));

/** The questions asked before the net (map-net.js): cards answered then still say what they were asked. */
export const WAS = {
  's.from': 'Where did you come from, and what was expected of you?',
  's.stopped': 'What did you stop doing that you needed to do?',
  's.hid': 'What did you hide, and from whom?',
  's.cost': 'What did that cost you?',
  's.yes': 'What do you say yes to, and then avoid?',
  's.later': 'What are you putting off, and what do you say about it?',
  's.strength': 'Which failure do you call a strength?',
  's.again': 'What keeps happening, then and now?',
  's.finish': 'What one thing will you finish?',
  's.step': 'Which aim has no first step written?',
  's.refuse': 'Which sentence do you refuse to keep saying?',
  's.week': 'What happened this week that you would rather not write?',
  's.move': 'What could you still do about it?',
  P01: 'Who ran the house when you were small, and what was never allowed to be said there?',
  P02: 'What did you learn was dangerous to say out loud at home?',
  P03: 'What did the adults praise you for, and what did they never mention?',
  P04: 'What did you stop saying out loud before you were ten?',
  P05: 'Who did you stop asking for help, and what did that cost you in the next five years?',
  P06: 'What do you call that silence now?',
  P07: 'Which subject did you quietly give up on, and in which year?',
  P08: 'What did you tell the adult who asked why you\'d dropped it?',
  P12: 'Which result or report did you keep out of sight?',
  P13: 'What did you tell yourself that mark would mean?',
  P14: 'When did you first lie to get out of trouble?',
  P15: 'Who paid for that lie, and did they ever find out?',
  P32: '"I\'ll sort it later." When did later first appear in your life?',
  P33: 'What did you call avoidance at school?',
  P34: 'Which test or course did you skip or fail, and what did you say afterwards?',
  P35: '"It was the teacher." What did you do to test that?',
  P36: 'Where could you have asked for a different route, and didn\'t?',
  P37: 'Which adult did you wish would ask you the real question?',
  P38: 'What did you promise yourself at sixteen that was gone by eighteen?',
  P39: 'Who believed you, and what happened when they stopped being able to?',
  P40: 'What was your first "I\'ll start Monday"?',
};

/** The four colours, which are also what can be shown on its own. */
export const FILTERS = [
  { id: 'all', name: 'All' },
  { id: 'happened', name: 'Happened', types: ['context', 'event', 'repeat'] },
  { id: 'cost', name: 'Cost', types: ['cost'] },
  { id: 'story', name: 'Story', types: ['excuse', 'flip'] },
  { id: 'ahead', name: 'Ahead', types: ['turn', 'aim', 'gap'] },
];

// ---------- when ----------
/** The choices for when something was, oldest first. The card keeps the words; the timeline is laid out in this order. */
export const PERIODS = ['Some time back', 'Childhood, 0 to 12', 'Teens, 13 to 17', 'Age 18 to 24', 'Age 25 to 34', 'Age 35 and over', 'Past few years',
  'This year', 'Now', 'This week', 'Next three months', 'Later this year', 'In one to three years', 'Some day'];
const BY_ZONE = { p: 'Some time back', t: 'Now', f: 'Some day', r: 'This week' };
/** Which of PERIODS a card belongs to: the chosen one, else read out of older free words, else its zone's. */
export function periodOf(n) {
  const said = String(n?.when || '').trim().toLowerCase();
  const exact = PERIODS.find(p => p.toLowerCase() === said);
  if (exact) return exact;
  const age = /age\s*(\d+)/.exec(said);
  if (age) return PERIODS[age[1] <= 12 ? 1 : age[1] <= 17 ? 2 : age[1] <= 24 ? 3 : age[1] <= 34 ? 4 : 5];
  if (/week|yesterday|today/.test(said)) return 'This week';
  if (/last \d+ (year|month)|recent|past few/.test(said)) return 'Past few years';
  if (/this year/.test(said)) return 'This year';
  if (/\bnow\b|pattern|current/.test(said)) return 'Now';
  return BY_ZONE[n?.zone] || 'Now';
}

// ---------- your own years ----------
/** The ages a question is about, where it says: its card starts with those years once the birth year is known. None of
 *  today's questions does (the childhood ones went, user, 2026-12-30). */
export const AGES = {};
/** "2005 to 2009 · age 7 to 11" for a card: the years, and how old you were, or are not yet. */
export function whenText(born, from, to, today = '') {
  const span = (a, b) => (a === b ? `${a}` : `${a}–${b}`);
  const now = Number(today.slice(0, 4)) || Infinity;
  return from > now ? span(from, to) : `${span(from, to)} · age ${span(from - born.y, to - born.y)}`;
}
/** The years a card's words name: [first, last], or null. */
export function yearsOf(text) {
  const m = /\b((?:19|20)\d\d)(?:\s*[–-]\s*((?:19|20)\d\d))?\b/.exec(String(text || ''));
  return m ? [Number(m[1]), Number(m[2] || m[1])] : null;
}

const FROM_AGE = { 'Childhood, 0 to 12': 0, 'Teens, 13 to 17': 13, 'Age 18 to 24': 18, 'Age 25 to 34': 25, 'Age 35 and over': 35 };
/** The year a card stands at on the timeline, from whatever it says about when; null when nothing does. */
export function yearOn(n, born, today) {
  const now = Number(today.slice(0, 4)), said = String(n.when || '');
  const years = yearsOf(said);
  if (years) return years[0];
  const age = /age\s*(\d+)/i.exec(said);
  const period = said && periodOf(n);
  if (born && age && !(period in FROM_AGE && said === period)) return born.y + Number(age[1]);
  if (born && period in FROM_AGE) return born.y + FROM_AGE[period];
  if (period === 'Past few years') return now - 3;
  if (period === 'In one to three years') return now + 1;
  if (['This year', 'Now', 'This week', 'Next three months', 'Later this year'].includes(period)) return now;
  if (!said && (n.zone === 't' || n.zone === 'r')) return now;
  return null;
}

export const emptyMap = () => ({ started: '', nodes: [], links: [], spots: [], born: null, step: null }); // step: the one next action the map ends on

const newest = (a = [], b = []) => {
  const map = new Map(a.map(r => [r.id, r]));
  for (const r of b) if (!map.has(r.id) || r.at > map.get(r.id).at) map.set(r.id, r);
  return [...map.values()];
};
/** Two copies (this computer and Drive): the newer of each node and link wins; the earlier first day is the first day. */
export function mergeMap(a = emptyMap(), b = emptyMap()) {
  const starts = [a.started, b.started].filter(Boolean).sort();
  const step = [a.step, b.step].filter(Boolean).sort((x, y) => y.at - x.at)[0] || null;
  return { started: starts[0] || '', nodes: newest(a.nodes, b.nodes), links: newest(a.links, b.links), spots: newest(a.spots, b.spots), born: [a.born, b.born].filter(Boolean).sort((x, y) => y.at - x.at)[0] || null, step };
}

// ---------- flows: more than one board (user's tester, 2026-12-30) ----------
// The first board is data.map, as it always was. Others are in data.flows as { id, name, made, at, gone, map }; the
// first has an entry there too (id 'first', no map) once it is renamed or deleted.
export const FIRST = 'first';
export function flowList(data) {
  const all = data.flows || [], first = all.find(f => f.id === FIRST);
  return [{ id: FIRST, name: 'My first flow', ...first, map: data.map || emptyMap() }, ...all.filter(f => f.id !== FIRST).sort((a, b) => a.made - b.made)].filter(f => !f.gone);
}
export function mergeFlows(a = [], b = []) {
  const map = new Map(a.map(f => [f.id, f]));
  for (const f of b) {
    const mine = map.get(f.id);
    if (!mine) { map.set(f.id, f); continue; }
    const newer = (f.at || 0) > (mine.at || 0) ? f : mine;
    map.set(f.id, mine.map || f.map ? { ...newer, map: mergeMap(mine.map, f.map) } : newer);
  }
  return [...map.values()];
}

export const liveNodes = map => (map?.nodes || []).filter(n => !n.gone);
export const linkId = (a, b) => [a, b].sort().join('~');
/** Links between two nodes that are both still there. */
export function liveLinks(map, nodes = liveNodes(map)) {
  const have = new Set(nodes.map(n => n.id));
  return (map?.links || []).filter(l => !l.gone && have.has(l.a) && have.has(l.b) && l.a !== l.b);
}

/** The net's links between what is on the board: a question's end moves to the card that answered it. */
export function netOf(nodes, net = NET) {
  const at = new Map(nodes.filter(n => n.ask).map(n => [n.ask, n.id]));
  return net.map(([a, b, rel]) => { const x = at.get(a) || a, y = at.get(b) || b; return { id: linkId(x, y), a: x, b: y, rel }; });
}

// ---------- the days ----------
const dayNumber = s => { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
/** Which day of the map today is, 1 to 4: a zone opens on its day, and stays open. */
export function dayOf(started, today) {
  if (!started) return 1;
  return Math.min(ZONES.length, Math.max(1, dayNumber(today) - dayNumber(started) + 1));
}
export const isOpen = (zone, day) => zoneOf(zone).day <= day;

// ---------- links ----------
export const isFlip = (link, byId) => byId.get(link.a)?.type === 'flip' || byId.get(link.b)?.type === 'flip';
/** The word a link starts with, from what it joins: the person can write their own over it. */
export function relFor(a, b) {
  const t = b.type;
  if (t === 'cost') return 'caused';
  if (t === 'excuse') return 'excused by';
  if (t === 'flip') return 'retold as';
  if (t === 'turn') return 'turned on';
  if (t === 'repeat') return 'repeated in';
  if (t === 'gap') return 'left open';
  return a.type === t && t === 'excuse' ? 'repeated as' : 'linked';
}
export const linksOf = (links, id) => links.filter(l => l.a === id || l.b === id);
export const otherEnd = (link, id) => (link.a === id ? link.b : link.a);

/** What is shown under a filter: the ids of the nodes. */
export function shownBy(filter, nodes) {
  const types = FILTERS.find(f => f.id === filter)?.types;
  return new Set(nodes.filter(n => !types || types.includes(n.type)).map(n => n.id));
}

// ---------- walking a chain: one card's story, a card at a time ----------
const STARTS = new Set(['event', 'context']), AFTER = ['cost', 'excuse', 'flip', 'turn', 'gap', 'aim'];
/**
 * Everything wired to a card, in the order it is told: an event, then what it cost, the excuse, the good name, the
 * turning point; the picked card's own event first, then the others, and what repeats at the end. Returns ids.
 */
export function chain(id, nodes, links) {
  const byId = new Map(nodes.map(n => [n.id, n]));
  if (!byId.has(id)) return [];
  const beside = x => linksOf(links, x).map(l => byId.get(otherEnd(l, x))).filter(Boolean);
  const all = new Set([id]);
  for (const x of all) for (const n of beside(x)) all.add(n.id); // a set grows as it is walked
  const order = (a, b) => ZONES.indexOf(zoneOf(a.zone)) - ZONES.indexOf(zoneOf(b.zone)) || (a.made || 0) - (b.made || 0);
  const mine = [...all].map(x => byId.get(x)).sort(order);
  const family = head => { // what hangs off an event, without crossing into another one
    const got = new Set([head.id]);
    for (const x of got) for (const n of beside(x)) if (!STARTS.has(n.type) && n.type !== 'repeat') got.add(n.id);
    got.delete(head.id);
    return [head, ...[...got].map(x => byId.get(x)).sort((a, b) => AFTER.indexOf(a.type) - AFTER.indexOf(b.type) || order(a, b))];
  };
  const families = mine.filter(n => STARTS.has(n.type)).map(family);
  families.sort((a, b) => b.some(n => n.id === id) - a.some(n => n.id === id));
  const told = new Set(families.flat().map(n => n.id));
  const rest = mine.filter(n => !told.has(n.id)).sort((a, b) => (a.type === 'repeat') - (b.type === 'repeat') || order(a, b));
  return [...new Set([...told, ...rest.map(n => n.id)])];
}

// ---------- what the ledger counts: what is there, never what it means ----------
export const tagOf = n => String(n?.tag || '').trim().toLowerCase();
/** Excuses that come back: tag -> the nodes that carry it, for tags used more than once. */
export function clusters(nodes) {
  const by = new Map();
  for (const n of nodes) { const t = tagOf(n); if (t) by.set(t, [...(by.get(t) || []), n]); }
  return [...by].filter(([, list]) => list.length > 1).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
}
/** The failures retold as something better: [what happened, what it was called]. */
export function flips(nodes, links) {
  const byId = new Map(nodes.map(n => [n.id, n]));
  return links.filter(l => isFlip(l, byId)).map(l => {
    const a = byId.get(l.a), b = byId.get(l.b);
    return a.type === 'flip' && b.type !== 'flip' ? [b, a] : [a, b];
  });
}
export const repeats = (nodes, links) => nodes.filter(n => n.type === 'repeat').map(n => [n, linksOf(links, n.id).length]);

// ---------- where everything stands ----------
export const NODE_W = 272, NODE_H = 152;
// wide gutters and tall gaps (user, 2026-12-28): each wire gets its own run, and the cards have room
const GAP = 120, INNER = 208, EDGE = 96, TOP = 112, COLS = 4;
export const ZONE_W = EDGE * 2 + NODE_W * COLS + INNER * (COLS - 1);
const hash = s => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

/**
 * Cards that lead to one another are one web (user, 2026-12-29): a card, and to its right what it leads to, so each
 * wire is short and can be followed. The webs are packed into the zone's columns wherever there is room highest up, and
 * every card sits a little off the grid, so they read as separate things rather than a list. A card the person has
 * moved stays where they put it. Returns { at: Map(id -> {x, y}), width, height }. `items` are cards and unanswered
 * questions, in the order they were made.
 */
export function layout(items, links) {
  const STEP = 72;
  const at = new Map();
  let height = TOP;
  ZONES.forEach((zone, z) => {
    const mine = items.filter(n => n.zone === zone.id);
    const byId = new Map(mine.map(n => [n.id, n]));
    const near = new Map(mine.map(n => [n.id, []])), led = new Set();
    for (const l of links) {
      if (!byId.has(l.a) || !byId.has(l.b) || l.a === l.b) continue;
      near.get(l.a).push(l.b); near.get(l.b).push(l.a); led.add(l.b);
    }
    const seen = new Set(), used = Array(COLS).fill(0); // how many rows each column has taken
    // a web is read from a card nothing leads to, where it has one
    for (const root of [...mine.filter(n => !led.has(n.id)), ...mine]) {
      if (seen.has(root.id)) continue;
      // who hangs off whom, nearest first
      const kids = new Map(), queue = [root.id];
      seen.add(root.id);
      for (const id of queue) {
        kids.set(id, near.get(id).filter(other => !seen.has(other) && seen.add(other)));
        queue.push(...kids.get(id));
      }
      // rows within the web: a card stands halfway down what it leads to; past the last column, on downwards
      const cells = [];
      const place = (id, col, row) => {
        const cell = { id, col, row };
        cells.push(cell);
        const last = col === COLS - 1, rows = [];
        let next = last ? row + 1 : row;
        for (const kid of kids.get(id)) { rows.push(cells.length); next = place(kid, Math.min(col + 1, COLS - 1), next); }
        if (rows.length && !last) cell.row = (cells[rows[0]].row + cells[rows.at(-1)].row) / 2;
        return Math.max(next, row + 1);
      };
      place(root.id, 0, 0);
      const wide = Math.max(...cells.map(c => c.col)) + 1;
      // where it can sit highest
      let best = 0, top = Infinity;
      for (let shift = 0; shift + wide <= COLS; shift++) {
        const row = Math.max(...cells.map(c => used[c.col + shift] - c.row));
        if (row < top) { top = row; best = shift; }
      }
      for (const c of cells) {
        const n = byId.get(c.id), col = c.col + best, row = c.row + top, h = hash(n.ask || n.id);
        used[col] = Math.max(used[col], row + 1);
        // every other column sits a step lower, so a run of cards zigzags; each is nudged a little, the same every time
        const p = { x: z * ZONE_W + EDGE + col * (NODE_W + INNER) + (h % 49) - 24, y: TOP + Math.round(row * (NODE_H + GAP)) + (col % 2) * STEP + ((h >>> 8) % 25) };
        at.set(c.id, p);
        height = Math.max(height, p.y + NODE_H);
      }
    }
  });
  for (const n of items) if (Number.isFinite(n.x) && Number.isFinite(n.y)) { at.set(n.id, { x: n.x, y: n.y }); height = Math.max(height, n.y + NODE_H); }
  const width = Math.max(ZONES.length * ZONE_W, ...[...at.values()].map(p => p.x + NODE_W + EDGE));
  return { at, width, height: height + 64 };
}

/**
 * Which run of its gutter each link takes, so that wires passing one another don't lie on top: links whose upright runs
 * would overlap get different lanes. `links` are [{ id, a, b }], `at` is layout()'s. Returns Map(id -> 0, 1, 2...).
 */
export function lanes(links, at) {
  const runs = [];
  for (const l of links) {
    const a = at.get(l.a), b = at.get(l.b);
    if (!a || !b) continue;
    const beside = Math.abs(a.x - b.x) < NODE_W;
    const gutter = beside ? `s${Math.round(Math.min(a.x, b.x))}` : `c${Math.round(Math.min(a.x, b.x))}`;
    runs.push({ id: l.id, gutter, top: Math.min(a.y, b.y), bottom: Math.max(a.y, b.y) });
  }
  const out = new Map(), taken = new Map(); // gutter -> for each lane, how far down it is used
  for (const r of runs.sort((x, y) => x.top - y.top || x.bottom - y.bottom)) {
    const used = taken.get(r.gutter) || [];
    let lane = used.findIndex(end => end < r.top);
    if (lane < 0) lane = used.length;
    used[lane] = r.bottom; taken.set(r.gutter, used); out.set(r.id, lane);
  }
  return out;
}

const sides = (a, b) => (Math.abs(a.x - b.x) < NODE_W ? [-1, -1] : a.x < b.x ? [1, -1] : [-1, 1]); // -1 left side, 1 right
/**
 * Where each wire joins its two cards: every wire on a side of a card gets its own place down that side (user,
 * 2026-12-29: not all at one point, so one can be told from another and removed), ordered by where it goes, so they
 * don't cross on the way out. Returns Map id -> [offset at a, offset at b], from the middle of the side.
 */
export function ports(links, at) {
  const on = new Map(), out = new Map();
  for (const l of links) {
    const a = at.get(l.a), b = at.get(l.b);
    if (!a || !b) continue;
    out.set(l.id, [0, 0]);
    sides(a, b).forEach((side, end) => {
      const key = `${end ? l.b : l.a}:${side}`, far = end ? a : b;
      if (!on.has(key)) on.set(key, []);
      on.get(key).push({ id: l.id, end, y: far.y, x: far.x });
    });
  }
  for (const list of on.values()) {
    list.sort((m, n) => m.y - n.y || m.x - n.x);
    const step = Math.min(24, (NODE_H - 40) / Math.max(1, list.length - 1));
    list.forEach((p, i) => { out.get(p.id)[p.end] = Math.round((i - (list.length - 1) / 2) * step); });
  }
  return out;
}

/** How long a wire of route() is, worked out from its own words: asking the page, a wire at a time, was slow. */
export function pathLength(d) {
  let x = 0, y = 0, long = 0;
  for (const [, c, a, b] of d.matchAll(/([MHVL])(-?[\d.]+)(?: (-?[\d.]+))?/g)) {
    const nx = c === 'V' ? x : Number(a), ny = c === 'H' ? y : Number(c === 'V' ? a : b);
    if (c !== 'M') long += Math.hypot(nx - x, ny - y);
    x = nx; y = ny;
  }
  return long;
}

const SPREAD = [0, 1, -1, 2, -2, 3, -3];
/**
 * A line between two nodes, wired like the body map: straight runs and 45-degree corners, out of the nodes' sides so it
 * runs in the gutters. { d, mid: {x, y}, ends: [{ x, y, out }] }, `out` being the way (-1 or 1) each end faces. `lane`
 * is its run in the gutter (lanes()).
 */
export function route(a, b, lane = 0, [da, db] = [0, 0]) {
  const y1 = a.y + NODE_H / 2 + da, y2 = b.y + NODE_H / 2 + db;
  if (Math.abs(a.x - b.x) < NODE_W) { // one above the other: round by the side
    const x = Math.min(a.x, b.x) - 32 - (lane % 4) * 20, c = Math.min(12, Math.abs(y2 - y1) / 2), down = Math.sign(y2 - y1) || 1;
    return {
      d: `M${a.x} ${y1}H${x + c}L${x} ${y1 + down * c}V${y2 - down * c}L${x + c} ${y2}H${b.x}`,
      mid: { x, y: (y1 + y2) / 2 }, ends: [{ x: a.x, y: y1, out: -1 }, { x: b.x, y: y2, out: -1 }],
    };
  }
  const [l, r] = a.x < b.x ? [a, b] : [b, a];
  const x1 = l.x + NODE_W, x2 = r.x, ly = l === a ? y1 : y2, ry = l === a ? y2 : y1, gap = x2 - x1;
  const x = x1 + Math.max(Math.min(20, gap / 2), Math.min(gap - 20, Math.min(gap / 2, 96) + SPREAD[lane % SPREAD.length] * 20));
  const c = Math.min(16, Math.abs(ry - ly) / 2), down = Math.sign(ry - ly);
  const d = down ? `M${x1} ${ly}H${x - c}L${x} ${ly + down * c}V${ry - down * c}L${x + c} ${ry}H${x2}` : `M${x1} ${ly}H${x2}`;
  return { d, mid: { x: down ? x : x1 + Math.min(96, gap / 2), y: (ly + ry) / 2 }, ends: [{ x: x1, y: ly, out: 1 }, { x: x2, y: ry, out: -1 }] };
}

// ---------- suggestions from the model on this computer ----------
const MOST = 6, PER_NODE = 160, ALL = 7000;
/** The nodes as a numbered list, and the pairs already joined, for the model to read. */
export function suggestMessages(voice, nodes, have) {
  const lines = [];
  let size = 0;
  for (const [i, n] of nodes.entries()) {
    const line = `${i + 1}. [${zoneOf(n.zone).name}, ${TYPES[n.type]?.name || 'Note'}] ${n.title}: ${n.text}`.replace(/\s+/g, ' ').slice(0, PER_NODE);
    if ((size += line.length) > ALL) break;
    lines.push(line);
  }
  return [
    { role: 'system', content: `${voice}\nBelow are numbered notes someone wrote about their life. Find up to ${MOST} pairs that show the same thing they did or avoided, and are not already joined. One pair per line, exactly: 3 - 12: same deflection\nThe words after the colon are at most five, plain, and use their own words. Nothing else.` },
    { role: 'user', content: `${lines.join('\n')}\n\nAlready joined: ${have.map(([a, b]) => `${a} - ${b}`).join(', ') || 'none'}` },
  ];
}
/** [{ a, b, rel }] with `a` and `b` as places in the list, from 0. Pairs already joined, unknown or repeated are dropped. */
export function parsePairs(reply, count, have = []) {
  const seen = new Set(have.map(([a, b]) => linkId(String(a - 1), String(b - 1))));
  const out = [];
  for (const raw of String(reply ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').split('\n')) {
    const line = raw.replace(/\*\*/g, '').replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '');
    const m = /^\D{0,12}?(\d+)\s*(?:-|–|—|,|&|and|->|→|\|)\s*(\d+)\s*[:|\-–—]\s*(.+)$/.exec(line);
    if (!m) continue;
    const a = m[1] - 1, b = m[2] - 1, rel = m[3].replace(/^["“'\s]+|["”'.\s]+$/g, '').slice(0, 40);
    const id = linkId(String(a), String(b));
    if (a === b || a < 0 || b < 0 || a >= count || b >= count || !rel || seen.has(id)) continue;
    seen.add(id);
    out.push({ a, b, rel });
  }
  return out.slice(0, MOST);
}
