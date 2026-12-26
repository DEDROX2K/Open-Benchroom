// The website, played like the app. The kit in kit/ is copied from web/ (only kit/ui.js is written for the site).
// Nothing is sent anywhere: the only things kept are in this browser's own storage.
import './kit/focus-ring.js';
import { h, icon } from './kit/ui.js';
import { game, late, show, still } from './kit/game.js';
import { beat, arrive, leave, words, type, untype } from './motion.js';
import { buildScreens, buildViewers } from './screens.js';
import { waiting } from './kit/loading.js';
import { installTheme } from './theme.js';
import { installSound, play, soundOn, setSound, soundVolume, setVolume, onSoundChange } from './kit/sound.js';
import { installIconLife } from './kit/icon-life.js';
import { installTooltips } from './kit/tooltip.js';
import { TARGET } from './kit/target.js';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const SEEN = 'ob.site.welcomed';
// a browser with storage switched off must still get the site
const keep = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };

installSound({ on() {} });
installIconLife();
installTooltips();
installTheme();

// ---------- the download is switched off: it has no address at all, and says why when pressed ----------
let toastTimer;
function toast(text) {
  const t = $('#toast');
  t.textContent = text; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
}
addEventListener('click', e => {
  if (!e.target.closest?.('[data-download]')) return;
  play('warning');
  toast('Not ready yet. The download opens when we are done.');
});

const soundButton = $('#sound');
const paintSound = on => { soundButton.innerHTML = icon(on ? 'sound' : 'mute'); soundButton.setAttribute('aria-pressed', String(on)); soundButton.setAttribute('data-tip', soundButton.title); soundButton.removeAttribute('title'); };
soundButton.hidden = false;
const volume = $('#volume');
volume.value = Math.round(soundVolume() * 100);
volume.addEventListener('input', () => setVolume(volume.value / 100));
volume.addEventListener('change', () => play('select'));
paintSound(soundOn());
onSoundChange(paintSound);
soundButton.addEventListener('click', () => setSound(!soundOn()));

// ---------- the first screen: the app's sign-in page, with its notes ----------
const NOTES = [
  { head: 'A Thinking Bench', icon: 'sparkles', text: 'For the model running on your own PC. Write pages, run your tasks, lay ideas on a board and find your compass. Free, forever.', art: ['11111', '10001', '10101', '10001', '11111'] },
  { head: 'Ask Your Own AI', icon: 'ai-chat', text: 'It runs on your computer without internet - it is you and your subconscious. Bring it all out dear. This is the place to put down every bit of your fear and internal traits in an interactive palette.', art: ['00100', '01010', '10101', '01010', '00100'] },
  { head: 'Write Pages', icon: 'page-new', text: 'Notes, plans and long thoughts, built block by block.', art: ['11110', '10011', '10101', '10001', '11111'] },
  { head: 'Run Your Tasks', icon: 'tasks-new', text: 'Lists, dates and a calendar, so today is one look away.', art: ['00001', '00011', '10110', '11100', '01000'] },
  { head: 'Lay Ideas On A Board', icon: 'board-new', text: 'Put thoughts side by side and draw the lines between them.', art: ['11000', '11000', '00100', '00011', '00011'] },
  { head: 'Find Your Compass', icon: 'compass', text: 'Write about your past, present and future, then check in each week.', art: ['00100', '01110', '11111', '01110', '00100'] },
  { head: 'Your Files Are Yours', icon: 'folder', text: 'They stay in a hidden folder in your own Google Drive.', art: ['01110', '01010', '11111', '11011', '11111'] },
];
const COMPASS_NOTES = [
  { head: 'Find Your Compass', icon: 'compass', text: 'The side about you: past, present and future.', art: ['00100', '01110', '11111', '01110', '00100'] },
  { head: 'Calibration', icon: 'c-user', text: 'Sixty statements, drawn as a five-trait map.', art: ['00100', '01010', '10001', '01010', '00100'] },
  { head: 'Sector Grid', icon: 'c-grid', text: 'Each part of life: now, and as you want it.', art: ['11011', '11011', '00000', '11011', '11011'] },
  { head: 'Loop Map', icon: 'c-loop', text: 'Habit, trigger, and the lie that keeps it going.', art: ['01110', '10001', '10101', '10000', '01111'] },
  { head: 'Fear', icon: 'c-fire', text: 'Name it, rate it, follow it down.', art: ['00100', '00110', '01110', '11111', '01110'] },
  { head: 'Life Timeline', icon: 'c-timeline', text: 'Your eras, their moments, how each felt.', art: ['10000', '10000', '11111', '00001', '00001'] },
];
const BODY = '<svg viewBox="1420 75 580 280" aria-hidden="true"><image href="img/body.png" width="704" height="1995" transform="translate(1419.91 350.135) rotate(-90) scale(0.385)"/></svg>';
const MARK = TARGET.replace('</svg>', '<rect class="si-core" x="-11" y="-11" width="22" height="22" /></svg>');

