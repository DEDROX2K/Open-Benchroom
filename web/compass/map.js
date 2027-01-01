// Throughline (the node map): Past, Present, Future and the Reckoning on one canvas. Every answer is a node; you draw the links (drag from a
// node's dot, or "Link to another"), and the model on this computer may suggest more, dashed, which count once you accept
// them. A zone opens on its day; before that its questions can be read and nothing in it answered. Data: map-data.js.
// Played with the game-feel kit (docs/GAME-FEEL.md), under the same head as Fear and Calibration.
import { h, icon, toast, dropdown, menu } from '../ui.js';
import { backButton } from './back.js';
import { clip } from '../icon-life.js';
import { createIntro, introSeen } from './map-intro.js';
import { ALL_ICONS } from '../icons-all.js';
import { game, late, show, away, build, still, BEAT } from '../game.js';
import { wheelMove } from '../canvas-input.js';
import { createMonth } from '../calendar-view.js';
import { bootIn, bootOut } from '../opening.js';
import { unfold, unfoldRow } from '../unfold.js';
import { mountWriter } from '../writer.js';
import { play as sound } from '../sound.js';
import { preview } from './sides-data.js';
import { createBirth, yearStrip } from './map-life.js';
import { hasCrisis } from './safety.js';
import {
  ZONES, TYPES, SEEDS, WAS, netOf, FILTERS, NODE_W, NODE_H, ZONE_W, zoneOf, typesFor, emptyMap, liveNodes, liveLinks, linkId, dayOf, isOpen,
  AGES, yearOn, whenText, pathLength, isFlip, relFor, linksOf, otherEnd, shownBy, tagOf, clusters, flips, repeats, layout, lanes, ports, route, chain, PERIODS, periodOf,
} from './map-data.js';

