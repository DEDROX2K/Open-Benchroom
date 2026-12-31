// Folders on Home (user, 2026-12-28): pixel folders above the files. A folder is a small ".folder" file on Drive that
// carries its name, colour and icon; a file is in it when its appProperties say so, so nothing is ever copied or moved.
import { h, icon, menu, toast } from './ui.js';
import { confirmDialog } from './dialog.js';
import { play } from './sound.js';
import { carry } from './carry.js';
import { leftEmpty } from './rows.js';
import { still } from './game.js';
import { cleanTitle } from './files.js';
import { folderSvg, fileSvg, appIconPath, frames, FOLDER_COLOURS } from './folder-art.js';
import * as drive from './drive.js';
import { current as spaceNow, spaceOf, spaces } from './spaces.js';
import * as auth from './auth.js';

export const isFolder = f => /\.folder$/.test(f?.name || '');
const nameOf = f => f.name.replace(/\.folder$/, '');
const colourOf = f => f.appProperties?.colour || 'yellow';
const colourHex = f => (FOLDER_COLOURS[colourOf(f)] || FOLDER_COLOURS.yellow).y;
const SEEN = 'benchroom.folder'; // the folder you were in, for when you come back from a file
const oops = (what, e) => { if (!(e instanceof auth.AuthError)) toast(`Couldn’t ${what}: ${e.message}`); };
let pack = null; // the whole icon pack, fetched the first time it is needed
const loadPack = async () => (pack ||= (await import('./icons-all.js')).ALL_ICONS);
const iconPath = f => { const n = f.appProperties?.icon; return n ? pack?.[n] || appIconPath(n) : null; };

/** While Home has a folder open: files a new file in it, with its animation. Null otherwise. */
export let takeIn = null;