function hero(root, notes, next) {
  const g = game();
  const phone = matchMedia('(max-width: 640px)').matches;
  const squares = g.squares(phone ? { width: innerWidth - 32 } : {});
  const pages = notes.map(n => {
    const words = t => t.split(' ').map(w => late(h('span.gm-word', w)));
    const head = words(n.head), body = words(n.text), spaced = list => list.flatMap(w => [w, ' ']);
    return { head, body, title: h('div.gm-slide', { 'aria-hidden': 'true' }, h('h1', spaced(head))), el: h('div.gm-slide', { 'aria-hidden': 'true' }, h('span.si-pic', { html: icon(n.icon, 16) }), h('p', spaced(body))) };
  });
  const title = late(h('div.si-title', pages.map(p => p.title)));
  const labelled = btn => { const label = words(btn.lastElementChild); late(btn); return { btn, label }; };
  const card = late(h('div.si-card', { 'aria-live': 'polite' }, pages.map(p => p.el)));
  const arrow = (cls, label, step) => h(`button.${cls}`, { type: 'button', 'aria-label': label, html: icon(step < 0 ? 'chevron-left' : 'chevron-right', 28), on: { click: () => go(at + step) } });
  const arrows = [late(arrow('si-prev', 'Previous note', -1)), late(arrow('si-next', 'Next note', 1))];
  const nav = h('div.si-arrows', arrows);
  const sliver = late(h('i.si-sliver', { 'aria-hidden': 'true' }));
  const art = late(h('div.si-art', { html: BODY }));
  const mark = late(h('div.tc-target.si-target'));
  const around = h('button.gm-google', { type: 'button', on: { click: () => welcome() } }, h('span.gm-ic', { html: icon('right', 16) }), h('span', 'Show me around'));
  const download = h('button.gm-google.off', { type: 'button', 'data-download': true, 'aria-disabled': 'true', title: 'Not ready yet' }, h('span.gm-ic', { html: icon('download', 16) }), h('span', 'Download · soon'));
  const down = late(h('a.down', { href: next }, 'Scroll to look inside ↓'));
  const online = h('a.gm-google.go', { href: 'https://open-benchroom.pages.dev' }, h('span.gm-ic', { html: icon('hand-raised', 16) }), h('span', 'Open the app'));
  const choices = [labelled(online), labelled(around), labelled(download)];
  const el = h('div.gm-stage.gm-page', art, mark,
    h('div.si-main', h('div.si-head', title, nav), h('div.si-strip', sliver, card, squares.el), h('div.gm-answers', h('div.gm-choices', online, around, download))),
    down);
  root.replaceChildren(el);

  let painting = 0;
  async function paint(picture, animate = true) {
    const mine = ++painting, columns = [...squares.el.children];
    const seen = Math.min(columns.length, Math.ceil((squares.el.clientWidth || innerWidth) / 28) + 1), jump = Math.ceil(seen / 6);
    for (let x = 0; x < columns.length; x += x < seen ? jump : columns.length) {
      if (mine !== painting) return;
      columns.slice(x, x < seen ? x + jump : undefined).forEach((col, i) => [...col.children].forEach((c, y) => {
        const on = picture[y]?.[(x + i) % 5] === '1';
        if (c.classList.contains('w') === on) return;
        c.classList.toggle('w', on);
        // a square that changes colour is put down again, on its own
        if (animate && x < seen && !still()) c.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 480, easing: 'steps(3, end)' });
      }));
      if (animate && x < seen) await g.beat();
    }
  }

  // the heading and the note leave to one side and the next come in from the other, each inside its own edges
  const moved = [title, card];
  const slide = (from, to) => moved.map(el => el.animate([from, to], { duration: 240, easing: 'steps(3, end)', fill: 'forwards' }));
  const beside = dir => ({ transform: `translateX(${dir * 100}%)`, clipPath: dir > 0 ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)' });
  const HOME = { transform: 'none', clipPath: 'inset(0 0 0 0)' };
  let at = 0, run = 0, sliding = [];
  async function go(to) {
    const next = (to + pages.length) % pages.length, old = pages[at];
    if (next === at && old.el.classList.contains('on')) return;
    const mine = ++run;
    const turning = old !== pages[next] && old.el.classList.contains('on') && !still(), dir = to > at ? 1 : -1;
    at = next;
    sliding.forEach(a => a.cancel());
    if (turning) {
      sliding = slide(HOME, beside(-dir));
      await g.beat(3);
      if (mine !== run) return;
    }
    for (const p of pages) for (const e of [p.el, p.title]) { e.classList.remove('on'); e.setAttribute('aria-hidden', 'true'); }
    const page = pages[at];
    [...page.head, ...page.body].forEach(late);
    for (const e of [page.el, page.title]) { e.classList.add('on'); e.removeAttribute('aria-hidden'); }
    paint(notes[at].art);
    arrive(page.el.firstChild, 'grow');
    if (turning) { // it arrives already written
      [...page.head, ...page.body].forEach(show);
      sliding.forEach(a => a.cancel());
      sliding = slide(beside(dir), HOME);
      return;
    }
    for (const [list, n] of [[page.head, 1], [page.body, 3]]) for (let i = 0; mine === run && i < list.length; i += n) { list.slice(i, i + n).forEach(show); await g.beat(); }
  }

  addEventListener('keydown', e => {
    if ($('.welcome') || !root.offsetHeight || scrollY > innerHeight / 2) return;
    if (e.key === 'ArrowRight') go(at + 1); else if (e.key === 'ArrowLeft') go(at - 1);
  });

  return async function open() {
    openBar();
    show(sliver); await g.beat();
    show(card); await g.beat(2);
    show(title); await g.beat(2);
    go(0); paint(notes[0].art, false); squares.fill();
    for (const a of arrows) { show(a); await g.beat(); }
    for (const { btn, label } of choices) { show(btn); await g.beat(2); await type(label); }
    g.showOff(el);
    show(art); await g.beat(3);
    show(mark); mark.innerHTML = MARK;
    await g.beat(3);
    arrive(down, 'grow');
  };
}

