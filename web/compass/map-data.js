// Node map: every answer is a node on one canvas, in Past, Present, Future and the Reckoning, and any node can link to
// any other. Only the person makes a link; the local model may suggest one, which counts once they accept it. Pure, no
// DOM: tested in test/compass.test.js.
//
// Saved in Compass.compass as `map`: { started, nodes: [{ id, zone, type, when, title, text, tag, alt, ask, x, y, at }],
// links: [{ id, a, b, rel, at }] }. A removed node or link stays as { id, gone, at } so that an older copy elsewhere
// can't bring it back.

export const ZONES = [
  { id: 'p', name: 'Past', day: 1 },
  { id: 't', name: 'Present', day: 2 },
  { id: 'f', name: 'Future', day: 3 },
  { id: 'r', name: 'Reckoning', day: 4 },
];
export const zoneOf = id => ZONES.find(z => z.id === id) || ZONES[0];

/** What a node can be. There is no kind for what went well: this map is for what went wrong and what is missing. */
export const TYPES = {
  context: { icon: 'node-context', name: 'Context', zones: 'p', ask: 'Where did you come from, and what was expected of you?' },
  event: { icon: 'node-event', name: 'Event', zones: 'ptr', ask: 'What did you do, or not do?' },
  cost: { icon: 'node-cost', name: 'Cost', zones: 'ptfr', ask: 'What did it cost you, or someone else?' },
  excuse: { icon: 'node-excuse', name: 'Excuse', zones: 'ptfr', ask: 'What did you tell yourself?' },
  flip: { icon: 'node-flip', name: 'Flip', zones: 'ptr', ask: 'What good name do you give this failure?' },
  turn: { icon: 'node-turn', name: 'Turning point', zones: 'ptfr', ask: 'Where could you have made another move?' },
  repeat: { icon: 'node-repeat', name: 'Repeat', zones: 'ptf', ask: 'What keeps happening, in more than one place?' },
  aim: { icon: 'node-aim', name: 'Aim', zones: 'f', ask: 'What will be true if this goes as you want?' },
  gap: { icon: 'node-gap', name: 'Gap', zones: 'fr', ask: 'What is missing: a first step, a person, a date?' },
};
export const typesFor = zone => Object.keys(TYPES).filter(t => TYPES[t].zones.includes(zone));

/** The questions already on the canvas, so there is somewhere to start. Each is a node once it is answered. */
export const SEEDS = [
  { id: 's.from', zone: 'p', type: 'context', ask: 'Where did you come from, and what was expected of you?' },
  { id: 's.stopped', zone: 'p', type: 'event', ask: 'What did you stop doing that you needed to do?' },
  { id: 's.hid', zone: 'p', type: 'event', ask: 'What did you hide, and from whom?' },
  { id: 's.cost', zone: 'p', type: 'cost', ask: 'What did that cost you?' },
  { id: 's.yes', zone: 't', type: 'event', ask: 'What do you say yes to, and then avoid?' },
  { id: 's.later', zone: 't', type: 'excuse', ask: 'What are you putting off, and what do you say about it?' },
  { id: 's.strength', zone: 't', type: 'flip', ask: 'Which failure do you call a strength?' },
  { id: 's.again', zone: 't', type: 'repeat', ask: 'What keeps happening, then and now?' },
  { id: 's.finish', zone: 'f', type: 'aim', ask: 'What one thing will you finish?' },
  { id: 's.step', zone: 'f', type: 'gap', ask: 'Which aim has no first step written?' },
  { id: 's.refuse', zone: 'f', type: 'excuse', ask: 'Which sentence do you refuse to keep saying?' },
  { id: 's.week', zone: 'r', type: 'event', ask: 'What happened this week that you would rather not write?' },
  { id: 's.move', zone: 'r', type: 'turn', ask: 'What could you still do about it?' },
];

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

export const emptyMap = () => ({ started: '', nodes: [], links: [], step: null }); // step: the one next action the map ends on

const newest = (a = [], b = []) => {
  const map = new Map(a.map(r => [r.id, r]));
  for (const r of b) if (!map.has(r.id) || r.at > map.get(r.id).at) map.set(r.id, r);
  return [...map.values()];
};
/** Two copies (this computer and Drive): the newer of each node and link wins; the earlier first day is the first day. */
export function mergeMap(a = emptyMap(), b = emptyMap()) {
  const starts = [a.started, b.started].filter(Boolean).sort();
  const step = [a.step, b.step].filter(Boolean).sort((x, y) => y.at - x.at)[0] || null;
  return { started: starts[0] || '', nodes: newest(a.nodes, b.nodes), links: newest(a.links, b.links), step };
}

export const liveNodes = map => (map?.nodes || []).filter(n => !n.gone);
export const linkId = (a, b) => [a, b].sort().join('~');
/** Links between two nodes that are both still there. */
export function liveLinks(map, nodes = liveNodes(map)) {
  const have = new Set(nodes.map(n => n.id));
  return (map?.links || []).filter(l => !l.gone && have.has(l.a) && have.has(l.b) && l.a !== l.b);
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
export const INDENT = 56; // what hangs off a card steps in from it, like a branch
// wide gutters and tall gaps (user, 2026-12-28): each wire gets its own run, and the cards have room
const GAP = 48, INNER = 176, EDGE = 96, TOP = 112;
export const ZONE_W = EDGE * 2 + NODE_W * 2 + INNER;
const CHILD = new Set(['cost', 'excuse', 'flip', 'turn']);

/**
 * Each zone is two columns. A node and what hangs off it (its cost, excuse, turn) stay together, one under the other, in
 * whichever column is shorter. A node the person has moved stays where they put it. Returns { at: Map(id -> {x, y}),
 * width, height }. `items` are nodes and unanswered questions, in the order they were made.
 */
export function layout(items, links) {
  const byId = new Map(items.map(n => [n.id, n]));
  const parent = new Map();
  for (const l of links) {
    const a = byId.get(l.a), b = byId.get(l.b);
    if (!a || !b || a.zone !== b.zone) continue;
    for (const [child, root] of [[b, a], [a, b]]) if (CHILD.has(child.type) && !CHILD.has(root.type) && !parent.has(child.id)) { parent.set(child.id, root.id); break; }
  }
  const at = new Map();
  let height = TOP;
  ZONES.forEach((zone, z) => {
    const mine = items.filter(n => n.zone === zone.id);
    const families = mine.filter(n => !parent.has(n.id)).map(root => [root, ...mine.filter(n => parent.get(n.id) === root.id)]);
    const columns = [TOP, TOP];
    for (const family of families) {
      const c = columns[1] < columns[0] ? 1 : 0;
      for (const n of family) {
        at.set(n.id, { x: z * ZONE_W + EDGE + c * (NODE_W + INNER) + (parent.has(n.id) ? INDENT : 0), y: columns[c] });
        columns[c] += NODE_H + GAP;
      }
      columns[c] += GAP;
    }
    height = Math.max(height, ...columns);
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
