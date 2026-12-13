// Home: "What's on your mind?" (type a thought, pick the voices, Send makes a canvas) and your recent files.
// The same screen lists one kind of file at #/library/<kind> (canvases, workbenches or pages), without the composer.
// Click a name to open it; double-click to rename; pin and delete appear on hover. The sidebar (nav.js) shares the list (library.js).
import { h, icon, ago, menu, toast, ms } from './ui.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import * as library from './library.js';
import { KINDS, createNew, fileName, cleanTitle, scaffold } from './files.js';
import { library as voiceLibrary, activeVoices, setActive, addVoice, snapshot } from './voices.js';

export async function renderHome(root, host, { kind = null } = {}) {
  const screen = h('div.screen.home');
  const k0 = kind ? KINDS[kind] : null;
  const newBtn = kind ? h('button.btn.primary', { html: `${icon('plus', 16)}<span>New ${k0.label.toLowerCase()}</span>`, on: { click: () => create(kind) } }) : null;
  const head = h('header.main-head', h('span.main-title', kind ? k0.plural : 'Home'), h('span.grow'), newBtn);
  const body = h('div.main-body');
  const offs = [];

  // ----- New thought: type it, pick the voices, Send. This makes a canvas and asks every voice. -----
  let hero = null, input = null;
  if (!kind) {
    let active = activeVoices().map(v => v.id);
    const chips = h('div.vchips');
    input = h('textarea', { rows: 1, placeholder: 'What’s on your mind?', spellcheck: true, 'aria-label': 'What’s on your mind?' });
    const sendBtn = h('button.btn.primary', { disabled: true, on: { click: () => start() } }, 'Send');
    const ink = hex => { const n = parseInt(hex.slice(1), 16), l = ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000; return l > 150 ? '#111' : '#fff'; };
    const paintChips = () => {
      const lib = voiceLibrary();
      chips.replaceChildren(
        ...active.map(id => lib.find(v => v.id === id)).filter(Boolean).map(v => h('span.vchip', { style: { background: v.color, color: ink(v.color) }, title: v.prompt },
          h('span.vn', v.name),
          h('button.vx', { title: `Remove ${v.name}`, 'aria-label': `Remove ${v.name}`, html: icon('x', 12), on: { click: () => { active = active.filter(x => x !== v.id); setActive(active); paintChips(); input.focus(); } } }))),
        h('button.vadd', { title: 'Add a voice', 'aria-label': 'Add a voice', html: icon('plus', 14), on: { click: e => addMenu(e.currentTarget) } }));
    };
    const addMenu = anchor => {
      const rest = voiceLibrary().filter(v => !active.includes(v.id));
      menu(anchor, [{ head: 'Add a voice' },
        ...rest.map(v => ({ label: v.name, run: () => { active = [...active, v.id]; setActive(active); paintChips(); input.focus(); } })),
        rest.length ? '-' : null,
        { label: 'New voice…', icon: 'plus', run: newVoice }].filter(Boolean));
    };
    const newVoice = () => {
      const name = prompt('Name of the voice (e.g. Skeptic)')?.trim();
      if (!name) return;
      const instr = prompt(`How should ${name} answer? (its instructions)`)?.trim();
      if (!instr) return;
      const v = addVoice({ name, prompt: instr });
      active = [...active, v.id]; setActive(active); paintChips();
    };
    const size = () => { input.style.height = 'auto'; input.style.height = Math.min(240, Math.max(24, input.scrollHeight)) + 'px'; sendBtn.disabled = !input.value.trim(); };
    input.addEventListener('input', size);
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); start(); } });
    async function start() {
      const text = input.value.trim();
      if (!text || sendBtn.disabled) return;
      sendBtn.disabled = true;
      try {
        const title = cleanTitle(text.replace(/\s+/g, ' ').slice(0, 60));
        const doc = scaffold('canvas', title);
        doc.voices = activeVoices().map(snapshot);
        const t = doc.createdAt;
        doc.nodes.push({ id: `n_${crypto.randomUUID()}`, type: 'prompt', x: -230, y: -60, w: 460, h: 90, text, status: 'done', voice: null, lens: null, tags: [], color: null,
          pinned: false, starred: false, collapsed: false, frameId: null, history: [], createdAt: t, updatedAt: t,
          generation: { requestId: null, model: null, settings: {}, contextScope: { ancestors: true, linkedNodes: false, voices: [] }, contextPacketPath: null } });
        const f = await drive.createFile(fileName(title, 'canvas'), doc);
        library.add(f);
        sessionStorage.setItem('benchroom.autorun', f.id);
        open(f, 'canvas');
      } catch (e) { sendBtn.disabled = false; if (!(e instanceof auth.AuthError)) toast(`Couldn’t start: ${e.message}`); }
    }
    hero = h('section.hero', h('h1', 'What’s on your mind?'),
      h('div.hero-card', chips, input, h('div.hero-foot', h('span.hint', 'Enter to send, Shift+Enter for a new line'), h('span.grow'), sendBtn)));
    paintChips();
    hero.querySelector('.hero-card').addEventListener('pointerdown', e => { if (!e.target.closest('button')) setTimeout(() => input.focus(), 0); });
    const focus = () => { input.focus(); input.scrollIntoView({ block: 'nearest' }); };
    offs.push(host.on('home.focus', focus));
    if (sessionStorage.getItem('benchroom.focusHome')) { sessionStorage.removeItem('benchroom.focusHome'); setTimeout(focus, 0); }
    else setTimeout(focus, 60);
  }

  screen.append(h('main.main', head, h('div.main-scroll', hero, body)));
  root.append(screen);

  // ----- Files -----
  const listFor = () => (library.all() || []).filter(f => !kind || drive.kindOf(f.name) === kind).sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || ''));

  function paint() {
    const files = library.all();
    if (!files) return;
    const list = listFor();
    if (!list.length) {
      body.replaceChildren(h('div.files-note', kind ? h('p', `No ${k0.plural.toLowerCase()} yet.`) : h('p', 'Nothing here yet.'), h('p.faint', kind ? `Use New ${k0.label.toLowerCase()} to make one.` : 'Write a thought above to start your first canvas.')));
      return;
    }
    const shown = kind ? list : list.slice(0, 12);
    body.replaceChildren(h('section.section.files',
      h('h2', kind ? `${list.length} ${list.length === 1 ? k0.label.toLowerCase() : k0.plural.toLowerCase()}` : 'Recent'),
      h('div.table', shown.map(f => row(f))),
      !kind && list.length > shown.length ? h('div.table-more', `${list.length - shown.length} older files are in Canvases, Workbenches and Pages.`) : null));
  }

  function row(f) {
    const kind = drive.kindOf(f.name), k = KINDS[kind];
    const name = h('span.t', drive.titleOf(f.name));
    const pin = h(`button.row-btn${library.isPinned(f.id) ? '.on' : ''}`, { title: library.isPinned(f.id) ? 'Unpin' : 'Pin', 'aria-label': 'Pin', on: { click: e => { e.stopPropagation(); library.togglePin(f.id); } } }, ms('push_pin', 18));
    const del = h('button.row-btn.row-del', { title: 'Delete', 'aria-label': `Delete ${drive.titleOf(f.name)}`, html: icon('trash', 16), on: { click: e => { e.stopPropagation(); remove(f); } } });
    // A single click opens after a beat, so a double-click on the name can rename instead.
    let opening;
    const el = h('div.tr.file', { role: 'link', tabindex: 0, on: {
      click: e => { if (e.target.closest('.row-btn, input')) return; clearTimeout(opening); opening = setTimeout(() => open(f, kind), 230); },
      keydown: e => { if (e.target === el && e.key === 'Enter') open(f, kind); if (e.target === el && e.key === 'F2') rename(f, name); },
    } },
      h('span.c-name', h('span.ftype', ms(k.ms, 20)), name),
      h('span.c-kind', k.label),
      h('span.c-when', { title: f.modifiedTime ? new Date(f.modifiedTime).toLocaleString() : '' }, ago(f.modifiedTime)),
      h('span.c-act', pin, del));
    name.addEventListener('dblclick', e => { e.stopPropagation(); clearTimeout(opening); rename(f, name); });
    return el;
  }

  const open = (f, kind) => host.navigate(`#/${kind}/${encodeURIComponent(f.id)}`);

  async function create(kind) {
    try {
      const f = await createNew(kind);
      library.add(f);
      toast(`New ${KINDS[kind].label.toLowerCase()} created`);
      open(f, kind);
    } catch (e) { if (!(e instanceof auth.AuthError)) toast(`Couldn’t create it: ${e.message}`); }
  }

  function rename(f, nameEl) {
    const kind = drive.kindOf(f.name), old = drive.titleOf(f.name);
    const input = h('input.rename', { value: old, 'aria-label': 'Name' });
    let done = false;
    const finish = async save => {
      if (done) return; done = true;
      const next = cleanTitle(input.value);
      input.replaceWith(nameEl);
      if (!save || next === old) return;
      nameEl.textContent = next;
      try { const r = await drive.renameFile(f.id, fileName(next, kind)); library.update(list => list.map(x => x.id === f.id ? { ...x, name: r.name, modifiedTime: r.modifiedTime } : x)); }
      catch (e) { nameEl.textContent = old; if (!(e instanceof auth.AuthError)) toast(`Couldn’t rename it: ${e.message}`); }
    };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', e => e.stopPropagation());
    nameEl.replaceWith(input);
    input.focus(); input.select();
  }

  async function remove(f) {
    if (!confirm(`Delete “${drive.titleOf(f.name)}”? This can’t be undone.`)) return;
    try { await drive.deleteFile(f.id); library.remove(f.id); host.emit('file.deleted', { kind: drive.kindOf(f.name), id: f.id }); }
    catch (e) { if (!(e instanceof auth.AuthError)) toast(`Couldn’t delete it: ${e.message}`); }
  }

  offs.push(library.onChange(paint));
  if (library.all()) paint(); else body.replaceChildren(h('div.files-note', 'Loading your files…'));
  library.refresh(true).catch(e => {
    if (e instanceof auth.AuthError) return; // the app is already going back to the sign-in page
    if (!library.all()) body.replaceChildren(h('div.files-note', h('p', `Couldn’t load your files: ${e.message}`), h('button.btn', { on: { click: () => library.refresh(true).catch(() => {}) } }, 'Try again')));
  });
  return () => offs.forEach(f => f());
}
