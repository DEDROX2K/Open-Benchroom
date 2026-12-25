// The sign-in page, played as a game (docs/GAME-FEEL.md). Shown instead of the app whenever there is no Google token.
// Everything is centred. The Google button is there from the start; above it, notes about the app that the person
// swipes through, each with its own little picture in squares.
import { h, icon } from './ui.js';
import * as auth from './auth.js';
import { game, late, show } from './game.js';
import { logoSvg } from './logo-anim.js';

const BG = '#EDEDEF';   // the logo's lines are the background, so the figures are cut out of it
const NOTES = [
  { head: 'Open Benchroom', text: 'A thinking bench that is yours. Open source, forever.', art: ['11011', '10101', '01010', '10101', '11011'] },
  { head: 'Write pages', text: 'Notes, plans and long thoughts, built block by block.', art: ['11110', '10011', '10101', '10001', '11111'] },
  { head: 'Run your tasks', text: 'Lists, dates and a calendar, so today is one look away.', art: ['00001', '00011', '10110', '11100', '01000'] },
  { head: 'Lay ideas on a board', text: 'Put thoughts side by side and draw the lines between them.', art: ['11000', '11000', '00100', '00011', '00011'] },
  { head: 'Ask your own AI', text: 'It runs on your computer. What you two say is never tracked.', art: ['11111', '10001', '11111', '00100', '01100'] },
  { head: 'Find your Compass', text: 'Write about your past, present and future, then check in each week.', art: ['00100', '01110', '11111', '01110', '00100'] },
  { head: 'Your files are yours', text: 'They stay in a hidden folder in your own Google Drive.', art: ['01110', '01010', '11111', '11011', '11111'] },
];

/** The page: logo, squares, a card of notes with its dots, the answers. `notes` is one or more { head, text, art }. */
function stage(root, notes) {
  const g = game();
  const logo = h('div.gm-logo', { 'aria-hidden': 'true', html: logoSvg({ height: 72, fill: '#fff', line: BG }) });
  const parts = [...logo.querySelectorAll('.lg > *')];
  parts.forEach(late);
  const squares = g.squares({ width: Math.min(560, innerWidth - 32) });
  // every note sits in the same place, so the card is as tall as the longest and nothing shifts when one changes
  const pages = notes.map(n => {
    const words = s => s.split(' ').map(w => late(h('span.gm-word', w)));
    const head = words(n.head), body = words(n.text);
    const spaced = list => list.flatMap(w => [w, ' ']);
    return { words: [...head, ...body], head: head.length, el: h('div.gm-slide', { 'aria-hidden': 'true' }, h('h1', spaced(head)), h('p', spaced(body))) };
  });
  const card = late(h('div.gm-card.gm-notes', { 'aria-live': 'polite' }, pages.map(p => p.el)));
  const dots = notes.map((n, i) => h('button.gm-dot', { type: 'button', 'aria-label': `Note ${i + 1}: ${n.head}`, on: { click: () => go(i) } }));
  const arrow = (name, label, step) => h('button.gm-arrow', { type: 'button', 'aria-label': label, html: icon(name, 16), on: { click: () => go(at + step) } });
  const nav = notes.length > 1 ? h('div.gm-nav', arrow('chevron-left', 'Previous note', -1), dots, arrow('chevron-right', 'Next note', 1)) : null;
  const choices = h('div.gm-choices');
  const note = h('div.gm-note', { role: 'status' });
  const el = h('main.gm-stage.gm-page', h('div.gm-bar', { 'aria-hidden': 'true' }),
    h('div.gm-center', logo, squares.el, card, nav, h('div.gm-answers', choices, note)));
  root.replaceChildren(el);

  let at = 0, run = 0;
  /** Words form: the heading one a frame, the rest two a frame. */
  async function form(page, mine) {
    for (let i = 0; g.alive() && mine === run && i < page.words.length;) {
      const n = i < page.head ? 1 : 2;
      page.words.slice(i, i + n).forEach(show);
      i += n;
      await g.beat();
    }
  }
  /** Show note `to` (it goes round): the old one leaves, the new one forms, the squares redraw. */
  async function go(to) {
    const next = (to + pages.length) % pages.length, back = to < at, old = pages[at];
    if (next === at && old.el.classList.contains('on')) return;
    const mine = ++run;
    at = next;
    dots.forEach((d, i) => d.classList.toggle('on', i === at));
    if (old !== pages[at] && old.el.classList.contains('on')) {
      old.el.classList.add(back ? 'gm-out-right' : 'gm-out-left');
      await g.beat(2);
      if (mine !== run || !g.alive()) return;
    }
    for (const p of pages) { p.el.classList.remove('on', 'gm-out-right', 'gm-out-left'); p.el.setAttribute('aria-hidden', 'true'); }
    const page = pages[at];
    page.words.forEach(late);
    page.el.classList.add('on');
    page.el.removeAttribute('aria-hidden');
    squares.pattern(notes[at].art);
    await form(page, mine);
  }

  // swipe (or drag, or the arrow keys) to turn the note
  let from = null;
  card.addEventListener('pointerdown', e => { from = { x: e.clientX, y: e.clientY }; card.setPointerCapture(e.pointerId); });
  card.addEventListener('pointerup', e => {
    if (!from) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    from = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(at + (dx < 0 ? 1 : -1));
  });
  card.addEventListener('pointercancel', () => { from = null; });
  const keys = e => { if (e.key === 'ArrowRight') go(at + 1); else if (e.key === 'ArrowLeft') go(at - 1); };
  if (notes.length > 1) { addEventListener('keydown', keys); g.onEnd(() => removeEventListener('keydown', keys)); }

  /** The table sets itself, one person at a time, then heads nod now and then. */
  async function arrive() {
    for (const p of parts) { if (!g.alive()) return; show(p); await g.beat(); }
    const heads = [...logo.querySelectorAll('.lg-h')];
    let up = null;
    g.every(510, () => { up?.classList.remove('gm-nod'); up = heads[Math.floor(Math.random() * heads.length)]; up.classList.add('gm-nod'); });
  }
  /** The line under the button. */
  async function remark(text) {
    if (!text) return note.replaceChildren();
    const words = g.say('p', text);
    note.replaceChildren(words);
    await words.enter();
  }
  function open() {
    arrive();
    show(card);
    go(0);
    g.showOff(el);
  }
  return { g, el, squares, choices, remark, open };
}