// each side and the way into the app carry their own drawing
for (const [selector, name] of [['.sides a[data-side="bench"]', 'eye'], ['.sides a[data-side="compass"]', 'compass']]) {
  const link = $(selector), label = link.textContent;
  link.setAttribute('aria-label', label);
  link.title = label;
  link.replaceChildren();
  link.innerHTML = icon(name, 16) + `<span class="lbl">${label}</span>`;
}
for (const selector of ['.top > .open', '.end-actions .pill.go']) $(selector).insertAdjacentHTML('afterbegin', icon('hand-raised', 16));

// the top bar is put together one piece at a time too
const bar = $$('.top > .brand, .sides a, .top nav a, .top > .open, .top > button');
if (!still()) bar.forEach(late);
let barOpen = false;
async function openBar() {
  if (barOpen) return;
  barOpen = true;
  setTimeout(() => $('.sides').classList.add('named'), 5000);
  setTimeout(() => $('.sides').classList.remove('named'), 15000);
  for (const piece of bar) { arrive(piece, 'grow'); await beat(); }
}

// ---------- the welcome: the app has two sides, and you pick which one to see ----------
const SIDES = [
  { cls: 'bench', name: 'Benchroom', mark: 'eye', to: '#top', line: 'Your workbench. Write, plan and get things done, with an AI that runs on your own computer.', has: 'Pages · Tasks · Calendar · Board · Your AI' },
  { cls: 'compass', name: 'Compass', mark: 'compass', to: '#compass', line: 'The side about you. Look at your past, present and future, one question at a time.', has: 'Calibration · Sector grid · Loop map · Fear · Life timeline' },
];
let openHero = () => {}, openCompass = () => {};

