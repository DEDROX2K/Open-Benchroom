// The sign-in page, played as a game (docs/GAME-FEEL.md), in the user's design of 2026-12-25. Shown instead of the app
// whenever there is no Google token. A card of notes the person turns with the arrows, squares running off to the right
// (they redraw for each note, and fill again while Google is out), the body with its mark, and the
// Google button, there from the start.
import { h, icon } from './ui.js';
import * as auth from './auth.js';
import { game, late, show, still } from './game.js';
import { TARGET, ARROW } from './target.js';
import { BLEEPS } from './bleeps.js';
import { logoSvg } from './logo-anim.js';

const NOTES = [
  { head: 'Ask Your Own AI', text: 'It runs on your computer without internet - it is you and your subconscious. Bring it all out dear. This is the place to put down every bit of your fear and internal traits in an interactive palette.', art: ['00100', '01010', '10101', '01010', '00100'] },
  { head: 'Write Pages', text: 'Notes, plans and long thoughts, built block by block.', art: ['11110', '10011', '10101', '10001', '11111'] },
  { head: 'Run Your Tasks', text: 'Lists, dates and a calendar, so today is one look away.', art: ['00001', '00011', '10110', '11100', '01000'] },
  { head: 'Lay Ideas On A Board', text: 'Put thoughts side by side and draw the lines between them.', art: ['11000', '11000', '00100', '00011', '00011'] },
  { head: 'Find Your Blind Spot', text: 'Write about your past, present and future, then check in each week.', art: ['00100', '01110', '11111', '01110', '00100'] },
  { head: 'Your Files Are Yours', text: 'They stay in a hidden folder in your own Google Drive.', art: ['01110', '01010', '11111', '11011', '11111'] },
];
// The body lying on its side, head under the mark and the rest running off the edge (numbers from the design, 2000 wide).
const K = 0.385;
const BODY = `<svg viewBox="1420 75 580 280" aria-hidden="true"><image href="${new URL('./compass/body.png', import.meta.url).href}" width="704" height="1995" transform="translate(${1433 - 34 * K} ${215 + 351 * K}) rotate(-90) scale(${K})"/></svg>`;
// the star as the design draws it
const STAR = '<svg viewBox="0 0 52 48" aria-hidden="true"><path d="M27.4578 47.0003C26.9544 48.3332 25.0456 48.3332 24.5422 47.0003L20.4144 36.0718C20.1225 35.2989 19.265 34.8915 18.4715 35.1487L6.8162 38.9267C5.41655 39.3804 4.22155 37.8373 5.03112 36.6217L11.384 27.0824C11.8701 26.3525 11.6432 25.3695 10.8848 24.9199L0.756742 18.9158C-0.520898 18.1584 -0.093899 16.2313 1.38724 16.0702L13.439 14.7601C14.2962 14.6669 14.9132 13.9027 14.8145 13.0564L13.4915 1.71749C13.3254 0.293949 15.0479 -0.559785 16.104 0.422599L24.9333 8.63527C25.5325 9.19263 26.4675 9.19263 27.0667 8.63527L35.896 0.422603C36.9521 -0.559781 38.6746 0.293947 38.5085 1.71749L37.1855 13.0564C37.0868 13.9027 37.7038 14.6669 38.561 14.7601L50.6128 16.0702C52.0939 16.2313 52.5209 18.1584 51.2433 18.9158L41.1153 24.9199C40.3568 25.3695 40.1299 26.3525 40.616 27.0824L46.9689 36.6217C47.7785 37.8373 46.5834 39.3804 45.1838 38.9267L33.5285 35.1487C32.735 34.8915 31.8775 35.2989 31.5856 36.0718L27.4578 47.0003Z" fill="currentColor"/></svg>';
const MARK = TARGET.replace('</svg>', '<rect class="si-core" x="-11" y="-11" width="22" height="22" /></svg>');
// the green clover under the signed-in card
const BLOB = `<svg viewBox="0 0 64 64" aria-hidden="true" fill="currentColor"><circle cx="32" cy="32" r="25"/>${[[32, 13], [51, 32], [32, 51], [13, 32]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="13"/>`).join('')}</svg>`;

// the Benchroom head: from our pixel icons on a computer; on a phone the round-eyed one, larger (the user's picture)
const logo = height => h('span.si-logo', { 'aria-hidden': 'true', html: logoSvg({ height }) });

/** The page. `notes` is one or more { head, text, art }. */
function stage(root, notes) {
  const g = game();
  const phone = matchMedia('(max-width: 640px)').matches;
  const squares = g.squares(phone ? { width: (Math.ceil(innerWidth / 18) | 1) * 30 - 5 } : {});
  // every note sits in the same place, so nothing shifts when one changes
  const pages = notes.map(n => {
    const words = t => t.split(' ').map(w => late(h('span.gm-word', w)));
    const head = words(n.head), body = words(n.text);
    const spaced = list => list.flatMap(w => [w, ' ']);
    return { head, body, title: h('div.gm-slide', { 'aria-hidden': 'true' }, h('h1', spaced(head))), el: h('div.gm-slide', { 'aria-hidden': 'true' }, h('p', spaced(body))) };
  });
  const title = late(h('div.si-title', pages.map(p => p.title)));
  const card = late(h('div.si-card', { 'aria-live': 'polite' }, pages.map(p => p.el)));
  const arrow = (cls, label, step) => h(`button.${cls}`, { type: 'button', 'aria-label': label, html: ARROW, on: { click: () => go(at + step) } });
  const nav = notes.length > 1 ? late(h('div.si-arrows', arrow('si-prev', 'Previous note', -1), arrow('si-next', 'Next note', 1))) : null;
  const sliver = late(h('i.si-sliver', { 'aria-hidden': 'true' }));
  const choices = h('div.gm-choices');
  const note = h('div.gm-note', { role: 'status' });
  const tag = late(h('div.si-tag', logo(34), 'Benchroom'));
  const art = late(h('div.si-art', { html: BODY }));
  const mark = late(h('div.tc-target.si-target'));
  const el = h('main.gm-stage.gm-page', h('div.gm-bar', { 'aria-hidden': 'true' }), tag, art, mark,
    h('div.si-main', h('div.si-head', title, nav), h('div.si-strip', sliver, card, squares.el), h('div.gm-answers', choices, note)));
  root.replaceChildren(el);

  /** The squares take the note's little picture, over and over, a few columns a frame. */
  let painting = 0;
  async function paint(art, animate = true) {
    const mine = ++painting, columns = [...squares.el.children];
    const seen = Math.min(columns.length, Math.ceil((squares.el.clientWidth || innerWidth) / 28) + 1), jump = Math.ceil(seen / 6);
    for (let x = 0; x < columns.length; x += x < seen ? jump : columns.length) {
      if (mine !== painting || !g.alive()) return;
      columns.slice(x, x < seen ? x + jump : undefined).forEach((col, i) => [...col.children].forEach((c, y) => c.classList.toggle('w', art[y]?.[(x + i) % 5] === '1')));
      if (animate && x < seen) await g.beat();
    }
  }

  let at = 0, run = 0;
  /** Words form: the heading one a frame, the rest three a frame. */
  async function form(page, mine) {
    for (const [list, n] of [[page.head, 1], [page.body, 3]]) {
      for (let i = 0; g.alive() && mine === run && i < list.length; i += n) { list.slice(i, i + n).forEach(show); await g.beat(); }
    }
  }
  /** Show note `to` (it goes round): the old one leaves, the new one forms, the squares redraw. */
  async function go(to) {
    const next = (to + pages.length) % pages.length, back = to < at, old = pages[at];
    if (next === at && old.el.classList.contains('on')) return;
    const mine = ++run;
    at = next;
    if (old !== pages[at] && old.el.classList.contains('on')) {
      for (const e of [old.el, old.title]) e.classList.add(back ? 'gm-out-right' : 'gm-out-left');
      await g.beat(2);
      if (mine !== run || !g.alive()) return;
    }
    for (const p of pages) for (const e of [p.el, p.title]) { e.classList.remove('on', 'gm-out-right', 'gm-out-left'); e.setAttribute('aria-hidden', 'true'); }
    const page = pages[at];
    [...page.head, ...page.body].forEach(late);
    for (const e of [page.el, page.title]) { e.classList.add('on'); e.removeAttribute('aria-hidden'); }
    paint(notes[at].art);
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

  /** The line under the button. */
  async function remark(text) {
    if (!text) return note.replaceChildren();
    const line = g.say('p', text);
    note.replaceChildren(line);
    await line.enter();
  }
  /** Surface, then words, then squares; the body and its wire come after. */
  async function open() {
    show(tag); await g.beat();
    show(sliver); show(title); show(card); await g.beat(2);
    if (nav) show(nav);
    go(0);
    paint(notes[0].art, false);
    squares.fill();
    g.showOff(el);
    await g.beat(3); if (!g.alive()) return;
    show(art); await g.beat(3); if (!g.alive()) return;
    show(mark); mark.innerHTML = MARK;
  }
  /** While Google is out: the squares empty and fill again, red. */
  function busy(on) {
    squares.el.classList.toggle('si-busy', on);
    squares.settle(); squares.fill();
  }

  /** Every other block of five columns sits a square lower; the blocks travel along, a column at a time. */
  function wave() {
    const columns = [...squares.el.children];
    let t = 0;
    const step = () => columns.forEach((c, x) => c.classList.toggle('low', Math.floor((x + t) / 5) % 2 === 1));
    step();
    if (!still()) g.every(320, () => { t++; step(); });
  }

  /** Signed in (the user's design, 2026-12-27): the same screen changes where it stands, nothing is wiped. The card
   * moves down and takes the news, red turns green, the button gives way to the clover, the squares start to roll. */
  async function done(appName) {
    ++run; // whatever was still forming stops
    const words = g.say('p', `You’re signed in. Go back to ${appName}; you can close this tab.`);
    // the old words and the button go first; the name at the top goes down to sit on the card
    for (const e of [pages[at].el.firstChild, choices, note, tag]) e.classList.add('gm-shrink');
    await g.beat(3); if (!g.alive()) return;
    squares.el.classList.remove('si-busy');
    el.classList.add('si-done');
    BLEEPS.signIn();
    tag.remove();
    pages[at].title.querySelector('h1').prepend(logo(20));
    card.setAttribute('role', 'status');
    card.replaceChildren(words);
    const blob = late(h('span.si-blob', { 'aria-hidden': 'true', html: BLOB }));
    choices.parentElement.replaceChildren(blob);
    wave();
    await g.beat(3); if (!g.alive()) return;
    if (still()) [...words.children].forEach(show); else await words.enter();
    if (g.alive()) show(blob);
  }
  return { g, el, busy, choices, remark, open, done };
}

const googleButton = (g, onClick) => g.button('button.gm-google', null, 'Continue With Google', { on: { click: onClick } },
  { lead: h('img.gm-g', { src: 'google-g.svg', alt: '', width: 16, height: 16 }) });

/** Which account the button will sign in to (the last one used here: Google tells a page nothing before that), and a way
 * to choose another. */
function account(s, pick) {
  const email = auth.rememberedEmail();
  const other = h('button.si-other', { type: 'button', on: { click: pick } }, 'Use another account');
  s.choices.after(h('div.si-who', h('span', email ? `Signs in as ${email}` : 'Google will ask which account.'), email ? other : null));
  return other;
}

/** The button is there at once, word and all: no waiting for the page to finish playing. */
function offer(s, button) {
  s.choices.append(button, h('span.si-star', { 'aria-hidden': 'true', html: STAR }));
  button.enter();
  button.querySelectorAll('.gm-later').forEach(show);
  button.classList.add('si-quiet'); // focused so Enter works; the ring waits for a key
  addEventListener('keydown', () => button.classList.remove('si-quiet'), { once: true });
  button.focus({ preventScroll: true });
}

export function renderLogin(root, { notice = '' } = {}) {
  const desktop = auth.isDesktop();
  const s = stage(root, NOTES), { g } = s;
  const back = new URLSearchParams(location.search).get('signin'); // how the site's sign-in ended, when it didn't
  const said = notice || (back === 'drive' || auth.askingForDrive() ? auth.DRIVE_NOTICE : back === 'failed' ? 'Sign-in didn’t finish. Try again.' : '');
  let abort = null;

  const google = googleButton(g, () => signIn());
  let other = null;
  const cancel = g.button('button.gm-no', 'x', 'Cancel', { on: { click: () => abort?.abort() } });

  // The sign-in starts on the click itself (Google's popup needs that); the squares fill up while it is out.
  async function signIn(pick = false) {
    google.disabled = true; if (other) other.disabled = true; s.remark('');
    try {
      let wait;
      if (desktop) {
        abort = new AbortController();
        wait = auth.signInViaBrowser({ signal: abort.signal });
        s.choices.append(cancel); cancel.enter();
        s.remark('Finish signing in in your browser, then come back here.');
      } else wait = auth.signIn({ pick });
      s.busy(true);
      await wait;
      s.el.classList.add('gm-leaving'); await g.beat(3);
      location.reload();
    } catch (e) {
      s.busy(false);
      google.disabled = false; if (other) other.disabled = false; cancel.remove(); late(cancel);
      s.remark(e.code === 'popup_closed' || e.code === 'cancelled' || /cancel/i.test(e.message) ? '' : e.message);
    }
  }

  offer(s, google);
  if (!desktop) other = account(s, () => signIn(true)); // the desktop app signs in through your browser, which says
  s.remark(said || (desktop ? 'This opens your browser.' : ''));
  s.open();
}

// The page the desktop app opens in the user's browser: sign in with Google, pass the token to the app, done.
export function renderHandoff(root, nonce, { appName = 'Benchroom' } = {}) {
  const s = stage(root, [{ head: appName, text: 'This signs in the desktop app on this computer.', art: NOTES[0].art }]), { g } = s;
  const google = googleButton(g, () => signIn());
  let other = null;
  async function signIn(pick = false) {
    google.disabled = true; if (other) other.disabled = true; s.remark('');
    try {
      const wait = auth.signIn({ pick, popup: true }); // the hand-off needs this page to stay
      s.busy(true);
      await wait;
      await auth.handOff(nonce);
      await s.done(appName);
    } catch (e) {
      s.busy(false); google.disabled = false;
      if (other) other.disabled = false;
      s.remark(/cancel/i.test(e.message) ? '' : e.message);
    }
  }
  offer(s, google);
  other = account(s, () => signIn(true));
  s.open();
}
