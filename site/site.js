// The website, played like the app. The kit in kit/ is copied from web/ (only kit/ui.js is written for the site).
// Nothing is sent anywhere: the only things kept are in this browser's own storage.
import './kit/focus-ring.js';
import { h, icon } from './kit/ui.js';
import { game, late, still } from './kit/game.js';
import { beat, arrive } from './motion.js';
import { firstScreens } from './first.js';
import { intro } from './intro.js';
import { buildScreens, buildViewers } from './screens.js';
import { buildWake } from './wake.js';
import { logoSvg } from './kit/logo-anim.js';
import { compassMap } from './compass-map.js';
import { waiting } from './kit/loading.js';
import { installTheme } from './theme.js';
import { installSound, play, soundOn, setSound, soundVolume, setVolume, onSoundChange } from './kit/sound.js';
import { installIconLife } from './kit/icon-life.js';
import { installTooltips } from './kit/tooltip.js';
import { installAppearSounds } from './appear.js';
import { buildShelf } from './shelf.js';
import { tickFavicon } from './favicon.js';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
// a browser with storage switched off must still get the site
const keep = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };

installSound({ on() {} });
installAppearSounds();
buildShelf(document.getElementById('shelf'));
tickFavicon();
installIconLife();
installTooltips();
installTheme();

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

// each side and the way into the app carry their own drawing; Benchroom's is the logo itself
const drawing = name => (name === 'logo' ? logoSvg({ height: 16 }) : icon(name, 16));
for (const [selector, name] of [['.sides a[data-side="bench"]', 'logo'], ['.sides a[data-side="compass"]', 'compass']]) {
  const link = $(selector), label = link.textContent;
  link.setAttribute('aria-label', label);
  link.title = label;
  link.replaceChildren();
  link.innerHTML = drawing(name) + `<span class="lbl">${label}</span>`;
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

// a reload of the bare address is the whole way in again
history.scrollRestoration = 'manual';
$('[data-welcome]').addEventListener('click', () => { history.replaceState(null, '', location.pathname); location.reload(); });
let openHero = () => {}, openCompass = () => {};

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
const slides = () => $$('#hero > section, #compass-hero, main > section').filter(s => s.offsetHeight);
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
buildWake($('#wake .col'));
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
let screens, brought = false;
openHero = once(() => { openBar(); screens = firstScreens($('#hero'), brought); return screens.open; });
openCompass = once(() => { openBar(); return compassMap($('#compass-hero'), '#compass-look'); });
if (document.documentElement.dataset.side === 'compass') openCompass();
// every open sees the way in (Skip is there); a link to one screen goes straight to it
if (location.hash.length > 1) { document.documentElement.classList.remove('intro-boot'); openHero(); }
else intro(() => { brought = true; openHero(); return screens.picture; }).then(() => { if (brought) screens.settle(); else openHero(); });
