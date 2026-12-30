// #/quotes: cards of quotes you write up (user's design, 2026-12-27). Click a card to write in it; who said it goes on
// the line underneath. A card left empty goes away. Data: quotes-model.js.
import { h, icon, toast, markdown } from './ui.js';
import { play, arrive } from './sound.js';
import { screenHead, build, away } from './game.js';
import { mountWriter } from './writer.js';
import * as drive from './drive.js';
import { keep, sent, recover } from './unsent.js';
import { watching } from './live.js';
import * as auth from './auth.js';
import { QUOTES_FILE, normalizeQuotes, isEmpty } from './quotes-model.js';

export async function renderQuotes(root) {
  arrive();
  const file = (await drive.listFiles()).find(f => f.name === QUOTES_FILE);
  let id = file?.id || null;
  let raw = id ? await drive.readFile(id) : null, seenHash = file?.md5Checksum || '';
  const got = id ? await recover(drive, id, file, raw).catch(() => ({ json: raw })) : { json: raw };
  const data = normalizeQuotes(got.json);
  if (got.copied) toast(`Your quotes changed somewhere else. Your unsaved version is kept as “${got.copied}”.`);

  // ---------- saving: the file is made with the first quote, and writes go out one at a time ----------
  let timer = null, dirty = false, chain = Promise.resolve();
  function flush() {
    clearTimeout(timer);
    if (!dirty) return chain;
    dirty = false;
    return (chain = chain.then(async () => {
      const out = { quotes: data.quotes.filter(q => !isEmpty(q)) };
      if (id) keep(id, out, seenHash);
      try {
        if (id) { seenHash = (await drive.writeFile(id, out))?.md5Checksum || ''; sent(id, out, seenHash); }
        else id = (await drive.createFile(QUOTES_FILE, out)).id;
      } catch (e) { dirty = true; if (!(e instanceof auth.AuthError)) toast(`Couldn’t save your quotes: ${e.message}`); }
    }));
  }
  const save = () => { dirty = true; clearTimeout(timer); timer = setTimeout(flush, 700); };
  addEventListener('pagehide', flush);
  if (got.mine) { save(); toast('Your unsaved changes are back.'); }

  const back = h('button.qu-back', { type: 'button', 'aria-label': 'Back to Home', title: 'Back to Home', html: icon('chevron-left', 16), on: { click: () => { location.hash = '#/'; } } });
  const addBtn = h('button.qu-add', { type: 'button', on: { click: () => add() } }, h('span', { html: icon('plus', 14) }), 'New quote');
  const grid = h('div.qu-grid');
  const empty = h('p.qu-empty', 'No quotes yet. Write down one you want to keep.');
  const count = h('span.qu-count');
  const head = screenHead('Quotes', count);
  head.firstChild.replaceWith(back); // the end block is the way back
  head.append(addBtn);
  root.append(h('div.screen.tk-page.qu-page', head, h('div.qu-body', empty, grid)));
  document.title = 'Quotes — Benchroom';

  const paintCount = () => {
    const n = data.quotes.filter(q => !isEmpty(q)).length;
    count.textContent = n ? `${n} ${n === 1 ? 'quote' : 'quotes'}` : '';
    empty.hidden = data.quotes.length > 0;
  };

  // ---------- the cards ----------
  let open = null; // the one card being written in: { q, card, writer }
  function card(q) {
    const el = h('article.qu-card', { 'data-id': q.id });
    rest(q, el);
    return el;
  }
  /** A card at rest: the words, who said them, and its bin. */
  function rest(q, el) {
    el.classList.remove('on');
    const words = h('div.qu-words', { role: 'button', tabindex: '0', 'aria-label': 'Edit this quote', html: markdown(q.text) });
    words.addEventListener('click', e => { if (!e.target.closest('a')) edit(q, el); });
    words.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); edit(q, el); } });
    el.replaceChildren(words,
      h('div.qu-foot', h('span.qu-by', q.by ? `— ${q.by}` : ''),
        h('button.qu-bin', { type: 'button', title: 'Delete', 'aria-label': 'Delete this quote', html: icon('trash', 14), on: { click: () => remove(q, el) } })));
  }

  async function edit(q, el) {
    if (open?.q === q) return;
    close();
    const mine = open = { q, card: el, writer: null };
    const box = h('div.qu-write');
    const by = h('input.qu-who', { value: q.by, placeholder: 'Who said it', 'aria-label': 'Who said it', autocomplete: 'off', maxlength: 120 });
    by.addEventListener('input', () => { q.by = by.value; save(); });
    by.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); close(); } });
    el.classList.add('on');
    el.replaceChildren(box, h('div.qu-foot', by, h('button.qu-done', { type: 'button', on: { click: () => close() } }, 'Done')));
    const writer = await mountWriter(box, { value: q.text, placeholder: 'Write the quote', toolbar: false, onChange: md => { q.text = md; paintCount(); save(); } });
    if (open !== mine) return writer.destroy(); // closed before it was ready
    mine.writer = writer;
    writer.focus();
  }

  /** Put the card being written in back to rest; an empty one goes. */
  function close() {
    if (!open) return;
    const { q, card: el, writer } = open;
    open = null;
    if (writer) { q.text = writer.value.trim(); writer.destroy(); }
    if (isEmpty(q)) { data.quotes = data.quotes.filter(x => x !== q); el.remove(); } else rest(q, el);
    save(); paintCount();
  }

  function add() {
    close();
    const q = { id: crypto.randomUUID(), text: '', by: '', at: new Date().toISOString() };
    data.quotes.unshift(q);
    const el = card(q);
    grid.prepend(el);
    paintCount(); arrive();
    build([el]);
    edit(q, el);
  }

  async function remove(q, el) {
    const at = data.quotes.indexOf(q);
    if (at < 0) return;
    data.quotes.splice(at, 1);
    play('delete');
    await away([['shrink', el]]);
    el.remove(); save(); paintCount();
    toast('Quote deleted', { label: 'Undo', run: () => {
      data.quotes.splice(at, 0, q);
      const back_ = card(q);
      grid.insertBefore(back_, grid.children[at] || null);
      build([back_]); save(); paintCount();
    } }, null);
  }

  // a press anywhere else finishes the card; Esc does too, unless the writing box's own menu took it
  const onDown = e => { if (open && !open.card.contains(e.target) && !e.target.closest('.bn-root, .mantine-Popover-dropdown, .dlg-scrim, .cpick')) close(); };
  const onKey = e => { if (e.key === 'Escape' && open && !e.defaultPrevented) close(); };
  addEventListener('pointerdown', onDown, true);
  addEventListener('keydown', onKey);

  grid.append(...data.quotes.map(card));
  paintCount();
  build([...head.children, ...grid.children, empty]);

  const cleanup = () => {
    close(); flush();
    removeEventListener('pointerdown', onDown, true); removeEventListener('keydown', onKey); removeEventListener('pagehide', flush);
  };
  cleanup.onPoll = watching(f => f.name === QUOTES_FILE, async ([theirs]) => {
    if (open || dirty) return false;
    await chain;
    id = theirs?.id || null;
    seenHash = theirs?.md5Checksum || '';
    data.quotes = normalizeQuotes(id ? await drive.readFile(id) : null).quotes;
    if (open || dirty) return false;
    grid.replaceChildren(...data.quotes.map(card)); paintCount();
  });
  return cleanup;
}