const ZMAX = 2, GIVE = 0.35; // how far in; how much it gives when dragged past
const SPACE = 640; // bare ground past each side of the map before it pulls back
const PACE = 0.6; // how much of a wheel or two-finger move is taken here: at full speed the cards flew past (user, 2026-12-29)
const MM = 'benchroom.compass.map.mini', MM_MIN = [176, 96], MM_MAX = [440, 320]; // the small map: kept size, and its limits
const ZONE_ICONS = { p: 'undo-history', t: 'clock', f: 'rocket', r: 'reckoning' };
const FRAME = 160; // one frame of a moving signal: about six a second
const SNAP = 16; // a carried card goes from dot to half-dot
const BORN_SKIP = 'benchroom.compass.map.born.skip';
// from the whole icon set; data-i lets the icon move when its button is pointed at
const picture = name => `<svg class="ic px14" data-i="${name}" viewBox="0 0 14 14" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="${ALL_ICONS[name]}"/></svg>`;
const typeIcon = type => h('span.nm-ti', { html: picture((TYPES[type] || TYPES.event).icon) });
const VIEWS = [{ id: 'map', name: 'Map', icon: 'mind-map' }, { id: 'time', name: 'Timeline', icon: 'timeline' }];
const dayText = d => new Date(`${d}T12:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const hashOf = id => [...id].reduce((n, c) => n + c.charCodeAt(0), 0);
const ZOOM = 'benchroom.compass.map.zoom';
const FIELDS = ['title', 'text', 'tag', 'alt'];
const said = t => !!String(t ?? '').trim();
const SEED = new Map(SEEDS.map((s, i) => [s.id, { ...s, at: i }]));
// the group a question comes with is not something written
const blank = n => !FIELDS.some(f => said(n[f]) && !(f === 'tag' && n.tag === SEED.get(n.ask)?.tag));
const newId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const titleOf = n => n.title?.trim() || preview(n.text).split(' ').slice(0, 8).join(' ') || n.alt?.trim() || n.tag?.trim() || 'Not written yet';
const svgEl = (tag, attrs = {}) => { const el = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
const names = list => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0] || '');

// What joins two cards, said so the two read as one sentence: "A led to B". The same words on the wire, in the panel and
// in the message, whatever is kept underneath (user's tester, 2026-12-30).
const SAYS = { caused: 'led to', 'excused by': 'was excused by', 'retold as': 'was retold as', 'turned on': 'turned on', 'repeated in': 'happens again in', 'repeated as': 'happens again as', 'left open': 'left open', linked: 'goes with', shaped: 'shaped' };
const says = rel => SAYS[rel] || rel || 'goes with';
const short = n => { const t = titleOf(n) === 'Not written yet' ? SEED.get(n.ask || n.id)?.ask || 'a card' : titleOf(n); return t.length > 36 ? `${t.slice(0, 35).trim()}…` : t; };
// a lock that reads at a glance: shut and solid, or swung open
const lockArt = () => h('i.nm-lock', { 'aria-hidden': 'true', html: '<svg viewBox="0 0 14 14" width="14" height="14" fill="currentColor"><path class="shut" d="M3 6V3h2V1h4v2h2v3h-2V3H5v3ZM2 6h10v8H2Zm4 3v3h2V9Z"/><path class="ajar" d="M7 6V2h2V0h4v2h1v3h-2V2H9v4ZM0 6h10v8H0Zm4 3v3h2V9Z"/></svg>' });
const whenTouched = at => new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/**
 * `io`: { data() -> map, put(kind, record), touched(), today(), watch(key, text), aiReady(), suggest(nodes, have) -> pairs,
 * back(), skipDay(), sendStep(text, notes, date), keepStep(step), openTasks(wbId) }. `kind` is 'nodes' or 'links'. Returns { el, update(), leave(), destroy() }.
 */
export function createMap(io) {
  const g = game(), { beat, alive } = g;
  const data = () => io.data() || emptyMap();
  const drafts = new Map(); // added and not written in yet: kept here only, so an empty one leaves no trace
  let sel = null, ledger = '', filter = 'all', linking = null, proposals = [], busy = false, started = false;
  const stored = Number(localStorage.getItem(ZOOM));
  let zoom = stored > 0 && stored <= ZMAX ? stored : (matchMedia('(max-width: 640px)').matches ? 0.5 : 0.75);
  let pan = { x: 0, y: 0 }, world = { width: 1, height: 1 }, placed = false;
  // the end of the map: choosing the card, then writing for it ('sent' once it is in Tasks)
  let screen = 'map', intro = null; // the canvas, or the same cards laid out by when
  let cut = ''; // the link pressed on the board, offering to be removed
  let walk = null; // { ids, at }: a chain being walked, one card at a time
  let choosing = false, stepFor = '', stepDraft = { id: '', text: '', date: '' };
  let birth = null, drawn = null; // the birth question; what the small map last showed
  let writer = null, writing = 0, place = new Map(), list = null, fresh = '';

  // ---------- what there is ----------
  const day = () => dayOf(data().started, io.today());
  const nodes = () => [...liveNodes(data()), ...[...drafts.values()].filter(d => !data().nodes.some(n => n.id === d.id))];
  const links = all => liveLinks(data(), all);
  const get = id => nodes().find(n => n.id === id);
  // where a question was moved to, before anything is written under it
  const spots = () => (data().spots || []).filter(s => !s.gone);
  const spot = id => { const s = spots().find(x => x.id === id); return s && Number.isFinite(s.x) ? { x: s.x, y: s.y } : {}; };
  // a question taken off the board stays off (its spot says so) until it is undone or brought back
  const hidden = () => new Set(spots().filter(s => s.off).map(s => s.id));
  const seedsLeft = all => { if (io.example) return []; const off = hidden(); return SEEDS.filter(s => !off.has(s.id) && !all.some(n => n.ask === s.id)); };

  // ---------- undo and redo: every change to the board can be taken back and done again ----------
  const past = [], future = [];
  const put = (kind, record) => io.put(kind, { ...record, at: Date.now() });
  function did(run, back) {
    const op = { run, back };
    run(); past.push(op); if (past.length > 100) past.shift();
    future.length = 0; sayHistory();
    return op;
  }
  function step(from, to, way) {
    const op = from.pop();
    if (!op) return;
    op[way](); to.push(op); sayHistory();
    cut = ''; paint();
    if (sel && !get(sel)) closePanel(); else refresh();
  }
  const undo = () => step(past, future, 'back');
  const redo = () => step(future, past, 'run');
  /** "Removed. Undo", which takes back that very change and nothing made after it. */
  const offerUndo = (text, op) => toast(text, { label: 'Undo', run: () => { if (past.at(-1) === op) undo(); } }, '');
  const seedIndex = id => SEED.get(id)?.at ?? SEEDS.length;
  /** How the net's questions lead to one another; the example has its own links and no questions. */
  const net = all => (io.example ? [] : netOf(all));
  /** Questions keep their places at the top, and an answered one stays in the place it was asked in. */
  const ordered = all => [...all, ...seedsLeft(all).map(s => ({ ...s, ...spot(s.id), ask: s.id, seed: true }))]
    .sort((a, b) => seedIndex(a.ask) - seedIndex(b.ask) || (a.made || 0) - (b.made || 0));
  const question = n => SEED.get(n.ask)?.ask || WAS[n.ask] || TYPES[n.type]?.ask || '';

  const yearsFor = id => {
    const born = !io.example && data().born, ages = AGES[id];
    return born && ages ? whenText(born, born.y + ages[0], born.y + ages[1], io.today()) : '';
  };

  // ---------- the head and the bar ----------
  const back = late(backButton(() => io.back(), io.backLabel));
  const title = late(h('h2.tc-title', io.example ? 'Example' : 'Throughline'));
  const count = late(h('p.fr-bar', { role: 'status' }));
  const shake = el_ => { if (!still()) el_.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(0)' }], { duration: BEAT * 4, easing: 'steps(4, end)' }); };

  const tool = (cls, iconName, label, click, extra = {}) => h(`button.nm-tool${cls}`, { type: 'button', on: { click }, ...extra }, h('span.nm-ic', { html: icon(iconName, 14) }), label ? h('span', label) : null);
  const zoneTabs = ZONES.map(z => h('button.nm-tab', { type: 'button', 'data-zone': z.id, on: { click: e => { const mark = e.currentTarget.querySelector('.nm-lock'); if (!isOpen(z.id, day())) shake(mark); goZone(z.id); } } }, h('span.nm-ic', { html: picture(ZONE_ICONS[z.id]) }), h('span', z.name), lockArt()));
  const undoBtn = tool('.nm-square', 'undo', '', () => undo(), { 'aria-label': 'Undo', title: 'Undo (Ctrl+Z)', disabled: true });
  const redoBtn = tool('.nm-square', 'redo', '', () => redo(), { 'aria-label': 'Redo', title: 'Redo (Ctrl+Shift+Z)', disabled: true });
  function sayHistory() { undoBtn.disabled = !past.length; redoBtn.disabled = !future.length; }
  const mineBtn = tool('', 'list', 'My answers', () => (ledger === 'mine' ? closePanel() : openMine()), { 'aria-expanded': 'false' });
  const outBtn = tool('.nm-square', 'minus', '', () => fly(() => zoomAt(1 / 1.25)), { 'aria-label': 'Smaller', title: 'Smaller' });
  const inBtn = tool('.nm-square', 'plus', '', () => fly(() => zoomAt(1.25)), { 'aria-label': 'Bigger', title: 'Bigger' });
  const level = h('button.nm-tool.nm-level', { type: 'button', 'aria-label': 'Back to 100%', title: 'Back to 100%', on: { click: () => fly(() => zoomAt(1 / zoom)) } });
  const stepBtn = tool('.go.nm-step', 'flag', 'Choose one next step', () => (data().step ? openStep('sent') : choose()));
  const skipBtn = tool('.nm-skip', 'right', 'Skip to next day', () => { io.skipDay(); paint(); refresh(); });
  const moreBtn = tool('', 'more', 'More', () => openMore(), { 'aria-haspopup': 'menu' });
  function openMore() {
    closeList();
    const off = spots().filter(x => x.off).length, tick = on => (on ? '  ✓' : '');
    menu(moreBtn, [
      { head: 'Show' }, ...FILTERS.map(f => ({ label: f.name + tick(filter === f.id), run: () => isolate(f.id) })), '-',
      { label: 'Fit everything on screen', icon: 'fit', run: () => fly(fit) },
      { label: 'Ledger', icon: 'journal', run: () => openLedger() },
      ...(screen === 'map' && (spots().some(x => Number.isFinite(x.x)) || nodes().some(n => Number.isFinite(n.x))) ? [{ label: 'Put moved cards back', icon: 'grid', run: () => tidy() }] : []),
      ...(off ? [{ label: `Bring back removed questions (${off})`, icon: 'refresh', run: () => restore() }] : []),
      ...(io.aiReady() ? [{ label: 'Suggest links', icon: 'connect', disabled: busy, run: () => suggest() }] : []),
      '-',
      { label: io.example ? (io.mineEmpty ? 'Start mine' : 'Back to mine') : 'See an example', icon: 'right', run: () => io.showExample(!io.example) },
      { label: 'How it works', icon: 'explain', run: () => openIntro() },
    ]);
  }
  const tabs = VIEWS.map(v => h('button.nm-seg', { type: 'button', role: 'tab', 'data-view': v.id, on: { click: () => setScreen(v.id) } }, h('span.nm-ic', { html: picture(v.icon) }), h('span', v.name)));
  const bar = late(h('div.nm-bar',
    h('div.nm-group.nm-segs', { role: 'tablist', 'aria-label': 'Map or timeline' }, tabs),
    h('div.nm-group', { role: 'group', 'aria-label': 'Zones' }, zoneTabs),
    h('div.nm-group.nm-tools', stepBtn, skipBtn, mineBtn, moreBtn),
    h('div.nm-group', { role: 'group', 'aria-label': 'History' }, undoBtn, redoBtn),
    h('div.nm-group', { role: 'group', 'aria-label': 'Zoom' }, outBtn, level, inBtn)));

  // ---------- the canvas ----------
  const lines = svgEl('svg', { class: 'nm-lines', 'aria-hidden': 'true' });
  const rels = h('div.nm-rels', { 'aria-hidden': 'true' });
  const adds = ZONES.map(z => h('button.nm-add', { type: 'button', 'data-zone': z.id, 'data-sound': 'none', 'aria-haspopup': 'menu', 'aria-expanded': 'false', on: { click: e => openList(z.id, e.currentTarget) } }, h('span', { html: icon('plus', 14) }), h('span', 'Add')));
  const zones = ZONES.map((z, i) => h(`section.nm-zone`, { 'data-zone': z.id, style: { left: `${i * ZONE_W}px`, width: `${ZONE_W}px` } },
    h('header', lockArt(), h('h3', z.name), h('small'), adds[i])));
  // the days the mouse is not in step back; the button by light and dark turns that off
  const FOCUS = 'benchroom.compass.map.focus';
  let dimming = localStorage.getItem(FOCUS) !== 'off', over = null;
  const focusBtn = h('button.icon-btn.nm-focus-btn', { type: 'button', html: icon('eye', 14), on: { click: () => {
    dimming = !dimming;
    try { localStorage.setItem(FOCUS, dimming ? 'on' : 'off'); } catch { /* next time it is as it started */ }
    sayFocus(); shade();
  } } });
  function sayFocus() {
    const label = dimming ? 'Stop fading the other days' : 'Fade the days the mouse is not in';
    focusBtn.title = label; focusBtn.setAttribute('aria-label', label); focusBtn.setAttribute('aria-pressed', String(dimming));
  }
  sayFocus();
  document.querySelector('.chrome .theme-btn')?.before(focusBtn);
  const canvas = h('div.nm-canvas', zones, lines, rels);
  const view = h('div.nm-view', canvas);
  const mini = svgEl('svg', { class: 'nm-mm', role: 'img', 'aria-label': 'Small map: press or drag to move there' });
  const miniNodes = svgEl('g'), miniLook = svgEl('rect', { class: 'nm-mm-look' });
  mini.append(miniNodes, miniLook);
  // it sits top right, folds away to a button, and is made bigger from its corner; size and state are remembered
  const small = (() => { try { return { w: 224, h: 128, shut: true, ...JSON.parse(localStorage.getItem(MM)) }; } catch { return { w: 224, h: 128, shut: true }; } })();
  const keep = () => { try { localStorage.setItem(MM, JSON.stringify(small)); } catch { /* next time it is as it started */ } };
  const miniButton = (cls, iconName, label, shut) => h(`button.${cls}`, { type: 'button', 'aria-label': label, title: label, html: icon(iconName, 14), on: { click: () => foldMini(shut) } });
  const shutBtn = miniButton('nm-mini-x', 'minus', 'Minimise the small map', true);
  const openBtn = miniButton('nm-mini-open', 'maximize', 'Show the small map', false);
  openBtn.replaceChildren(h('span.nm-ic', { html: picture('minimap') }), h('span', 'Map'));
  const grip = h('div.nm-mini-grip', { title: 'Drag to resize', 'aria-hidden': 'true' });
  const miniBox = h('div.nm-mini', h('div.nm-mini-head', h('span', 'Map'), shutBtn), mini, grip, openBtn);
  function sizeMini() {
    miniBox.classList.toggle('shut', small.shut);
    miniBox.style.setProperty('--mm-w', `${small.w}px`); miniBox.style.setProperty('--mm-h', `${small.h}px`);
  }
  sizeMini();
  function foldMini(shut) {
    small.shut = shut; keep(); sizeMini(); apply();
    build([miniBox]);
    (shut ? openBtn : shutBtn).focus({ preventScroll: true });
  }
  grip.addEventListener('pointerdown', e => {
    e.preventDefault(); grip.setPointerCapture(e.pointerId);
    const from = { x: e.clientX, y: e.clientY, w: mini.clientWidth, h: mini.clientHeight };
    const move = ev => { // it hangs from the top right, so it grows left and down
      small.w = Math.round(Math.max(MM_MIN[0], Math.min(MM_MAX[0], view.clientWidth - 32, from.w - (ev.clientX - from.x))));
      small.h = Math.round(Math.max(MM_MIN[1], Math.min(MM_MAX[1], view.clientHeight - 64, from.h + (ev.clientY - from.y))));
      sizeMini(); apply();
    };
    const end = () => { grip.removeEventListener('pointermove', move); keep(); };
    grip.addEventListener('pointermove', move); grip.addEventListener('lostpointercapture', end, { once: true });
  });
  const panel = h('aside.nm-panel', { hidden: true, 'aria-label': 'What is picked' });
  const banner = h('div.nm-banner', { hidden: true, role: 'status' }, h('span'), h('button.nm-tool', { type: 'button', on: { click: () => (choosing ? stopChoosing() : stopLinking()) } }, 'Cancel'));
  const timeline = h('div.nm-time', { hidden: true, 'aria-label': 'Timeline' });
  const stage = late(h('div.nm-stage', view, miniBox, timeline, panel, banner));
  const el = h('div.tc.nm', h('header.tc-top', back, title, count), bar, stage);

  const nodeEls = new Map();
  function nodeEl(n) {
    let node = nodeEls.get(n.id);
    if (node) return node;
    node = h('button.nm-node', { type: 'button', 'data-id': n.id },
      h('span.nm-kind', h('span.nm-ti'), h('span')), h('b.nm-title'), h('small.nm-text'), h('i.nm-port', { title: 'Drag to another node to link them' }));
    node.addEventListener('click', () => { if (!node.dataset.moved) press(node.dataset.id); });
    node.addEventListener('pointerdown', e => grab(e, node));
    // pointing at a card lights what is wired to it
    node.addEventListener('pointerenter', () => light(node.dataset.id));
    node.addEventListener('pointerleave', () => light(''));
    node.addEventListener('focus', () => { light(node.dataset.id); reveal(node); });
    node.addEventListener('blur', () => light(''));
    nodeEls.set(n.id, node);
    canvas.append(node);
    return node;
  }

  /** A card's colour, kind and words. */
  function dress(node, n, today) {
    const open = isOpen(n.zone, today), type = TYPES[n.type] || TYPES.event;
    node.className = `nm-node nm-t-${n.type}`;
    node.classList.toggle('seed', !!n.seed);
    node.classList.toggle('locked', !open);
    node.classList.toggle('sel', n.id === sel || n.id === stepFor);
    const step = data().step;
    const code = n.seed ? n.id : SEED.has(n.ask) ? n.ask : '';
    const kind = [code, type.name, step?.id === n.id ? `next step, ${dayText(step.date)}` : String((n.seed ? yearsFor(n.id) : n.when) || '').split(' · age')[0]].filter(Boolean).join(' · ');
    // a question keeps its words on the card until something is written under it
    const head = n.seed || blank(n) && SEED.has(n.ask) ? question(n) : titleOf(n);
    node.classList.toggle('asking', !n.seed && head === question(n));
    const text = n.seed ? '' : !open ? `Opens on day ${zoneOf(n.zone).day}` : preview(n.text) || (n.alt ? `Other move: ${n.alt}` : '');
    const [mark, words] = node.children[0].children;
    if (mark.dataset.type !== n.type) { mark.dataset.type = n.type; mark.innerHTML = picture(type.icon); }
    words.textContent = kind;
    node.children[1].textContent = head;
    node.children[2].textContent = text;
    node.setAttribute('aria-label', `${zoneOf(n.zone).name}, ${kind}: ${head}`);
  }

  function paint() {
    if (!alive()) return;
    const all = nodes(), joined = links(all), today = day(), items = ordered(all), byId = new Map(items.map(n => [n.id, n]));
    const shown = shownBy(filter, items), web = net(all).filter(l => byId.has(l.a) && byId.has(l.b));
    // the net decides who sits by whom, so nothing jumps when a link is made; cards of your own go by your links
    const inNet = id => SEED.has(byId.get(id)?.ask || byId.get(id)?.id);
    const { at, width, height } = layout(items, [...web, ...joined.filter(l => !web.length || !inNet(l.a) && !inNet(l.b))]);
    place = at;
    world = { width, height };
    canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
    proposals = proposals.filter(p => byId.has(p.a) && byId.has(p.b) && !joined.some(l => l.id === linkId(p.a, p.b)));

    const picked = !linking && sel && byId.get(sel); // while linking, everything can be read
    const near = new Set(picked ? [sel, ...linksOf([...joined, ...proposals, ...web], sel).map(l => otherEnd(l, sel))] : []);
    const cluster = picked ? tagOf(picked) : '';
    const have = new Set();
    for (const n of items) {
      have.add(n.id);
      const node = nodeEl(n), p = at.get(n.id);
      dress(node, n, today);
      node.classList.toggle('far', walk ? !walk.ids.includes(n.id) : !!picked && !near.has(n.id) && !(cluster && tagOf(n) === cluster));
      node.classList.toggle('same', !!cluster && tagOf(n) === cluster);
      node.classList.toggle('from', n.id === linking);
      node.classList.toggle('out', !shown.has(n.id));
      node.style.left = `${p.x}px`; node.style.top = `${p.y}px`;
    }
    for (const [id, node] of nodeEls) if (!have.has(id)) { node.remove(); nodeEls.delete(id); }
    const rest = web.filter(l => !joined.some(j => j.id === l.id) && !proposals.some(p => linkId(p.a, p.b) === l.id));
    drawLines(joined, byId, shown, rest);
    drawn = { items, shown };
    drawMini(items, shown);
    shade();
    if (screen === 'time') drawTime(all, shown);
    tabs.forEach(t => t.setAttribute('aria-selected', String(t.dataset.view === screen)));
    apply();
    ZONES.forEach((z, i) => {
      const open = isOpen(z.id, today), state = open ? 'open' : `opens on day ${z.day}`;
      // the day it opens, its lock is seen to swing
      for (const holder of [zones[i], zoneTabs[i]]) {
        if (open && holder.classList.contains('locked')) { holder.classList.add('unlocking'); setTimeout(() => holder.classList.remove('unlocking'), BEAT * 8); }
      }
      zones[i].classList.toggle('locked', !open);
      zones[i].querySelector('small').textContent = open ? 'Open' : `Opens on day ${z.day}`;
      adds[i].hidden = !open;
      zoneTabs[i].classList.toggle('locked', !open);
      const tip = open ? `${z.name}: ${all.filter(n => n.zone === z.id && !blank(n)).length} written` : `${z.name}: opens on day ${z.day}`;
      zoneTabs[i].title = tip; zoneTabs[i].setAttribute('aria-label', tip);
    });
    const written = all.filter(n => !blank(n)).length;
    count.textContent = `// ${written} of ${items.length} answered · ${joined.length} ${joined.length === 1 ? 'link' : 'links'}${proposals.length ? `, ${proposals.length} suggested` : ''}${busy ? ' · reading…' : ''}`;
    skipBtn.hidden = today >= ZONES.at(-1).day;
    // it comes once the Reckoning has something in it
    stepBtn.hidden = io.example || !data().step && !(isOpen('r', today) && all.some(n => n.zone === 'r' && !blank(n)));
    stepBtn.lastChild.textContent = data().step ? 'Next step' : 'Choose one next step';
    mineBtn.setAttribute('aria-expanded', String(ledger === 'mine'));
    for (const b of [outBtn, level, inBtn]) b.hidden = screen !== 'map';
  }

  let turn = 0;
  async function isolate(id) {
    closeList();
    if (id === filter) return;
    filter = id;
    const mine = ++turn, showing = () => [...nodeEls.values()].filter(c => !c.classList.contains('out'));
    if (screen !== 'map') { paint(); return build(timeline.querySelectorAll('.nm-node')); }
    const was = new Set(showing()), stay = shownBy(filter, ordered(nodes()));
    lines.classList.add('wait'); rels.classList.add('wait');
    const back = await away([['shrink', [...was].filter(c => !stay.has(c.dataset.id))]]);
    if (!alive() || mine !== turn) return back();
    paint(); back(); seek();
    build(showing().filter(c => !was.has(c)));
    await beat(3);
    if (mine === turn) { lines.classList.remove('wait'); rels.classList.remove('wait'); }
  }

  // ---------- the same cards, by when ----------
  function setScreen(next) {
    if (screen === next) return;
    closeList(); if (linking) stopLinking();
    screen = next;
    view.hidden = screen !== 'map';
    miniBox.hidden = screen !== 'map';
    timeline.hidden = screen !== 'time';
    paint();
    if (screen === 'time') {
      // it opens where the first thing you wrote is
      const start = timeline.querySelector('.nm-col:not(.none)');
      if (start) timeline.scrollLeft += start.getBoundingClientRect().left - timeline.getBoundingClientRect().left - 14;
      build(timeline.querySelectorAll('.nm-col'));
    }
  }
  function timeCard(n) {
    const node = h('button.nm-node', { type: 'button', on: { click: () => pick(n.id) } }, h('span.nm-kind', h('span.nm-ti'), h('span')), h('b.nm-title'), h('small.nm-text'));
    node.dataset.id = n.id;
    dress(node, n, day());
    return node;
  }
  /** Your years, from the one you were born in, each card standing at its own. Without a birth year, by period. */
  function drawTime(all, shown) {
    const read = all.filter(n => !blank(n) && isOpen(n.zone, day()) && shown.has(n.id)).sort((a, b) => (a.made || 0) - (b.made || 0));
    const at = timeline.scrollLeft, born = data().born, now = Number(io.today().slice(0, 4));
    const column = (cls, head, small, cards) => h(`section.nm-col${cls}`, h('header', h('h3', head), h('small', small)), h('div.nm-spine', h('i')), cards.map(timeCard));
    let cols;
    if (born) {
      const by = new Map();
      for (const n of read) { const y = yearOn(n, born, io.today()); by.set(y, [...(by.get(y) || []), n]); }
      const years = [...by.keys()].filter(y => y !== null);
      const first = Math.min(born.y, ...years), last = Math.max(now + 1, ...years);
      cols = Array.from({ length: last - first + 1 }, (_, i) => first + i).map(y => {
        const list_ = by.get(y) || [], age = y - born.y;
        return list_.length ? column('.year', String(y), age < 0 || y > now ? '' : `age ${age}`, list_)
          : column('.year.none', `’${String(y).slice(2)}`, y > now ? '' : String(age), []);
      });
      if (by.has(null)) cols.push(column('.year', 'No year yet', String(by.get(null).length), by.get(null)));
    } else {
      cols = PERIODS.map(p => [p, read.filter(n => periodOf(n) === p)]).filter(([, list_]) => list_.length).map(([p, list_]) => column('.year', p, String(list_.length), list_));
      if (!io.example) cols.unshift(h('button.nm-tool.go', { type: 'button', on: { click: () => askBirth() } }, 'Add your birth date to see it by year'));
      else if (!cols.length) cols = [h('p.nm-quiet', 'Nothing written yet that this shows.')];
    }
    timeline.replaceChildren(...cols);
    timeline.scrollLeft = at;
    timeline.classList.toggle('beside', !panel.hidden && !!(sel || ledger || stepFor));
  }
  // a wheel goes along the line
  timeline.addEventListener('wheel', e => { if (!e.ctrlKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { const col = e.target.closest('.nm-col'); if (col && col.scrollHeight > col.clientHeight) return; e.preventDefault(); timeline.scrollLeft += e.deltaY; } }, { passive: false });

  // ---------- when you were born: asked once, before anything ----------
  function askBirth(then) {
    if (birth) return;
    closeList();
    birth = createBirth({ today: io.today(), done: born => {
      birth.destroy(); birth = null;
      if (born) { io.setBorn({ ...born, at: Date.now() }); sound('success'); }
      else try { localStorage.setItem(BORN_SKIP, '1'); } catch { /* it is asked again */ }
      if (then) then(); else { paint(); refresh(); }
    } });
    el.append(birth.el);
    birth.start();
  }

  // ---------- what it is ----------
  function openIntro(then) {
    if (intro) return;
    closeList();
    // the head stays, so the way back is there; it says what this is, as Calibration's does
    const chip = h('span.ci-chip', '//How it works');
    title.append(chip);
    intro = createIntro(() => { intro.destroy(); intro = null; chip.remove(); if (then) then(); else moreBtn.focus({ preventScroll: true }); });
    el.append(intro.el);
    intro.start();
  }

  function drawLines(joined, byId, shown, web) {
    lines.replaceChildren(); rels.replaceChildren();
    const lane = lanes([...joined, ...web, ...proposals.map(p => ({ ...p, id: linkId(p.a, p.b) }))], place);
    const all_ = [...joined, ...web, ...proposals.map(p => ({ ...p, id: linkId(p.a, p.b) }))].filter(l => shown.has(l.a) && shown.has(l.b));
    const port = ports(all_, place);
    const draw = (l, kind) => {
      const a = place.get(l.a), b = place.get(l.b);
      if (!a || !b || !shown.has(l.a) || !shown.has(l.b)) return;
      const { d, mid, ends } = route(a, b, lane.get(l.id), port.get(l.id));
      const hot = walk ? walk.ids.includes(l.a) && walk.ids.includes(l.b) : !!sel && (l.a === sel || l.b === sel);
      const tone = kind === 'flip' ? 'flip' : byId.get(l.b).type;
      const long = byId.get(l.a).zone !== byId.get(l.b).zone; // across days: faint until it is wanted
      const wire = svgEl('g', { 'data-a': l.a, 'data-b': l.b, class: `nm-t-${tone} ${kind}${long ? ' long' : ''}${hot ? ' hot' : ''}${sel && !hot ? ' far' : ''}${cut === l.id ? ' cut' : ''}` });
      const path = svgEl('path', { d });
      wire.of = { l, lane: lane.get(l.id), port: port.get(l.id) };
      wire.append(path, ...ends.map(e => svgEl('rect', { x: e.out > 0 ? e.x : e.x - 12, y: e.y - 6, width: 12, height: 12 })));
      // the newest solid line draws itself in; a dashed one keeps its dashes
      if (l.id === fresh && kind !== 'ai') { path.classList.add('new'); path.setAttribute('pathLength', '1'); setTimeout(() => { if (fresh === l.id) fresh = ''; }, 400); }
      // a wide, unseen wire over it, so it is easy to press
      const yours = kind !== 'ai' && kind !== 'net'; // only a link of yours can be removed
      if (yours) { const hit = svgEl('path', { d, class: 'hit' }); hit.addEventListener('click', () => offerCut(l.id)); wire.append(hit); }
      lines.append(wire);
      if (cut === l.id) rels.append(h('button.nm-cut', { type: 'button', 'data-sound': 'none', style: { left: `${mid.x}px`, top: `${mid.y}px` }, on: { click: () => { cut = ''; unlink(l); } } }, h('span.nm-ic', { html: icon('x', 14) }), h('span', 'Remove link')));
      if (kind !== 'ai' && !still() && !(sel && !hot) && (!long || hot)) signal(wire, d, l.id, a.x - b.x >= NODE_W);
      // a day not yet open keeps its words to itself
      const readable = kind === 'net' || isOpen(byId.get(l.a).zone, day()) && isOpen(byId.get(l.b).zone, day());
      if (l.rel && readable && cut !== l.id) rels.append(wire.label = h(`span.nm-rel.${kind}${long ? '.long' : ''}${hot ? '.hot' : ''}${sel && !hot ? '.far' : ''}`, { style: { left: `${mid.x}px`, top: `${mid.y}px` }, on: { click: () => yours && offerCut(l.id) } }, says(l.rel)));
    };
    for (const l of joined) draw(l, isFlip(l, byId) ? 'flip' : 'you');
    for (const l of web) draw(l, 'net');
    for (const p of proposals) draw({ ...p, id: linkId(p.a, p.b) }, 'ai');
    rels.classList.toggle('over', !!sel);
  }

  /** The wires of one card follow it while it is carried; every other wire stays as it was drawn. */
  function pull(wires) {
    for (const wire of wires) {
      const { l, lane, port } = wire.of, { d, mid, ends } = route(place.get(l.a), place.get(l.b), lane, port);
      for (const path of wire.querySelectorAll('path')) path.setAttribute('d', d);
      wire.querySelectorAll('rect').forEach((r, i) => { r.setAttribute('x', ends[i].out > 0 ? ends[i].x : ends[i].x - 12); r.setAttribute('y', ends[i].y - 6); });
      if (wire.label) { wire.label.style.left = `${mid.x}px`; wire.label.style.top = `${mid.y}px`; }
    }
  }

  /**
   * A card put down changes nothing but where it is, so nothing is drawn again but its own wires' walking blocks and the
   * small map: drawing the whole board here made the app stick (user, 2026-12-29).
   */
  function settled(wires) {
    for (const wire of wires) {
      const pulse = wire.querySelector('.pulse');
      if (!pulse) continue;
      pulse.remove();
      signal(wire, wire.querySelector('path').getAttribute('d'), wire.of.l.id, wire.back);
    }
    if (drawn) drawMini(drawn.items, drawn.shown);
  }

  /** A block that walks a wire from end to end, a whole step at a time; each wire starts at its own place. */
  function signal(wire, d, id, back) {
    const path = svgEl('path', { d, class: 'pulse' });
    wire.append(path);
    wire.back = back;
    const long = Math.ceil(pathLength(d)), steps = Math.max(6, Math.round(long / 32)), time = steps * FRAME;
    path.style.strokeDasharray = `16 ${long + 16}`;
    const way = [{ strokeDashoffset: 16 }, { strokeDashoffset: -long }];
    path.animate(back ? way.reverse() : way, { duration: time, easing: `steps(${steps}, end)`, iterations: Infinity, delay: -((Math.floor(performance.now() / FRAME) + hashOf(id)) % steps) * FRAME });
  }
  function light(id) {
    for (const wire of lines.querySelectorAll('g')) wire.classList.toggle('lit', !!id && (wire.dataset.a === id || wire.dataset.b === id));
  }

  // ---------- the small map ----------
  function drawMini(items, shown) {
    miniNodes.replaceChildren(
      ...ZONES.slice(1).map((z, i) => svgEl('rect', { class: 'nm-mm-edge', x: (i + 1) * ZONE_W - 4, y: 0, width: 8, height: world.height })),
      ...items.filter(n => shown.has(n.id)).map(n => {
        const p = place.get(n.id);
        return svgEl('rect', { class: `nm-t-${n.type}${n.seed || !isOpen(n.zone, day()) ? ' seed' : ''}${n.id === sel ? ' sel' : ''}`, x: p.x, y: p.y, width: NODE_W, height: NODE_H });
      }));
  }

  // ---------- the camera ----------
  // no further out than the whole map at once
  const least = () => Math.min(0.75, (view.clientWidth - 32) / world.width, (view.clientHeight - 32) / world.height);
  // where it may rest: any side of the map may be brought well inside the view. `extra` is what a panel covers.
  function held(to, size, room, extra) {
    const space = Math.min(SPACE, room * 0.7), far = room - size - extra - space;
    return Math.max(Math.min(far, space), Math.min(Math.max(far, space), to));
  }
  function covered() {
    if (panel.hidden || (!sel && !ledger && !stepFor)) return { x: 0, y: 0 };
    return matchMedia('(max-width: 640px)').matches ? { x: 0, y: panel.offsetHeight } : { x: panel.offsetWidth + 16, y: 0 };
  }
  /** Put the canvas where the camera is, and say so: the ground's dots, the small map, the zoom and the zone. */
  function apply(give = false) {
    const w = view.clientWidth, ht = view.clientHeight;
    if (!w || world.width <= 1) return; // nothing laid out yet: clamping now would shove the first view aside
    if (!placed) { // at the first look, a map smaller than the view starts in the middle
      placed = true;
      if (world.width * zoom < w) pan.x = (w - world.width * zoom) / 2;
      if (world.height * zoom < ht) pan.y = (ht - world.height * zoom) / 2;
    }
    const under = covered();
    miniBox.style.right = under.x ? `${under.x + 8}px` : ''; // it steps aside for the panel
    // a map wider than the view can be pulled a little further, out from under the small map
    const aside = !under.x && !small.shut && world.width * zoom > w ? miniBox.offsetWidth + 16 : 0;
    const rest = { x: held(pan.x, world.width * zoom, w, under.x || aside), y: held(pan.y, world.height * zoom, ht, under.y) };
    pan = give ? { x: rest.x + (pan.x - rest.x) * GIVE, y: rest.y + (pan.y - rest.y) * GIVE } : rest;
    pan = { x: Math.round(pan.x), y: Math.round(pan.y) };
    canvas.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`;
    let dot = 32 * zoom;
    while (dot < 24) dot *= 2; // zoomed far out, every other dot goes rather than crowding
    view.style.backgroundSize = `${dot}px ${dot}px`;
    view.style.backgroundPosition = `${pan.x}px ${pan.y}px`;
    const look = { x: -pan.x / zoom, y: -pan.y / zoom, width: w / zoom, height: ht / zoom };
    for (const [k, v] of Object.entries(look)) miniLook.setAttribute(k, v);
    // the small map takes in what is on screen too, so the frame is never outside it
    const left = Math.min(0, look.x), top = Math.min(0, look.y);
    if (!steering) mini.setAttribute('viewBox', `${left} ${top} ${Math.max(world.width, look.x + look.width) - left} ${Math.max(world.height, look.y + look.height) - top}`);
    level.textContent = `${Math.round(zoom * 100)}%`;
    outBtn.disabled = zoom <= least() + 0.001; inBtn.disabled = zoom >= ZMAX;
    const i = Math.max(0, Math.min(ZONES.length - 1, Math.floor((w / 2 - pan.x) / zoom / ZONE_W)));
    zoneTabs.forEach((t, n) => t.classList.toggle('on', n === i));
  }
  function moveTo(x, y, give = false) { pan = { x, y }; apply(give); }
  /** Let go past an edge: back inside, in three steps. */
  function snap() {
    const from = canvas.style.transform;
    apply();
    glide(from);
  }
  /** Move the camera by `go`, and show the way there. */
  function shade() {
    const day_ = dimming ? over : null, days = new Map((drawn?.items || []).map(n => [n.id, n.zone])), away_ = id => day_ !== null && days.get(id) !== day_;
    zones.forEach(z => z.classList.toggle('off', day_ !== null && z.dataset.zone !== day_));
    for (const [id, node] of nodeEls) node.classList.toggle('off', away_(id));
    for (const wire of lines.querySelectorAll('g')) {
      const off = away_(wire.dataset.a) && away_(wire.dataset.b);
      wire.classList.toggle('off', off); wire.label?.classList.toggle('off', off);
    }
  }
  function lookAt(e) {
    if (e.pointerType !== 'mouse' || e.buttons) return; // a carried card keeps the day it came from
    const x = (e.clientX - view.getBoundingClientRect().left - pan.x) / zoom;
    const z = e.type === 'pointerleave' ? null : ZONES[Math.floor(x / ZONE_W)]?.id ?? null;
    if (z !== over) { over = z; shade(); }
  }
  view.addEventListener('pointermove', lookAt);
  view.addEventListener('pointerleave', lookAt);

  function fly(go) { const from = canvas.style.transform; go(); glide(from); }
  function glide(from) {
    if (!still() && from !== canvas.style.transform) canvas.animate([{ transform: from }, { transform: canvas.style.transform }], { duration: BEAT * 3, easing: 'steps(3, end)' });
  }
  /** Nothing of what is now shown on screen: go to the first of it. */
  function seek() {
    const cards = [...nodeEls.values()].filter(c => !c.classList.contains('out')), v = view.getBoundingClientRect();
    if (cards.some(c => { const n = c.getBoundingClientRect(); return n.right > v.left && n.left < v.right && n.bottom > v.top && n.top < v.bottom; })) return;
    const first = cards.map(c => place.get(c.dataset.id)).sort((a, b) => a.x - b.x || a.y - b.y)[0];
    if (first) moveTo(80 - first.x * zoom, 80 - first.y * zoom);
  }
  /** Zoom with the point (x, y) of the view staying under the pointer; the middle when none is given. */
  function zoomAt(factor, x = view.clientWidth / 2, y = view.clientHeight / 2) {
    closeList();
    const next = Math.max(least(), Math.min(ZMAX, zoom * factor));
    if (next === zoom) return;
    const k = next / zoom;
    zoom = next; localStorage.setItem(ZOOM, String(zoom));
    moveTo(x - (x - pan.x) * k, y - (y - pan.y) * k);
  }
  function fit() {
    closeList();
    zoom = Math.max(least(), Math.min(1, (view.clientWidth - 32) / world.width, (view.clientHeight - 32) / world.height));
    localStorage.setItem(ZOOM, String(zoom));
    moveTo((view.clientWidth - world.width * zoom) / 2, (view.clientHeight - world.height * zoom) / 2);
  }

  // ---------- writing a node ----------
  function change(id, field, value) {
    const n = get(id);
    if (!n) return;
    const next = { ...n, [field]: value, at: Date.now() };
    if (drafts.has(id)) {
      drafts.set(id, next);
      if (blank(next)) return paint();
      drafts.delete(id);
    }
    io.put('nodes', next);
    if (typeof value === 'string' && value) io.watch(`map/${id}/${field}`, value);
    paint();
  }

  /** A node left with nothing in it goes, the way an empty row does (user, 2026-12-27). */
  function settle() {
    const n = sel && get(sel);
    if (!n || !blank(n)) return;
    if (drafts.delete(sel)) return;
    if (isOpen(n.zone, day())) remove(sel, { quiet: true });
  }

  /** Off the board at once, question and all: an answered card, a blank one or a question nobody touched. */
  function remove(id, { quiet = false } = {}) {
    const seed = !get(id) && SEED.get(id);
    const n = get(id) || (seed ? { ...seed, ask: id } : null);
    if (!n) return;
    const saved = data().nodes.find(x => x.id === id && !x.gone);
    drafts.delete(id);
    if (quiet) { if (saved) put('nodes', { id, gone: true }); return; } // a card left empty just goes
    const joined = linksOf(links([...nodes(), n]), id);
    const ask = !io.example && SEED.has(n.ask) ? n.ask : '';
    const was = ask ? (data().spots || []).find(s => s.id === ask) : null;
    const op = did(() => {
      if (saved) { put('nodes', { id, gone: true }); for (const l of joined) put('links', { id: l.id, gone: true }); }
      if (ask) put('spots', { ...was, id: ask, off: true, gone: false });
    }, () => {
      if (saved) { put('nodes', saved); for (const l of joined) put('links', l); }
      if (ask) put('spots', was || { id: ask, off: false, gone: true });
    });
    sound('delete');
    offerUndo('Card removed', op);
  }
  /** Every question taken off comes back. */
  function restore() {
    const gone = spots().filter(s => s.off);
    if (!gone.length) return;
    did(() => { for (const s of gone) put('spots', { ...s, off: false }); }, () => { for (const s of gone) put('spots', { ...s, off: true }); });
    paint();
  }

  function add(zone, type, ask = '') {
    closeList();
    const n = { id: newId(), zone, type, when: yearsFor(ask), title: '', text: '', tag: SEED.get(ask)?.tag || '', alt: '', ask, made: Date.now(), at: Date.now(), ...spot(ask) };
    settle();
    drafts.set(n.id, n);
    sound('add');
    sel = n.id; ledger = ''; stepFor = ''; walk = null;
    paint();
    const node = nodeEls.get(n.id);
    build([node]);
    openNode(n.id, { focus: true });
    into(node);
  }

  // ---------- the add list: a button opens into the kinds there are (docs/BOOT-SEQUENCE.md) ----------
  function closeList() {
    if (!list) return;
    const gone = list; list = null;
    gone.button.setAttribute('aria-expanded', 'false');
    gone.rows.close().then(() => gone.el.remove());
  }
  function openList(zone, button) {
    const again = list?.zone === zone;
    closeList();
    if (again) return;
    const rows = typesFor(zone).map(type => {
      const row = unfoldRow({ label: TYPES[type].name, run: () => add(zone, type) });
      row.querySelector('.uf-text')?.prepend(typeIcon(type));
      row.classList.add(`nm-t-${type}`);
      return row;
    });
    const box = h('div.nm-kinds', { role: 'menu' }, rows);
    stage.append(box);
    const b = button.getBoundingClientRect(), s = stage.getBoundingClientRect();
    box.style.left = `${Math.max(48, Math.min(b.left - s.left, s.width - 208))}px`;
    box.style.top = `${Math.max(0, Math.min(b.bottom - s.top + 8, s.height - rows.length * 40))}px`;
    list = { zone, button, el: box, rows: unfold(rows) };
    button.setAttribute('aria-expanded', 'true');
    list.rows.open();
  }
  const outside = e => { if (list && !list.el.contains(e.target) && !list.button.contains(e.target)) closeList(); };
  addEventListener('pointerdown', outside, true);

  // ---------- links ----------
  function connect(a, b, rel) {
    const one = get(a), two = get(b);
    if (!one || !two || a === b) return false;
    if (blank(one) || blank(two)) { toast('Write something in both first'); return false; }
    if (!isOpen(one.zone, day()) || !isOpen(two.zone, day())) { toast(`That opens on day ${Math.max(zoneOf(one.zone).day, zoneOf(two.zone).day)}`); return false; }
    const id = linkId(a, b);
    if (links(nodes()).some(l => l.id === id)) { toast('Those two are already linked'); return false; }
    fresh = id;
    const link = { id, a, b, rel: rel ?? relFor(one, two) };
    const op = did(() => put('links', link), () => put('links', { id, gone: true }));
    proposals = proposals.filter(p => linkId(p.a, p.b) !== id);
    sound('success');
    offerUndo(`Joined: “${short(one)}” ${says(link.rel)} “${short(two)}”`, op);
    return true;
  }
  const unlink = l => {
    const op = did(() => put('links', { id: l.id, gone: true }), () => put('links', l));
    sound('delete'); paint(); refresh();
    offerUndo('Link removed', op);
  };
  function offerCut(id) { if (linking || choosing) return; closeList(); cut = cut === id ? '' : id; sound('pick'); paint(); rels.querySelector('.nm-cut')?.focus({ preventScroll: true }); }
  function startLinking(id) {
    linking = id; stepFor = ''; walk = null;
    banner.firstChild.textContent = `Press the card to join with “${short(get(id))}”`;
    banner.hidden = false; bootIn(banner);
    hidePanel(); paint();
  }
  function stopLinking() {
    const was = linking; linking = null; banner.hidden = true;
    paint(); if (was && sel === was) openNode(was);
  }

  /** A node was pressed. */
  function press(id) {
    closeList();
    if (choosing) {
      const n = get(id);
      if (!n || blank(n) || !isOpen(n.zone, day())) return toast('Choose a card you have written in');
      choosing = false; banner.hidden = true;
      return openStep(id);
    }
    if (walk?.ids.includes(id)) return showWalk(walk.ids.indexOf(id));
    if (linking) {
      if (id === linking || SEED.has(id)) return stopLinking();
      const from = linking; linking = null; banner.hidden = true;
      connect(from, id);
      sel = from; paint(); openNode(from);
      return;
    }
    const seed = SEED.get(id);
    if (seed) {
      if (!isOpen(seed.zone, day())) { if (zoom < readable()) into(nodeEls.get(id)); shake(zones[ZONES.findIndex(z => z.id === seed.zone)].querySelector('.nm-lock')); return toast(`That opens on day ${zoneOf(seed.zone).day}`); }
      return add(seed.zone, seed.type, seed.id);
    }
    pick(id);
  }
  function pick(id, { show: bring = false } = {}) {
    stepFor = ''; walk = null;
    if (sel !== id) { settle(); sel = id; }
    ledger = ''; paint(); openNode(id);
    const node = nodeEls.get(id);
    if (node && screen === 'map') (bring || zoom < readable() ? into(node) : clear(node));
  }
  /** Move until a node is in the middle of what the panel leaves free, coming in close enough to read it. */
  const readable = () => (matchMedia('(max-width: 640px)').matches ? 0.5 : 0.75);
  function into(node) {
    const p = place.get(node.dataset.id);
    if (!p) return;
    const phone = matchMedia('(max-width: 640px)').matches;
    const w = view.clientWidth - (panel.hidden || phone ? 0 : panel.offsetWidth), h_ = phone && !panel.hidden ? view.clientHeight - panel.offsetHeight : view.clientHeight;
    fly(() => {
      zoom = Math.max(zoom, readable());
      moveTo(w / 2 - (p.x + NODE_W / 2) * zoom, h_ / 2 - (p.y + NODE_H / 2) * zoom);
    });
  }
  /** Move only if the panel now covers what was pressed. */
  function clear(node) {
    const n = node.getBoundingClientRect(), p = panel.getBoundingClientRect();
    if (!panel.hidden && n.right > p.left && n.left < p.right && n.bottom > p.top && n.top < p.bottom) into(node);
  }
  /** A card reached by the keyboard is brought on to the screen. */
  function reveal(node) {
    const n = node.getBoundingClientRect(), v = view.getBoundingClientRect();
    if (node.matches(':focus-visible') && (n.left < v.left || n.right > v.right || n.top < v.top || n.bottom > v.bottom)) into(node);
  }

  // ---------- the panel ----------
  function dropWriter() { writing++; writer?.destroy(); writer = null; }
  function showPanel(children) {
    const was = panel.hidden;
    panel.replaceChildren(...children.filter(Boolean));
    panel.hidden = false;
    panel.scrollTop = 0;
    if (was) queueMicrotask(apply); // the small map steps out of its way
    return was ? bootIn(panel) : Promise.resolve(); // nothing in it can take the cursor until it is there
  }
  function hidePanel() {
    dropWriter();
    if (panel.hidden) return;
    bootOut(panel).then(() => { if (!sel && !ledger && !stepFor || linking) panel.hidden = true; });
  }
  function closePanel() {
    settle(); sel = null; ledger = ''; stepFor = ''; walk = null;
    hidePanel(); paint();
  }
  const head = (tag, cls = '') => h('div.nm-phead', h(`p.nm-tag${cls}`, cls ? h('i') : null, h('span', tag)), h('button.nm-x', { type: 'button', 'aria-label': 'Close', title: 'Close', html: icon('x', 14), on: { click: () => closePanel() } }));
  const jump = id => h('button.nm-jump', { type: 'button', on: { click: () => pick(id, { show: true }) } }, short(get(id)));

  function proposal(p) {
    return h('div.nm-offer',
      h('p', jump(p.a), ` ${says(p.rel)} `, jump(p.b)),
      h('div.nm-acts',
        h('button.nm-tool.go', { type: 'button', 'data-sound': 'none', on: { click: () => { connect(p.a, p.b, p.rel); paint(); refresh(); } } }, 'Accept'),
        h('button.nm-tool', { type: 'button', on: { click: () => { proposals = proposals.filter(x => x !== p); paint(); refresh(); } } }, 'Discard')));
  }

  // every join reads as one sentence, this card as "This" (user's tester: the words on a link made no sense)
  const sentence = (l, id, other) => (l.a === id ? [h('span', `This ${says(l.rel)}`), ' ', other] : [other, ' ', h('span', `${says(l.rel)} this`)]);
  function linkList(n, open) {
    const mine = linksOf(links(nodes()), n.id), offers = proposals.filter(p => p.a === n.id || p.b === n.id);
    if (!mine.length && !offers.length) return null;
    return h('div.nm-links',
      mine.length ? h('h4', 'Joined to') : null,
      mine.map(l => {
        const other = otherEnd(l, n.id), readable = open && isOpen(get(other).zone, day());
        return h('div.nm-link', h('p', sentence(l, n.id, jump(other))),
          readable ? h('button.nm-x', { type: 'button', 'aria-label': 'Unlink', title: 'Unlink', 'data-sound': 'none', html: icon('x', 14), on: { click: () => unlink(l) } }) : null);
      }),
      offers.length ? h('h4', 'Suggested') : null,
      offers.map(proposal));
  }

  /** Where the net goes from this card: a press follows it, and two written cards can be joined there. */
  function netList(n, open) {
    const all = nodes(), joined = links(all), off = hidden();
    const mine = linksOf(net(all), n.id).filter(l => !joined.some(j => j.id === l.id) && (get(otherEnd(l, n.id)) || !off.has(otherEnd(l, n.id))));
    if (!mine.length) return null;
    return h('div.nm-links', h('h4', 'Think about next'), mine.map(l => {
      const id = otherEnd(l, n.id), card = get(id), written = card && !blank(card);
      const go = h(`button.nm-row.nm-t-${card?.type || SEED.get(id).type}`, { type: 'button', on: { click: () => (card ? pick(id, { show: true }) : press(id)) } },
        h('i'), h('span', h('b', written ? titleOf(card) : card ? question(card) : SEED.get(id).ask)));
      if (!written || !open || blank(get(n.id)) || !isOpen(card.zone, day())) return go;
      return h('div.nm-pair', go, h('button.nm-tool', { type: 'button', 'data-sound': 'none', on: { click: () => { connect(l.a, l.b, l.rel); paint(); refresh(); } } }, 'Join'));
    }));
  }

  function openNode(id, { focus = false } = {}) {
    const n = get(id);
    if (!n) return closePanel();
    dropWriter();
    const open = isOpen(n.zone, day()), type = TYPES[n.type] || TYPES.event;
    const tag = head(`${zoneOf(n.zone).name} · ${type.name}`, `.nm-t-${n.type}`);
    const saved = data().nodes.find(x => x.id === id && !x.gone);
    const touched = h('p.nm-quiet', saved && !blank(saved) ? `Last written ${whenTouched(saved.at)}` : 'Not answered yet');
    const ask = h('h3.nm-ask', question(n)), seed = SEED.get(n.ask);
    if (!open) {
      showPanel([tag, ask, h('p.nm-locked', lockArt(), h('span', `You can answer this on day ${zoneOf(n.zone).day}.`)), linkList(n, false), netList(n, false)]);
      return;
    }
    const line = (field, label, placeholder, max, extra = {}) => {
      const input = h('input.nm-input', { type: 'text', maxlength: max, autocomplete: 'off', 'aria-label': label, placeholder, ...extra });
      input.value = n[field] || '';
      input.addEventListener('input', () => change(id, field, input.value));
      input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); writer?.focus(); } });
      return input;
    };
    const born = !io.example && data().born;
    const whenBtn = born ? h('button.nm-input.nm-when-btn', { type: 'button', 'aria-expanded': 'false', on: { click: () => {
      const open_ = whenBtn.nextElementSibling?.classList.contains('nm-strip');
      whenBtn.setAttribute('aria-expanded', String(!open_));
      if (open_) return whenBtn.nextElementSibling.remove();
      const strip = yearStrip({ born, today: io.today(), value: get(id)?.when, onPick: v => { change(id, 'when', v); whenBtn.firstChild.textContent = v; } });
      whenBtn.after(strip); bootIn(strip);
    } } }, h('span', n.when || 'When was it?'), h('span', { html: icon('chevron-down', 14) })) : null;
    const box = h('div.nm-write');
    // the why comes after the first answer, not before it
    const why = seed?.why ? h('div.nm-why', { hidden: !said(n.text) }, h('h4', 'Why?'), h('p', seed.why[0].toUpperCase() + seed.why.slice(1)), h('p.nm-quiet', 'Ask it again of your answer, until the answer is a fact you can check.')) : null;
    let leads = null; // drawn again once you stop writing: a card now written can be joined to its neighbours
    box.addEventListener('focusout', () => {
      const now = get(id);
      if (why && now && said(now.text) && why.hidden) { why.hidden = false; bootIn(why); }
      const fresh = now && netList(now, true);
      if (leads && fresh) { leads.replaceWith(fresh); leads = fresh; }
    });
    const tags = [...new Set(nodes().map(tagOf).filter(Boolean))].sort();
    let tagBox = null;
    if (n.type === 'excuse' || tagOf(n)) {
      const input = line('tag', 'Which excuse this is', 'Which excuse is it? e.g. later', 30);
      tagBox = h('div.nm-field', h('span', 'Group'), input,
        tags.length ? h('div.nm-tags', tags.map(t => h('button.nm-chip', { type: 'button', on: { click: () => { input.value = t; change(id, 'tag', t); openNode(id); } } }, t))) : null);
    }
    const same = tagOf(n) ? clusters(nodes()).find(([t]) => t === tagOf(n)) : null;
    const zonesIn = same ? [...new Set(same[1].map(x => zoneOf(x.zone).name))] : [];
    const there = showPanel([
      tag, ask, touched, box, why,
      whenBtn || dropdown({ options: PERIODS.map(p => ({ value: p, label: p })), value: n.when ? periodOf(n) : '', placeholder: 'When was it?', title: 'When', className: '.nm-when', onChange: v => change(id, 'when', v) }),
      born || io.example ? null : h('button.nm-jump', { type: 'button', on: { click: () => askBirth() } }, 'Add your birth date to pick real years'),
      n.type === 'turn' || n.alt ? h('div.nm-field', h('span', 'The other move'), line('alt', 'The other move you could have made', seed?.alt ? `${seed.alt[0].toUpperCase()}${seed.alt.slice(1)}` : 'What you could have done instead', 200)) : null,
      tagBox,
      same ? h('p.nm-quiet', `“${same[0]}” comes up ${same[1].length} times, in ${names(zonesIn)}.`) : null,
      linkList(n, true),
      (leads = netList(n, true)),
      h('div.nm-acts',
        chainOf(id).length > 1 ? h('button.nm-tool', { type: 'button', on: { click: () => startWalk(id) } }, h('span.nm-ic', { html: icon('right', 14) }), h('span', 'Walk the chain')) : null,
        h('button.nm-tool.go', { type: 'button', on: { click: () => (blank(get(id)) ? toast('Write something first') : startLinking(id)) } }, h('span.nm-ic', { html: icon('link', 14) }), h('span', 'Join to another')),
        h('button.nm-tool', { type: 'button', 'data-sound': 'none', on: { click: () => { sel = null; hidePanel(); remove(id); paint(); } } }, h('span.nm-ic', { html: icon('trash', 14) }), h('span', 'Remove'))),
    ]);
    const mine = writing;
    mountWriter(box, { value: n.text || '', toolbar: false, placeholder: 'Write what happened', onChange: md => {
      change(id, 'text', md.trim() ? md : '');
      const kept_ = data().nodes.find(x => x.id === id && !x.gone);
      touched.textContent = kept_ && !blank(kept_) ? `Last written ${whenTouched(kept_.at)}` : 'Not answered yet';
    } })
      .then(w => { if (mine !== writing || !alive()) return w.destroy(); writer = w; if (focus) there.then(() => { if (mine === writing && alive()) w.focus(); }); },
        () => { box.textContent = 'The writing box could not be loaded.'; });
  }

  function openLedger() {
    settle(); sel = null; ledger = 'ledger'; stepFor = ''; walk = null; dropWriter();
    paint(); paintLedger();
  }
  // what is done and what is not, in one place, so nobody has to hunt the board for it
  function openMine() {
    settle(); closeList(); sel = null; ledger = 'mine'; stepFor = ''; walk = null; dropWriter();
    paint(); paintMine();
  }
  function paintMine() {
    const all = nodes(), today = day(), done = all.filter(n => !blank(n)).sort((a, b) => (b.at || 0) - (a.at || 0));
    const row = (n, words, small, run) => h(`button.nm-row.nm-t-${n.type}`, { type: 'button', on: { click: run } }, h('i'), h('span', h('b', words), small ? h('small', small) : null));
    const left = ordered(all).filter(n => n.seed || blank(n));
    showPanel([
      head('My answers'),
      h('div.nm-links', h('h4', `Answered (${done.length})`),
        done.length ? done.map(n => row(n, titleOf(n), `${zoneOf(n.zone).name} · ${whenTouched(n.at)}`, () => pick(n.id, { show: true }))) : h('p.nm-quiet', 'Nothing yet. Press a grey card and write a line.')),
      ...ZONES.map(z => {
        const here = left.filter(n => n.zone === z.id);
        if (!here.length) return null;
        if (!isOpen(z.id, today)) return h('div.nm-links', h('h4', `${z.name}: ${here.length} waiting, opens on day ${z.day}`));
        return h('div.nm-links', h('h4', `${z.name}: ${here.length} not yet`), here.map(n => row(n, question(n), '', () => { press(n.id); into(nodeEls.get(sel)); })));
      }),
    ]);
  }
  function paintLedger() {
    const all = nodes().filter(n => !blank(n) && isOpen(n.zone, day())), joined = links(all);
    const retold = flips(all, joined), again = repeats(all, joined), same = clusters(all);
    const none = text => h('p.nm-quiet', text);
    showPanel([
      head('Ledger'),
      proposals.length ? h('div.nm-links', h('h4', `Suggested (${proposals.length})`), h('p.nm-quiet', 'From the model on this computer. Nothing is linked until you accept it.'), proposals.map(proposal)) : null,
      h('div.nm-links', h('h4', `Flips (${retold.length})`),
        retold.length ? retold.map(([a, b]) => h('p.nm-flip', jump(a.id), h('span', 'retold as'), jump(b.id))) : none('None yet. A flip is a failure you gave a good name.')),
      h('div.nm-links', h('h4', `Repeats (${again.length})`),
        again.length ? again.map(([n, cases]) => h('p.nm-flip', jump(n.id), h('span', `${cases} linked ${cases === 1 ? 'case' : 'cases'}`))) : none('None yet.')),
      h('div.nm-links', h('h4', `Excuses that come back (${same.length})`),
        same.length ? same.map(([t, members]) => h('p.nm-flip', h('button.nm-jump', { type: 'button', on: { click: () => pick(members[0].id, { show: true }) } }, `“${t}”`), h('span', `${members.length} times, in ${names([...new Set(members.map(x => zoneOf(x.zone).name))])}`))) : none('None yet. Give two excuses the same group.')),
      h('p.nm-quiet', 'The ledger shows what you did and the story you put on it. It doesn’t say what any of it means.'),
    ]);
  }
  /** The panel again after something in it changed by a press. */
  const refresh = () => { if (ledger) (ledger === 'mine' ? paintMine : paintLedger)(); else if (walk) showWalk(walk.at); else if (sel) openNode(sel); else if (stepFor) openStep(stepFor); };

  // ---------- walking a chain ----------
  /** What a card's chain holds: only what is written and on a day that is open. */
  function chainOf(id) {
    const read = nodes().filter(n => !blank(n) && isOpen(n.zone, day()));
    return chain(id, read, links(read));
  }
  function startWalk(id) {
    settle(); closeList(); dropWriter();
    const ids = chainOf(id);
    walk = { ids, at: 0 };
    showWalk(Math.max(0, ids.indexOf(id)));
  }
  function showWalk(at) {
    dropWriter();
    walk.at = Math.max(0, Math.min(walk.ids.length - 1, at));
    const n = get(walk.ids[walk.at]);
    if (!n) return closePanel();
    sel = n.id; ledger = ''; stepFor = '';
    paint();
    const before = walk.ids.slice(0, walk.at);
    const tie = links(nodes()).filter(l => (l.a === n.id && before.includes(l.b)) || (l.b === n.id && before.includes(l.a)))
      .sort((x, y) => before.indexOf(otherEnd(y, n.id)) - before.indexOf(otherEnd(x, n.id)))[0];
    const last = walk.at === walk.ids.length - 1, type = TYPES[n.type] || TYPES.event;
    const button = (cls, iconName, label, run) => h(`button.nm-tool${cls}`, { type: 'button', on: { click: run } }, h('span.nm-ic', { html: icon(iconName, 14) }), h('span', label));
    const back = button('', 'chevron-left', 'Back', () => showWalk(walk.at - 1));
    back.disabled = !walk.at;
    const onward = !last ? button('.go', 'chevron-right', 'Next', () => showWalk(walk.at + 1))
      : !io.example && isOpen('r', day()) ? button('.go', 'flag', 'Act on this one', () => openStep(n.id))
        : button('.go', 'right', 'Start again', () => showWalk(0));
    const there = showPanel([
      head(`Chain · ${walk.at + 1} of ${walk.ids.length}`, `.nm-t-${n.type}`),
      h('div.nm-walk', { 'aria-hidden': 'true' }, walk.ids.map((id, i) => h(`i.nm-t-${get(id).type}${i === walk.at ? '.at' : ''}${i > walk.at ? '.ahead' : ''}`))),
      h('p.nm-quiet', tie ? `${tie.rel || 'linked'} · from “${titleOf(get(otherEnd(tie, n.id)))}”` : walk.at ? 'Another part of it' : 'It starts here'),
      h('h3.nm-ask', titleOf(n)),
      h('p.nm-quiet', [zoneOf(n.zone).name, type.name, n.when].filter(Boolean).join(' · ')),
      h('p.nm-said', preview(n.text) || (n.alt ? `Other move: ${n.alt}` : '')),
      h('div.nm-acts', back, onward),
      h('button.nm-jump', { type: 'button', on: { click: () => pick(n.id, { show: true }) } }, 'Open this card'),
    ]);
    const node = nodeEls.get(n.id);
    if (node) into(node);
    there.then(() => { if (walk && onward.isConnected) onward.focus({ preventScroll: true }); });
  }

  // ---------- the end of the map: one card, one next step, one day ----------
  function choose() {
    settle(); closeList();
    sel = null; ledger = ''; stepFor = ''; walk = null; choosing = true;
    banner.firstChild.textContent = 'Press the one card you will act on';
    banner.hidden = false; bootIn(banner);
    hidePanel(); paint();
  }
  function stopChoosing() { choosing = false; banner.hidden = true; paint(); }

  function openStep(which) {
    dropWriter();
    sel = null; ledger = ''; stepFor = which; walk = null; paint();
    const act = (iconName, label, run, cls = '') => h(`button.nm-tool${cls}`, { type: 'button', on: { click: run } }, h('span.nm-ic', { html: icon(iconName, 14) }), h('span', label));
    if (which === 'sent') {
      const s = data().step;
      if (!s) return closePanel();
      showPanel([
        head('One next step'), h('h3.nm-ask', s.text),
        h('p.nm-quiet', `By ${dayText(s.date)}. It is in your tasks, under Blindspot.`),
        get(s.id) ? h('p.nm-flip', h('span', 'From '), jump(s.id)) : null,
        h('div.nm-acts', act('list', 'Open in Tasks', () => io.openTasks(s.wbId), '.go'), act('right', 'Choose another', () => choose())),
      ]);
      return;
    }
    const card = get(which);
    if (!card) return closePanel();
    if (stepDraft.id !== which) stepDraft = { id: which, text: '', date: '' };
    const draft = stepDraft;
    let sending = false;
    const ready = () => { send.disabled = sending || !said(draft.text) || !draft.date; chosen.textContent = draft.date ? `By ${dayText(draft.date)}` : 'By when?'; };
    const input = h('input.nm-input', { type: 'text', maxlength: 120, autocomplete: 'off', 'aria-label': 'One next step', placeholder: 'One thing you can do' });
    input.value = draft.text;
    input.addEventListener('input', () => { draft.text = input.value; io.watch('map/step', input.value); ready(); });
    const month = createMonth({ min: io.today(), marks: () => ({ tag: draft.date }), onPick: d => { draft.date = d; month.paint(); ready(); } });
    const chosen = h('h4');
    const send = act('right', 'Send to Tasks', async () => {
      sending = true; ready();
      try {
        const r = await io.sendStep(draft.text.trim(), `From your Throughline: “${titleOf(card)}”`, draft.date);
        io.keepStep({ id: which, text: draft.text.trim(), date: draft.date, wbId: r.wbId, at: Date.now() });
        stepDraft = { id: '', text: '', date: '' };
        sound('success');
        if (!alive()) return;
        toast(`Added to “${r.wbTitle}”`, { label: 'Open', run: () => io.openTasks(r.wbId) }, '');
        if (stepFor === which) openStep('sent'); else paint();
      } catch (e) { sending = false; ready(); toast(`Couldn’t add the task: ${e.message}`); }
    }, '.go');
    ready();
    showPanel([
      head('One next step', `.nm-t-${card.type}`), h('p.nm-flip', jump(which)),
      h('h3.nm-ask', 'What is the one thing you will do about it?'), input,
      h('div.nm-links', chosen, month.el),
      h('div.nm-acts', send),
    ]).then(() => { if (stepFor === which && alive() && !draft.text) input.focus({ preventScroll: true }); });
  }

  // ---------- suggestions ----------
  async function suggest() {
    const today = day();
    // nothing that mentions self-harm is sent to the model
    const read = nodes().filter(n => !blank(n) && isOpen(n.zone, today) && !hasCrisis(`${n.title}\n${n.text}\n${n.alt}`));
    if (read.length < 2) return toast('Write two nodes first');
    const index = new Map(read.map((n, i) => [n.id, i]));
    const have = links(nodes()).filter(l => index.has(l.a) && index.has(l.b)).map(l => [index.get(l.a) + 1, index.get(l.b) + 1]);
    busy = true; paint();
    try {
      const pairs = await io.suggest(read.map(n => ({ zone: n.zone, type: n.type, title: titleOf(n), text: preview(n.text) })), have);
      if (!alive()) return;
      proposals = pairs.filter(p => read[p.a] && read[p.b]).map(p => ({ a: read[p.a].id, b: read[p.b].id, rel: p.rel }));
      busy = false; paint();
      if (!proposals.length) return toast('The model had nothing to suggest this time.');
      sound('receive'); openLedger();
    } catch (e) { busy = false; if (alive()) { paint(); toast(`The model couldn’t answer: ${e.message}`); } }
  }

  // ---------- moving about ----------
  function goZone(id) {
    closeList();
    const i = ZONES.findIndex(z => z.id === id);
    fly(() => moveTo((view.clientWidth - ZONE_W * zoom) / 2 - i * ZONE_W * zoom, 0));
  }
  view.addEventListener('wheel', e => {
    e.preventDefault();
    const move = wheelMove(e), r = view.getBoundingClientRect();
    if (move.zoom) return zoomAt(move.zoom ** PACE, e.clientX - r.left, e.clientY - r.top);
    closeList();
    // a trackpad sends many small moves; they are added up and taken once a screen frame, so it glides evenly
    wheeled.x += move.dx * PACE; wheeled.y += move.dy * PACE;
    wheeled.frame ||= requestAnimationFrame(() => {
      const { x, y } = wheeled; wheeled = { x: 0, y: 0, frame: 0 };
      moveTo(pan.x - x, pan.y - y);
    });
  }, { passive: false });
  let wheeled = { x: 0, y: 0, frame: 0 };
  // Dragging in the small map: its picture holds still under the pointer, the frame is carried from where it was
  // taken hold of, and the canvas follows once a screen frame.
  let steering = null;
  mini.addEventListener('pointerdown', e => {
    e.preventDefault(); closeList(); mini.setPointerCapture(e.pointerId);
    const back = mini.getScreenCTM().inverse(), p = new DOMPoint(e.clientX, e.clientY).matrixTransform(back);
    const look = { x: -pan.x / zoom, y: -pan.y / zoom, w: view.clientWidth / zoom, h: view.clientHeight / zoom };
    const inside = p.x >= look.x && p.x <= look.x + look.w && p.y >= look.y && p.y <= look.y + look.h;
    steering = { back, dx: inside ? p.x - look.x : look.w / 2, dy: inside ? p.y - look.y : look.h / 2, frame: 0 };
    if (!inside) { const from = canvas.style.transform; steer(p); glide(from); } // a press elsewhere goes there, in three steps
  });
  const steer = p => moveTo(-(p.x - steering.dx) * zoom, -(p.y - steering.dy) * zoom);
  mini.addEventListener('pointermove', e => {
    if (!steering || !mini.hasPointerCapture(e.pointerId)) return;
    steering.at = new DOMPoint(e.clientX, e.clientY).matrixTransform(steering.back);
    steering.frame ||= requestAnimationFrame(() => { if (!steering) return; steering.frame = 0; steer(steering.at); });
  });
  mini.addEventListener('lostpointercapture', () => { if (!steering) return; cancelAnimationFrame(steering.frame); steering = null; apply(); });
  const resized = new ResizeObserver(() => apply());
  resized.observe(view);
  let space = false;
  const spaced = e => {
    if (e.code !== 'Space' || !el.getClientRects().length || e.target.closest?.('input, textarea, button, [contenteditable="true"]')) return;
    space = e.type === 'keydown'; view.classList.toggle('space', space); e.preventDefault();
  };
  addEventListener('keydown', spaced); addEventListener('keyup', spaced);
  // Ctrl+Z, Ctrl+Shift+Z (or Ctrl+Y) and Delete, anywhere on the board but in a writing place
  const keys = e => {
    if (!el.getClientRects().length || intro || birth || e.defaultPrevented || e.composedPath()[0]?.closest?.('input, textarea, [contenteditable="true"]')) return;
    const k = e.key.toLowerCase(), cmd = e.ctrlKey || e.metaKey;
    if (cmd && (k === 'z' || k === 'y')) { e.preventDefault(); sound('pick'); return k === 'y' || e.shiftKey ? redo() : undo(); }
    const at = document.activeElement?.closest?.('.nm-node')?.dataset.id || sel;
    if ((e.key === 'Delete' || e.key === 'Backspace') && !cmd && at) { e.preventDefault(); remove(at); if (sel === at) { sel = null; hidePanel(); } paint(); }
  };
  addEventListener('keydown', keys);

  function tidy() {
    const moved = nodes().filter(n => Number.isFinite(n.x)), was = spots().filter(s => Number.isFinite(s.x));
    const place_ = (list_, at) => {
      for (const n of list_) { if (drafts.has(n.id)) drafts.set(n.id, n); else put('nodes', n); }
      for (const s of at) put('spots', s);
      paint();
    };
    const op = did(() => place_(moved.map(({ x, y, ...rest }) => rest), was.map(({ x, y, ...rest }) => rest)), () => place_(moved, was));
    offerUndo('Back where they started', op);
  }

  /** The pointer on a node: its dot draws a link, the rest of it moves it. A finger scrolls instead of moving. */
  function grab(e, node) {
    delete node.dataset.moved;
    const id = node.dataset.id, port = e.target.closest('.nm-port'), n = get(id), seed = !n && SEED.get(id);
    // any card can be moved, a question too and on any day; only an open, written-in card can start a link
    if (e.button || space || linking || !(n || seed) || (port && !(n && isOpen(n.zone, day()))) || (e.pointerType === 'touch' && !port)) return;
    if (port) e.preventDefault();
    const start = { x: e.clientX, y: e.clientY }, from = place.get(id);
    let moving = false, ghost = null, over = null, to = null, mine = [], frame = 0;
    const follow = () => { frame = 0; node.style.left = `${to.x}px`; node.style.top = `${to.y}px`; place.set(id, to); pull(mine); };
    node.setPointerCapture(e.pointerId);
    const move = ev => {
      const dx = (ev.clientX - start.x) / zoom, dy = (ev.clientY - start.y) / zoom;
      if (!moving) {
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 10) return; // less is a press whose hand shook
        moving = true; node.dataset.moved = '1'; sound('lift');
        node.classList.add(port ? 'from' : 'held');
        if (port) lines.append(ghost = svgEl('path', { class: 'ghost' }));
        else {
          mine = [...lines.querySelectorAll('g')].filter(w => w.of && (w.dataset.a === id || w.dataset.b === id));
          lines.classList.add('still'); // the walking blocks wait: painting them all is what made this crawl
        }
      }
      if (port) {
        const box = canvas.getBoundingClientRect();
        const x = (ev.clientX - box.left) / zoom, y = (ev.clientY - box.top) / zoom, x1 = from.x + NODE_W;
        ghost.setAttribute('d', `M${x1} ${from.y + NODE_H / 2}H${(x1 + x) / 2}V${y}H${x}`);
        const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.nm-node');
        over?.classList.remove('to');
        over = hit && hit !== node && !hit.classList.contains('seed') ? hit : null;
        over?.classList.add('to');
      } else {
        const next = { x: Math.max(0, Math.round((from.x + dx) / SNAP) * SNAP), y: Math.max(72, Math.round((from.y + dy) / SNAP) * SNAP) };
        if (to && next.x === to.x && next.y === to.y) return;
        if (to) sound('type', { gain: 0.4 }); // a faint tick at each place it snaps to
        to = next;
        frame ||= requestAnimationFrame(follow);
      }
    };
    const end = ev => {
      node.removeEventListener('pointermove', move); node.removeEventListener('pointerup', end); node.removeEventListener('pointercancel', end);
      ghost?.remove(); over?.classList.remove('to');
      cancelAnimationFrame(frame); lines.classList.remove('still');
      if (frame) follow();
      if (!moving) { if (port) node.dataset.moved = '1'; return; }
      node.classList.remove('from', 'held');
      if (port) { if (ev.type === 'pointerup' && over && connect(id, over.dataset.id)) pick(id); paint(); }
      else if (to) {
        sound('drop');
        const asked = seed ? id : SEED.has(n.ask) ? n.ask : '', at = to;
        const wasSpot = asked ? (data().spots || []).find(s => s.id === asked) : null, card = seed ? null : get(id);
        const move_ = (spot_, node_) => {
          if (spot_) put('spots', spot_);
          if (node_) { if (drafts.has(id)) drafts.set(id, node_); else put('nodes', node_); }
        };
        did(() => move_(asked && { id: asked, x: at.x, y: at.y }, card && { ...card, x: at.x, y: at.y }),
          () => { move_(asked && (wasSpot || { id: asked, gone: true }), card); paint(); });
        settled(mine);
      }
    };
    node.addEventListener('pointermove', move); node.addEventListener('pointerup', end); node.addEventListener('pointercancel', end);
  }

  // The ground is dragged to look around, and a press on it closes the panel. A finger (and the middle button, or
  // Space held) drags from anywhere, cards too; two fingers pinch.
  const fingers = new Map();
  let drag = null, apart = 0, dragged = false;
  const middle = () => { const [a, b] = [...fingers.values()], r = view.getBoundingClientRect(); return { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top, far: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
  view.addEventListener('pointerdown', e => {
    const anywhere = e.pointerType === 'touch' || e.button === 1 || space;
    if (!anywhere && (e.button || e.target.closest('button, .nm-node'))) return;
    if (e.target.closest('.nm-port')) return; // that drag makes a link
    if (e.target.closest('.hit, .nm-rel, .nm-cut')) return; // a press on a link is about that link
    if (cut) { cut = ''; paint(); }
    if (e.button === 1) e.preventDefault();
    if (e.pointerType === 'touch') fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragged = false;
    if (fingers.size > 1) { apart = middle().far; drag = null; dragged = true; return; }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: { ...pan }, ground: !e.target.closest('button, .nm-node') };
  });
  const dragging = e => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size > 1) { const m = middle(); zoomAt(m.far / apart, m.x, m.y); apart = m.far; return; }
    if (!drag || e.pointerId !== drag.id) return;
    if (!dragged && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    if (!dragged) { dragged = true; closeList(); view.classList.add('panning'); view.setPointerCapture(e.pointerId); }
    moveTo(drag.from.x + e.clientX - drag.x, drag.from.y + e.clientY - drag.y, true);
  };
  const dropped = e => {
    fingers.delete(e.pointerId);
    if (!drag || e.pointerId !== drag.id) return;
    const press_ = !dragged && drag.ground && e.type === 'pointerup' && !e.button;
    drag = null; view.classList.remove('panning');
    if (dragged) snap();
    if (press_ && (sel || ledger || stepFor)) closePanel();
  };
  view.addEventListener('pointermove', dragging); view.addEventListener('pointerup', dropped); view.addEventListener('pointercancel', dropped);
  view.addEventListener('click', e => { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true); // a drag is not a press
  el.addEventListener('keydown', e => {
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest('input, textarea, [contenteditable="true"]')) {
      if (e.shiftKey && e.code === 'Digit1') { e.preventDefault(); return fly(fit); }
      if (e.shiftKey && e.code === 'Digit0') { e.preventDefault(); return zoomAt(1 / zoom); }
      if (e.key === '+' || e.key === '=') { e.preventDefault(); return zoomAt(1.25); }
      if (e.key === '-') { e.preventDefault(); return zoomAt(1 / 1.25); }
    }
    if (walk && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.target.closest('input')) { e.preventDefault(); return showWalk(walk.at + (e.key === 'ArrowRight' ? 1 : -1)); }
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (cut) { cut = ''; paint(); }
    else if (list) { const b = list.button; closeList(); b.focus(); }
    else if (choosing) stopChoosing();
    else if (linking) stopLinking();
    else if (sel || ledger || stepFor) { const was = sel; closePanel(); nodeEls.get(was)?.focus({ preventScroll: true }); }
  });

  /** Back and the name, then anything that has to be said or asked, and only then the board: it is never glimpsed first. */
  async function arrive() {
    for (const part of [back, title]) { if (!alive()) return; show(part); await beat(); }
    const ask = () => { if (!io.example && !data().born && !localStorage.getItem(BORN_SKIP)) askBirth(board); else board(); };
    if (!introSeen()) openIntro(ask); else ask();
  }
  async function board() {
    if (!alive()) return;
    for (const part of [count, bar]) { show(part); await beat(); if (!alive()) return; }
    paint();
    show(stage);
    // the zones, then the nodes a few at a time, then what joins them
    lines.classList.add('wait'); rels.classList.add('wait');
    const all = [...canvas.querySelectorAll('.nm-node')].sort((a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft);
    build(zones.map(z => z.firstChild));
    build(all, 160);
    await beat(14);
    lines.classList.remove('wait'); rels.classList.remove('wait');
    if (alive()) g.showOff(el);
  }

  return {
    el,
    /** Called once it is on the page, and again whenever the data may have changed elsewhere. */
    update() {
      if (!started) { started = true; arrive(); return; }
      paint();
      // never pull the page from under a word being written
      if (sel && !panel.contains(document.activeElement) && !get(sel)) closePanel();
    },
    async leave() {
      el.style.pointerEvents = 'none'; closeList();
      await away([['wipe', [back, title, count]], ['wipe', bar], ['wipe', stage]]);
    },
    destroy() {
      settle(); dropWriter(); closeList(); intro?.destroy(); birth?.destroy(); g.destroy();
      removeEventListener('pointerdown', outside, true);
      removeEventListener('keydown', spaced); removeEventListener('keyup', spaced); removeEventListener('keydown', keys);
      resized.disconnect();
      focusBtn.remove();
      el.remove();
    },
  };
}