const googleButton = (g, onClick) => g.button('button.gm-google', null, 'Continue with Google', { on: { click: onClick } },
  { lead: h('img.gm-g', { src: 'google-g.svg', alt: '', width: 16, height: 16 }) });

/** The button is there at once, word and all: no waiting for the page to finish playing. */
function offer(s, button) {
  s.choices.append(button);
  button.enter();
  button.querySelectorAll('.gm-later').forEach(show);
  button.focus({ preventScroll: true });
}

export function renderLogin(root, { notice = '' } = {}) {
  const desktop = auth.isDesktop();
  const s = stage(root, NOTES), { g } = s;
  const said = notice || (auth.askingForDrive() ? auth.DRIVE_NOTICE : '');
  let abort = null;

  const google = googleButton(g, () => signIn());
  const cancel = g.button('button.gm-no', 'x', 'Cancel', { on: { click: () => abort?.abort() } });

  // The sign-in starts on the click itself (Google's popup needs that); the squares fill up while it is out.
  async function signIn() {
    google.disabled = true; s.remark('');
    try {
      let wait;
      if (desktop) {
        abort = new AbortController();
        wait = auth.signInViaBrowser({ signal: abort.signal });
        s.choices.append(cancel); cancel.enter();
        s.remark('Finish signing in in your browser, then come back here.');
      } else wait = auth.signIn();
      s.squares.fill();
      await wait;
      s.el.classList.add('gm-leaving'); await g.beat(3);
      location.reload();
    } catch (e) {
      s.squares.pattern();
      google.disabled = false; cancel.remove(); late(cancel);
      s.remark(e.code === 'popup_closed' || e.code === 'cancelled' || /cancel/i.test(e.message) ? '' : e.message);
    }
  }

  offer(s, google);
  s.remark(said || (desktop ? 'This opens your browser.' : ''));
  s.open();
}

// The page the desktop app opens in the user's browser: sign in with Google, pass the token to the app, done.
export function renderHandoff(root, nonce, { appName = 'Open Benchroom' } = {}) {
  const s = stage(root, [{ head: appName, text: 'This signs in the desktop app on this computer.', art: NOTES[0].art }]), { g } = s;
  const google = googleButton(g, async () => {
    google.disabled = true; s.remark('');
    try {
      const wait = auth.signIn();
      s.squares.fill();
      await wait;
      await auth.handOff(nonce);
      s.choices.classList.add('gm-shrink'); await g.beat(3); s.choices.replaceChildren();
      await s.remark(`You’re signed in. Go back to ${appName}; you can close this tab.`);
    } catch (e) {
      s.squares.pattern(); google.disabled = false;
      s.remark(/cancel/i.test(e.message) ? '' : e.message);
    }
  });
  offer(s, google);
  s.open();
}