function welcome() {
  if ($('.welcome')) return;
  const g = game(), back = document.activeElement;
  const rest = $$('body > :not(#toast):not(script)');
  const card = h('div.gm-card'), answers = h('div.gm-answers'), sliver = h('i.gm-sliver', { 'aria-hidden': 'true' });
  const squares = g.squares();
  late(sliver); late(card);
  const skip = h('button.skipit', { type: 'button', on: { click: () => close() } }, 'Skip');
  const el = h('div.gm-stage.welcome', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Welcome to Benchroom' }, skip, h('div.gm-strip', sliver, card, squares.el), answers);
  document.body.append(el);
  rest.forEach(n => { n.inert = true; });
  document.documentElement.style.overflow = 'hidden';

  let closing = false, turn = 0;
  /** What is being asked goes, in the opposite order it came: answers last first, then the words. */
  async function clear() {
    answers.inert = true;
    const parts = $$('.gm-side', answers).reverse();
    for (const part of parts) { leave(part, 'grow'); await g.beat(); }
    if (parts.length) await g.beat(2);
    await untype($$('.gm-word', card), 3);
    answers.replaceChildren();
    answers.inert = false;
  }
  async function close(to) {
    if (closing) return;
    closing = true; turn++;
    keep(SEEN, '1');
    el.style.pointerEvents = 'none';
    await clear();
    leave(skip, 'grow');
    const cells = [...squares.el.querySelectorAll('i.g:not(.gm-later)')];
    squares.settle();
    for (let i = 0; i < cells.length; i += 3) { cells.slice(i, i + 3).forEach(c => leave(c, 'grow')); await g.beat(); }
    leave(card); await g.beat(2);
    leave(sliver); await g.beat(3);
    g.destroy(); el.remove();
    removeEventListener('keydown', esc);
    rest.forEach(n => { n.inert = false; });
    document.documentElement.style.overflow = '';
    if (to) visit(to);
    else back?.focus?.({ preventScroll: true });
    openHero();
  }
  const esc = e => { if (e.key === 'Escape') close(); };
  addEventListener('keydown', esc);

  /** The last question leaves, then: surface, words, squares, and the answers one by one. */
  async function ask(text, parts, art) {
    const mine = ++turn, gone = () => mine !== turn || !g.alive();
    if (card.firstChild) await clear();
    if (gone()) return;
    const question = g.say('h2', text);
    card.replaceChildren(question);
    show(sliver); await g.beat();
    show(card); squares.pattern(art); await g.beat(2);
    await question.enter();
    if (gone()) return;
    answers.replaceChildren(...parts.map(p => p.el));
    for (const p of parts) { if (gone()) return; await p.enter(); }
  }
  /** One side: what it is called, what it is for and what is in it. */
  function side({ cls, name, mark, to, line, has }) {
    const title = h('b', h('span.gm-ic', { html: icon(mark, 16) }), name), about = h('span', line), inside = h('small', has);
    const lines = [words(about), words(inside)];
    const el = late(h(`button.gm-side.${cls}`, { type: 'button', on: { click: () => { play('complete'); close(to); } } }, title, about, inside));
    return { el, enter: async () => { show(el); await g.beat(3); for (const list of lines) await type(list, 3); } };
  }

  function hello() {
    const [bench, compass] = SIDES.map(side);
    const pair = h('div.gm-sides', bench.el, compass.el);
    ask('Hello. There are two sides here. Which would you like to see?', [{ el: pair, enter: async () => {
      bench.enter();
      bench.el.focus({ preventScroll: true });
      await g.beat(2);
      await compass.enter();
    } }], NOTES[1].art);
  }

  g.beat().then(hello);
}
$('[data-welcome]').addEventListener('click', welcome);

// ---------- two sides: Benchroom and Compass, one shown at a time ----------
// "Your files", "Set up" and the end belong to both, so going to one of them stays on the side you are on.
function setSide(hash) {
  const root = document.documentElement;
  const side = ['#compass', '#compass-look'].includes(hash) ? 'compass' : ['#yours', '#setup', '#faq'].includes(hash) ? root.dataset.side || 'bench' : 'bench';
  root.dataset.side = side;
  if (side === 'compass') openCompass();
  for (const a of $$('.sides a')) a.dataset.side === side ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
}
/** Show the side a link belongs to, then go there: a side starts at the top, anything else at its own heading. */
function go(hash) {
  setSide(hash);
  if (hash === '#top' || hash === '#compass' || !hash) scrollTo({ top: 0 });
  else document.getElementById(hash === '#compass-look' ? 'compass' : hash.slice(1))?.scrollIntoView();
}
function visit(hash) {
  if (location.hash !== hash) history.pushState(null, '', hash);
  // the first time back from Compass, the loading screen covers the switch; after that it is immediate
  const root = document.documentElement, toBench = root.dataset.side === 'compass' && !['#compass', '#yours', '#setup', '#faq'].includes(hash);
  if (toBench && !keep('ob.site.switched')) { keep('ob.site.switched', '1'); waiting('Benchroom', () => go(hash), { after: 0, least: 2000 }); }
  else go(hash);
}
addEventListener('click', e => {
  const link = e.target.closest?.('a[href^="#"]');
  if (!link || link.classList.contains('skip') || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  visit(link.getAttribute('href'));
});
addEventListener('popstate', () => go(location.hash));

// ---------- up and down, a slide at a time ----------
const slides = () => $$('#hero, #compass-hero, main > section').filter(s => s.offsetHeight);
const pager = $$('.pager button');
for (const button of pager) {
  button.innerHTML = icon(button.dataset.step < 0 ? 'chevron-up' : 'chevron-down');
  button.addEventListener('click', () => {
    const list = slides(), top = $('.top').offsetHeight;
    // the slide under the top bar now: the last one that has reached it
    const at = list.findLastIndex(s => s.getBoundingClientRect().top <= top + 8);
    const next = list[Math.max(0, Math.min(list.length - 1, at + Number(button.dataset.step)))];
    scrollTo({ top: next.getBoundingClientRect().top + scrollY - top, behavior: 'instant' });
  });
}
let lastY = scrollY;
addEventListener('scroll', () => {
  const moved = scrollY - lastY;
  lastY = scrollY;
  const button = pager[moved > 0 ? 1 : 0];
  if (!moved || button.classList.contains('hit')) return;
  pager.forEach(b => b.classList.toggle('hit', b === button));
  setTimeout(() => button.classList.remove('hit'), 480);
}, { passive: true });
go(location.hash);

// ---------- the Compass spaces, as the app lists them; the ones not built say Soon ----------
const GROUPS = [
  ['Start here', [['Calibration', 'Sixty statements about you, in five stops, drawn as a five-trait map.', true]]],
  ['Notice what repeats', [['Loop Map', 'Habit, trigger, and the lie that keeps it going.', true], ['Weather Log', 'The feeling you had, hour by hour.'], ['Body Map', 'Where you feel it, and what it is.'], ['Energy Ledger', 'What drained you and what restored you.']]],
  ['Say what it is', [['Feeling Ladder', 'Climb from “okay” to the exact feeling.'], ['Unsaid Board', 'Things you would say, kept unsent.'], ['Rehearsal Room', 'Practise a hard conversation.']]],
  ['Weigh it', [['Fear', 'Name it, rate it, and follow it down to what is beneath.', true], ['Control Grid', 'What you can control, and what matters.'], ['Worst-Case Ladder', 'Test your fears against what is true.'], ['Sector Grid', 'Each part of life: now, and as you want it.', true]]],
  ['Know yourself', [['Role Wheel', 'The roles you play and what they cost.'], ['Life Timeline', 'Your eras, their moments, how each felt.', true], ['Permission Slips', 'What you are waiting to be allowed to do.'], ['Comparison Trace', 'Who you measure yourself against.']]],
];
const SPACE_ICONS = { Calibration: 'user', 'Loop Map': 'loop', 'Weather Log': 'cloud', 'Body Map': 'user', 'Energy Ledger': 'battery', 'Feeling Ladder': 'ladder', 'Unsaid Board': 'sticky-note', 'Rehearsal Room': 'voice-duo', Fear: 'fire', 'Control Grid': 'grid-2x2', 'Worst-Case Ladder': 'warning', 'Sector Grid': 'grid', 'Role Wheel': 'mask', 'Life Timeline': 'timeline', 'Permission Slips': 'key', 'Comparison Trace': 'users' };
$('#spaces').append(...GROUPS.flatMap(([name, list]) => [
  h('h4.a', name),
  h('ul.cards', list.map(([space, , built]) => h(`li.a${built ? '' : '.soon'}`, h('b', h('span.space-ic', { html: icon('c-' + SPACE_ICONS[space], 16) }), space, built ? null : h('em', 'Soon'))))),
]));

buildViewers();
// each screen is built as you reach it, one part after another
buildScreens();
const page = game();

// the squares at the end, filling once you get there
{
  const holder = $('.squares');
  const squares = page.squares({ width: Math.min(innerWidth - 32, 600) });
  holder.append(squares.el);
  const fill = () => { squares.pattern(); setTimeout(() => squares.fill(), 900); };
  if ('IntersectionObserver' in window) {
    const once = new IntersectionObserver(([e]) => { if (e.isIntersecting) { once.disconnect(); fill(); } });
    once.observe(holder);
  } else fill();
}

// the tab of the screen you are on
if ('IntersectionObserver' in window) {
  const links = new Map($$('.top nav a').map(a => [a.getAttribute('href').slice(1), a]));
  const spy = new IntersectionObserver(entries => {
    for (const e of entries) links.get(e.target.id)?.classList.toggle('on', e.isIntersecting);
  }, { rootMargin: '-40% 0px -59% 0px' });
  $$('main > section[id]').forEach(s => spy.observe(s));
}

const once = make => { let open, done = false; return () => { if (done) return; done = true; open = make(); open(); }; };
openHero = once(() => hero($('#hero'), NOTES, '#pages'));
openCompass = once(() => hero($('#compass-hero'), COMPASS_NOTES, '#compass-look'));
if (document.documentElement.dataset.side === 'compass') openCompass();
// someone who has been here before, or came by a link to one screen, goes straight in
// a first visit starts on the loading screen (already in the page), then the welcome
if (keep(SEEN) || location.hash.length > 1) openHero(); else waiting('Benchroom', () => {}, { after: 0, least: 2000 }).then(welcome);