/** files(): every file listed. changed(): something moved, draw the lists again. rows(): the file rows drawn now. */
export function createFolders({ files, changed, forget, rows }) {
  const el = h('div.home-folders', { hidden: true });
  let inside = sessionStorage.getItem(SEEN) || '', draft = null, gone = false, picker = null;
  const born = new Set(); // folders that are to build themselves when drawn
  const all = () => (files() || []).filter(f => isFolder(f) && spaceOf(f, files()) === spaceOf({ appProperties: { space: spaceNow() } }, files())).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const current = () => all().find(f => f.id === inside) || null;
  const membersOf = id => (files() || []).filter(f => !isFolder(f) && f.appProperties?.folder === id);

  // Going in or out (user, 2026-12-28): the folder opens and slides to stand over its files. Nothing else moves
  // sideways: what was there folds up quickly, and what comes is revealed from the top down.
  const STEP = { duration: 240, easing: 'steps(3, end)' }, QUICK = { duration: 160, easing: 'steps(2, end)' };
  const SHUT = 'translateY(-12px) scaleY(0)';
  const fold = node => { node.style.transformOrigin = 'top'; return node.animate([{ transform: 'none' }, { transform: SHUT }], { ...QUICK, fill: 'forwards' }); };
  const reveal = (node, i) => { node.style.transformOrigin = 'top'; node.animate([{ transform: SHUT }, { transform: 'none' }], { ...QUICK, delay: Math.min(i, 9) * 40, fill: 'backwards' }); };
  const tiles = () => [...el.querySelectorAll('.home-folder[data-id], .hf-back')];
  const keyOf = node => node.dataset.id || 'back';
  const after = ms => new Promise(done => setTimeout(done, ms));
  let moving = false;
  async function enter(id) {
    if (moving || id === inside) return;
    moving = true;
    const from = inside, node = id && el.querySelector(`[data-id="${id}"]`);
    play(id ? 'refresh' : 'expand'); closePicker(); // opening a folder rustles
    if (node?.draw) await frames(node.querySelector('.hf-art'), [1, 2, 3].map(open => node.draw({ open })), 40);
    const was = new Map(tiles().map(t => [keyOf(t), t.getBoundingClientRect()]));
    const flip = id || from; // the folder that travels between its place and the head of the list
    if (!still()) {
      const back = el.querySelector('.hf-back'); if (back && !id) back.style.visibility = 'hidden';
      rows().forEach(fold);
      tiles().filter(t => keyOf(t) !== flip).forEach(fold);
      await after(QUICK.duration); // by the clock: a window nobody is looking at may never say an animation is over
    }
    if (gone) return;
    inside = id; sessionStorage.setItem(SEEN, id);
    changed();
    if (!still()) {
      const start = was.get(flip);
      for (const t of tiles()) {
        const to = t.getBoundingClientRect();
        if (keyOf(t) !== flip || !start) { reveal(t, 0); continue; }
        // going out is going in played backwards: the folder keeps the head's layout while it narrows back to its place,
        // or its picture would jump to the middle of a wide box first (user, 2026-12-29)
        if (!id) t.classList.add('hf-here', 'hf-going');
        const slide = t.animate([{ transform: `translate(${start.left - to.left}px, ${start.top - to.top}px)`, width: `${start.width}px`, flex: '0 0 auto' }, { transform: 'none', width: `${to.width}px`, flex: '0 0 auto' }], { ...STEP, fill: id ? 'none' : 'forwards' });
        if (id) continue;
        // the head's layout is let go only when the slide is over: a slow phone starts it late, and going by the clock
        // cut it off halfway, back to the old look (user, 2026-12-30). The clock is only for a window nobody is looking at
        const settle = () => { t.classList.remove('hf-here', 'hf-going'); slide.cancel(); };
        slide.onfinish = settle;
        setTimeout(() => { if (slide.playState !== 'finished') settle(); }, 2000);
      }
      rows().forEach((r, i) => reveal(r, i + 1));
    }
    const left = from && !id && el.querySelector(`[data-id="${from}"]`);
    if (left?.draw) { left.busy = true; frames(left.querySelector('.hf-art'), [3, 2, 1, 0].map(open => left.draw({ open })), 80).then(() => { left.busy = false; }); }
    moving = false;
  }

  /* ---------- one folder ---------- */
  function tile(f) {
    const count = membersOf(f.id).length, on = f.id === inside;
    const art = h('span.hf-art');
    const draw = (o = {}) => folderSvg({ colour: colourOf(f), icon: iconPath(f), count, open: on ? 3 : 0, ...o });
    art.innerHTML = draw();
    const open = h('button.hf-open', { type: 'button', 'aria-label': `${nameOf(f)}, ${count} ${count === 1 ? 'file' : 'files'}`, on: { click: () => enter(on ? '' : f.id) } },
      art, h('span.hf-name', nameOf(f)), h('span.hf-count', on ? `${count} ${count === 1 ? 'file' : 'files'}` : String(count)));
    const more = h('button.hf-more', { type: 'button', title: 'Rename, icon, delete', 'aria-label': `Options for ${nameOf(f)}`, 'aria-haspopup': 'menu', html: icon('more', 14) });
    more.addEventListener('click', () => menu(more, [
      { label: 'Rename', icon: 'edit', run: () => rename(f, el.querySelector(`[data-id="${f.id}"]`)) },
      { label: 'Icon and colour', icon: 'palette', run: () => pick(f) },
      { label: 'Delete folder', icon: 'trash', run: () => remove(f) },
    ]));
    const node = h('div.home-folder' + (on ? '.on.hf-here' : ''), { 'data-id': f.id, 'data-drop': f.id, style: `--hf:${colourHex(f)}` }, open, more);
    node.draw = draw;
    node.addEventListener('pointerenter', () => { if (!on && !node.busy) frames(art, [1, 2, 3].map(open => draw({ open })), 80); });
    node.addEventListener('pointerleave', () => { if (!on && !node.busy) frames(art, [2, 1, 0].map(open => draw({ open }))); });
    if (born.delete(f.id)) {
      node.busy = true;
      frames(art, [.2, .4, .6, .8, 1].map(build => draw({ build, open: 0 })).concat(draw({ open: 2 }), draw({ open: 1 }), draw()), 40).then(() => { node.busy = false; });
    }
    return node;
  }
  /** The file flies from where it was to the mouth of the folder, then slides in as its front paper. */
  async function swallow(id, from, kind, n = membersOf(id).length) {
    const node = el.querySelector(`[data-id="${id}"]`);
    if (!node?.draw) return;
    const art = node.querySelector('.hf-art'), d = node.draw;
    const count = Math.min(3, Math.max(0, n - 1)), now = Math.min(3, n); // as it was before this one, and with it
    node.scrollIntoView({ block: 'nearest' });
    node.busy = true;
    art.innerHTML = d({ count, open: 3 });
    play('swipe'); // paper sliding in; the drop below is it landing
    if (from && !still()) {
      const to = art.getBoundingClientRect(), sheet = h('div.hf-flying', { 'aria-hidden': 'true', html: fileSvg({ kind, cell: 2 }) });
      sheet.style.left = `${from.x - 20}px`; sheet.style.top = `${from.y - 25}px`;
      document.body.append(sheet);
      const dx = to.left + to.width / 2 - from.x, dy = to.top - from.y;
      sheet.animate([{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(.7)` }], { duration: 240, easing: 'steps(4, end)', fill: 'forwards' });
      await new Promise(done => setTimeout(done, 240));
      sheet.remove();
    }
    play('drop');
    // the folder you are in stays open: it dips with the paper and opens again; any other shuts over it
    const rest = id === inside ? [d({ count: now, open: 2 }), d({ count: now, open: 3 })] : [d({ count: now, open: 0 })];
    await frames(art, [...[8, 6, 4, 2].map(drop => d({ count: now, open: 3, drop })), d({ count: now, open: 3 }), d({ count: now, open: 2 }), d({ count: now, open: 1, squash: 1 }), ...rest], 40);
    const words = node.querySelector('.hf-count');
    if (words) words.textContent = id === inside ? `${n} ${n === 1 ? 'file' : 'files'}` : String(n);
    node.busy = false;
  }

  /** A file being made while a folder is open: it flies in and drops in while it is written. Resolves to the file. */
  async function take(kind, made, from) {
    const id = inside, anim = swallow(id, from || { x: innerWidth / 2, y: 40 }, kind, membersOf(id).length + 1);
    try {
      const [f] = await Promise.all([made.then(async f => { await drive.setProps(f.id, { folder: id }); return f; }), anim]);
      await after(still() ? 0 : 240); // a moment to see it there before it opens
      return f;
    } catch (e) { paint(); throw e; }
  }

  function paint() {
    if (inside && !current() && files()) { inside = ''; sessionStorage.removeItem(SEEN); }
    const here = current();
    const list = here ? [here] : all();
    el.hidden = !list.length && !draft;
    const back = here ? h('button.hf-back', { type: 'button', 'data-drop': '', on: { click: () => enter('') } }, h('span.hf-back-ic', { html: icon('back', 14) }), h('span.hf-back-words', 'All files')) : null;
    el.replaceChildren(...[back, ...list.map(tile), here ? null : draft].filter(Boolean));
    // icons outside the app's own set need the pack
    if (!pack && list.some(f => f.appProperties?.icon && !appIconPath(f.appProperties.icon))) loadPack().then(() => { if (!gone) paint(); });
  }

  /* ---------- making, naming, deleting ---------- */
  function nameBox(value, label, done) {
    const input = h('input.hf-input', { value, placeholder: 'Name it', 'aria-label': label, maxlength: 60, spellcheck: false });
    let over = false;
    const end = keep => { if (over) return; over = true; done(keep ? input.value.trim() : ''); };
    input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); end(true); } else if (e.key === 'Escape') end(false); });
    input.addEventListener('blur', () => { if (input.value.trim()) end(true); });
    return { input, end };
  }
  /** A new folder builds itself, waiting for its name. Left without one, it comes apart again. */
  function create() {
    if (draft) return draft.querySelector('input')?.focus();
    if (inside) { inside = ''; sessionStorage.removeItem(SEEN); changed(); }
    const art = h('span.hf-art');
    const box = nameBox('', 'Folder name', async name => {
      const node = draft;
      if (!name) {
        play('delete');
        await frames(art, [1, 2, 3, 4].map(fall => folderSvg({ fall })).concat(''), 80);
        if (draft === node) { draft = null; paint(); }
        return;
      }
      try {
        const made = await drive.createFile(`${cleanTitle(name)}.folder`, {});
        files()?.push({ ...made, appProperties: made.appProperties || {} });
        draft = null; play('success'); changed();
      } catch (e) { oops('make the folder', e); draft = null; paint(); }
    });
    draft = h('div.home-folder.is-new', h('div.hf-open', art, box.input));
    leftEmpty(draft, () => !box.input.value.trim(), () => box.end(false));
    play('add'); paint();
    frames(art, [.2, .4, .6, .8, 1].map(build => folderSvg({ build })).concat(folderSvg({ open: 2 }), folderSvg({ open: 1 }), folderSvg()), 80);
    box.input.focus();
  }
  function rename(f, node) {
    if (!node) return;
    const label = node.querySelector('.hf-name'), old = nameOf(f);
    const box = nameBox(old, 'Folder name', async name => {
      if (!name || name === old) return paint();
      try { const res = await drive.renameFile(f.id, `${cleanTitle(name)}.folder`); f.name = res.name; } catch (e) { oops('rename it', e); }
      changed();
    });
    box.input.addEventListener('blur', () => box.end(true));
    const holder = h('div.hf-open', node.querySelector('.hf-art'), box.input);
    label.closest('.hf-open').replaceWith(holder);
    box.input.focus(); box.input.select();
  }
  async function remove(f) {
    const n = membersOf(f.id).length;
    if (!(await confirmDialog({ title: `Delete the folder “${nameOf(f)}”?`, message: n ? `${n} ${n === 1 ? 'file stays' : 'files stay'}, back in All files.` : 'It is empty.', confirm: 'Delete', danger: true }))) return;
    const node = el.querySelector(`[data-id="${f.id}"]`);
    try {
      for (const m of membersOf(f.id)) { await drive.setProps(m.id, { folder: null }); delete m.appProperties.folder; }
      await drive.deleteFile(f.id);
      play('delete');
      if (node?.draw) await frames(node.querySelector('.hf-art'), [1, 2, 3, 4].map(fall => node.draw({ fall, open: 0 })).concat(''), 80);
      forget(f.id);
      if (inside === f.id) { inside = ''; sessionStorage.removeItem(SEEN); }
      changed();
    } catch (e) { oops('delete the folder', e); changed(); }
  }

  /* ---------- colour and icon ---------- */
  function closePicker() {
    if (!picker) return;
    picker.cleanup(); picker.remove(); picker = null;
  }
  async function pick(f) {
    closePicker();
    const icons = await loadPack();
    if (gone) return;
    const set = async props => {
      Object.assign(f.appProperties ||= {}, props);
      for (const [k, v] of Object.entries(props)) if (v == null) delete f.appProperties[k];
      play('select'); paint(); mark();
      try { await drive.setProps(f.id, props); } catch (e) { oops('save that', e); }
    };
    const colours = Object.entries(FOLDER_COLOURS).map(([name, c]) => h('button.hf-dot', { type: 'button', 'data-colour': name, title: name, 'aria-label': `${name} folder`, style: `background:${c.y}`, on: { click: () => set({ colour: name }) } }));
    const grid = h('div.hf-icons');
    const find = h('input.hf-find', { placeholder: `Search ${Object.keys(icons).length} icons`, 'aria-label': 'Search icons', autocomplete: 'off', spellcheck: false });
    const FIRST = ['star', 'home', 'journal', 'calendar', 'flag', 'lock', 'bell', 'check', 'clock', 'image', 'video', 'audio', 'compass', 'quote', 'cost', 'tag', 'link', 'user', 'pin', 'eye', 'chat', 'sparkles', 'think', 'canvas', 'list', 'file', 'search', 'grid'];
    const cell = (name, d) => h('button.hf-icon', { type: 'button', 'data-icon': name || '', title: name ? name.replace(/-/g, ' ') : 'No icon', 'aria-label': name || 'No icon', html: `<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">${d ? `<path d="${d}"/>` : ''}</svg>`, on: { click: () => set({ icon: name || null }) } });
    const fill = () => {
      const q = find.value.trim().toLowerCase().replace(/\s+/g, '-');
      const names = q ? Object.keys(icons).filter(n => n.includes(q)).slice(0, 84) : FIRST.filter(n => appIconPath(n));
      grid.replaceChildren(cell('', ''), ...names.map(n => cell(n, q ? icons[n] : appIconPath(n))));
      mark();
    };
    function mark() {
      colours.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.colour === colourOf(f))));
      grid.querySelectorAll('.hf-icon').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.icon === (f.appProperties?.icon || ''))));
    }
    find.addEventListener('input', fill);
    find.addEventListener('keydown', e => e.stopPropagation());
    picker = h('div.hf-picker', { role: 'dialog', 'aria-label': 'Folder icon and colour' }, h('div.hf-dots', colours), find, grid);
    const outside = e => { if (!picker.contains(e.target)) closePicker(); };
    const esc = e => { if (e.key === 'Escape') { e.stopPropagation(); closePicker(); } };
    addEventListener('pointerdown', outside, true); addEventListener('keydown', esc, true);
    picker.cleanup = () => { removeEventListener('pointerdown', outside, true); removeEventListener('keydown', esc, true); };
    fill();
    document.body.append(picker);
    const at = (el.querySelector(`[data-id="${f.id}"]`) || el).getBoundingClientRect(), r = picker.getBoundingClientRect();
    picker.style.left = `${Math.max(8, Math.min(at.left, innerWidth - r.width - 8))}px`;
    picker.style.top = `${Math.max(8, Math.min(at.bottom + 4, innerHeight - r.height - 8))}px`;
  }

  /* ---------- putting files in and taking them out ---------- */
  const middle = r => ({ x: r.left + Math.min(r.width, 120) / 2, y: r.top + r.height / 2 });
  async function move(f, id, from = null) {
    if ((f.appProperties?.folder || '') === id) return;
    const old = f.appProperties?.folder || '';
    f.appProperties = { ...(f.appProperties || {}) };
    if (id) f.appProperties.folder = id; else delete f.appProperties.folder;
    from ||= (() => { const row = rows().find(r => r.dataset.id === f.id); return row && middle(row.getBoundingClientRect()); })();
    changed();
    if (id) swallow(id, from, drive.kindOf(f.name)); else play('drop');
    try { await drive.setProps(f.id, { folder: id || null }); }
    catch (e) { if (old) f.appProperties.folder = old; else delete f.appProperties.folder; changed(); oops('move it', e); }
  }
  /** To another workspace: it leaves its folder behind, which belongs to the one it was in. */
  async function send(f, id) {
    const old = { ...f.appProperties };
    f.appProperties = { ...old }; delete f.appProperties.folder;
    if (id) f.appProperties.space = id; else delete f.appProperties.space;
    play('swipe'); changed();
    try { await drive.setProps(f.id, { folder: null, space: id || null }); }
    catch (e) { f.appProperties = old; changed(); oops('move it', e); }
  }
  /** Without dragging (a phone, the keyboard): a menu of where it can go. */
  function moveMenu(anchor, f) {
    const at = f.appProperties?.folder || '';
    const to = all().filter(x => x.id !== at).map(x => ({ label: nameOf(x), icon: 'folder', run: () => move(f, x.id) }));
    if (at) to.unshift({ label: 'Out of the folder', icon: 'back', run: () => move(f, '') });
    const here = spaceOf(f, files() || []);
    const away = spaces(files() || []).filter(s => s.id !== here).map(s => ({ label: s.name, icon: 'grid', run: () => send(f, s.id) }));
    if (!to.length && !away.length) return create();
    if (!to.length) to.push({ label: 'New folder', icon: 'folder-open', run: create });
    menu(anchor, [{ head: 'Move to' }, ...to, ...(away.length ? [{ head: 'Another workspace' }, ...away] : [])]);
  }
  /** A file's row is lifted and carried to a folder. */
  function grab(e, f, row) {
    if (e.button !== 0 || e.pointerType === 'touch' || e.target.closest('.home-act, input')) return;
    const x0 = e.clientX, y0 = e.clientY, id = e.pointerId;
    let held = null, over = null;
    // inside a folder, the way out says so while a file is in the hand
    const waiting = on => {
      const back = el.querySelector('.hf-back'); if (!back) return;
      back.classList.toggle('march', on);
      back.querySelector('.hf-back-ic').classList.toggle('march-beckon', on);
      back.querySelector('.hf-back-words').textContent = on ? 'Drop here to take it out' : 'All files';
    };
    const target = (x, y) => [...el.querySelectorAll('[data-drop]')].find(t => { const r = t.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }) || null;
    const hover = t => {
      if (t === over) return;
      if (over?.draw) frames(over.querySelector('.hf-art'), [over.draw({ open: 1 }), over.draw()], 40);
      over?.classList.remove('over'); over = t; over?.classList.add('over');
      if (over?.draw) { play('tick'); frames(over.querySelector('.hf-art'), [over.draw({ open: 2 }), over.draw({ open: 3 })], 40); }
    };
    // the list scrolls while the file is held near its top or bottom, so one far down still reaches the folders
    let scroller = row.parentElement, last = null, raf = 0;
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    const roll = () => {
      const page = !scroller, r = page ? { top: 0, bottom: innerHeight } : scroller.getBoundingClientRect(), edge = 96;
      const up = r.top + edge - last.clientY, down = last.clientY - (r.bottom - edge);
      const by = up > 0 ? -Math.ceil(Math.min(1, up / edge) * 20) : down > 0 ? Math.ceil(Math.min(1, down / edge) * 20) : 0;
      if (by) { (scroller || document.scrollingElement).scrollTop += by; hover(target(last.clientX, last.clientY)); }
      raf = requestAnimationFrame(roll);
    };
    const moved = ev => {
      if (ev.pointerId !== id) return;
      if (!held) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
        if (!el.querySelector('[data-drop]')) return;
        held = carry({ pieces: [[row]], x: x0, y: y0 }); row.classList.add('is-carried'); play('lift'); waiting(true);
        last = ev; raf = requestAnimationFrame(roll);
      }
      last = ev;
      held.move(ev.clientX, ev.clientY);
      hover(target(ev.clientX, ev.clientY));
    };
    const end = ev => {
      if (ev.pointerId !== id) return;
      removeEventListener('pointermove', moved); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      cancelAnimationFrame(raf);
      if (!held) return;
      waiting(false);
      const eat = c => { c.preventDefault(); c.stopPropagation(); };
      addEventListener('click', eat, true); setTimeout(() => removeEventListener('click', eat, true), 60);
      const to = ev.type === 'pointerup' && over ? over.dataset.drop : null;
      over?.classList.remove('over');
      const same = to === null || to === (f.appProperties?.folder || '');
      if (same) { const t = over; held.drop(0, 0).then(() => row.classList.remove('is-carried')); if (t?.draw) frames(t.querySelector('.hf-art'), [t.draw()]); }
      else { held.remove(); move(f, to, { x: ev.clientX, y: ev.clientY }); }
    };
    addEventListener('pointermove', moved); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }

  return {
    el, paint, take,
    /** Out of any folder at once, for when the workspace changes. */
    reset() { closePicker(); draft = null; inside = ''; sessionStorage.removeItem(SEEN); },
    // offered to the other ways of making a file (the command menu, the tab bar) while this Home is up
    open() { takeIn = () => (current() ? take : null); }, create, moveMenu, grab,
    get inside() { return current() ? inside : ''; },
    /** The colour of the folder you are in, or ''. */
    get colour() { return current() ? colourHex(current()) : ''; },
    leave: () => enter(''),
    built(id) { born.add(id); },
    destroy() { gone = true; takeIn = null; closePicker(); },
  };
}
