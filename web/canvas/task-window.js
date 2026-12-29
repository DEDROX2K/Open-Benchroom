// "Send to tasks": what a card (or several) becomes. The file and the section are chosen here, the section from the
// file's own ones or a new one; each row is one task, ticked ones are sent, nothing before. One card gets suggestions
// from the model; several cards start as one task each, and the model is asked only if the person asks it to.
import { h, toast, dropdown, icon } from '../ui.js';
import { clip } from '../icon-life.js';
import { mount } from '../dialog.js';
import { AiThread } from '../aichat.js';
import { suggestTitle } from '../autotag.js';
import { play } from '../sound.js';
import { leftEmpty } from '../rows.js';
import { isPhone } from '../device.js';
import { workbenches, createInbox, sectionsOf, addTasks, parseTaskLines, targetId, setTarget, sectionTargetId, setSectionTarget } from '../tasks.js';

const ASK = 'Turn the note below into a short list of tasks someone could do next. Write only a line that says TASKS: and then one bullet per task, in the form "- Title :: description". The title is a short one-liner of at most 8 words (usually 3 to 6) that starts with a verb, with no full stop. The description is one plain sentence of context. Between one and twelve tasks, nothing before or after the list.';
const NEW_WB = '__new', NEW_SECTION = '__new';
const plain = t => String(t || '').replace(/\*\*|__|`|^#+\s*/gm, '').trim();

/** The rows to start from when the model is not asked: a card's own bullets, else the card as one task. */
function rowsFor(node) {
  const text = plain(node.text);
  const bullets = /^\s*([-*•]|\d+[.)])\s+/m.test(text) ? parseTaskLines(text) : [];
  const list = bullets.length ? bullets : [{ name: suggestTitle(text, 70) || 'Task from a board', notes: text.slice(0, 280) }];
  return list.map(t => ({ on: true, node, ...t }));
}

export function openTaskWindow({ host, nodes, canvas, open, sent }) {
  const text = nodes.map(n => String(n.text || '').trim()).filter(Boolean).join('\n\n');
  const many = nodes.length > 1, asks = !many && !isPhone(); // one card on a computer gets suggestions straight away
  let rows = asks ? [] : nodes.flatMap(rowsFor), busy = asks, first = true;
  let wbs = [], wbId = '', sections = [], sectionId = NEW_SECTION, ctl = new AbortController(), close;

  const topic = h('div.tw-topic', many ? `${nodes.length} cards: ${plain(text).replace(/\s+/g, ' ')}` : plain(text).slice(0, 700));
  const wbDd = dropdown({ className: '.tw-pill', title: 'File the tasks go into', placeholder: 'Choose a file', onChange: async v => { wbId = v; await loadSections(); } });
  const secDd = dropdown({ className: '.tw-pill', title: 'Section the tasks go into', placeholder: 'Choose a section', onChange: v => { sectionId = v; paintSection(); if (v === NEW_SECTION) newName.focus(); } });
  const newName = h('input.tw-field', { type: 'text', 'aria-label': 'Name of the new section', placeholder: 'Name of the new section', spellcheck: false, autocomplete: 'off', on: { input: () => paintCount() } });
  const newRow = h('div.tw-newsec', newName);
  const list = h('div.tw-list');
  const change = h('input.tw-field', { type: 'text', 'aria-label': 'Ask the model for a different list', placeholder: many ? 'Ask the model, e.g. merge these' : 'Change it, e.g. shorter', spellcheck: false, autocomplete: 'off' });
  const refresh = h('button.ds-btn', { type: 'button', on: { click: () => suggest() } });
  change.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); suggest(); } });
  const insertBtn = h('button.ds-btn.go', { type: 'button', on: { click: () => insert() } }, 'Add');

  const win = h('div.win.dlg.tw', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Send to tasks' },
    h('div.tw-head', h('h2.tw-h', 'Send to tasks'),
      h('button.ds-icon-btn', { type: 'button', title: 'Close', 'aria-label': 'Close', html: icon('x', 16), on: { click: () => close(null) } })),
    h('div.tw-body',
      topic,
      h('div.tw-where', h('label', 'File'), wbDd, h('label', 'Section'), secDd, newRow),
      list,
      isPhone() ? null : h('div.tw-change-row', change, refresh)),
    h('div.tw-foot', h('button.ds-btn.ghost', { type: 'button', on: { click: () => close(null) } }, 'Cancel'), insertBtn));
  close = mount(win, insertBtn, () => ctl.abort(), null);

  const picked = () => rows.filter(r => r.on && r.name.trim());
  const sectionReady = () => sectionId !== NEW_SECTION || !!newName.value.trim();
  function paintCount() {
    const n = picked().length;
    insertBtn.textContent = n ? `Add ${n} ${n === 1 ? 'task' : 'tasks'}` : 'Add';
    insertBtn.disabled = busy || !n || !wbId || !sectionReady();
  }
  function paintSection() { newRow.hidden = sectionId !== NEW_SECTION; paintCount(); }

  function addRow(at) {
    rows.splice(at, 0, { on: true, node: (rows[at - 1] || rows[0])?.node || nodes[0], name: '', notes: '' });
    play('add'); paintList();
    list.querySelectorAll('.tw-name')[at]?.focus();
  }
  function paintList() {
    refresh.disabled = busy; refresh.textContent = busy ? 'Thinking…' : many ? 'Ask' : 'Refresh';
    if (busy) { list.replaceChildren(h('div.tw-wait', { html: `${clip('ai-listing', { size: 14, loop: true })} Thinking of tasks…` })); paintCount(); return; }
    const kids = rows.map((r, i) => {
      const box = h('input', { type: 'checkbox', checked: r.on, 'aria-label': 'Send this task', on: { change: () => { r.on = box.checked; row.classList.toggle('off', !r.on); paintCount(); } } });
      const name = h('input.tw-field.tw-name', { type: 'text', value: r.name, 'aria-label': 'Task', spellcheck: false, autocomplete: 'off', on: {
        input: () => { r.name = name.value; paintCount(); },
        keydown: e => { if (e.key === 'Enter') { e.preventDefault(); if (name.value.trim()) addRow(rows.indexOf(r) + 1); } } } });
      const del = h('button.tw-x', { type: 'button', title: 'Remove', 'aria-label': 'Remove this task', html: icon('trash', 16), on: { click: () => { rows.splice(rows.indexOf(r), 1); play('delete'); paintList(); } } });
      const row = h(`div.tw-row${first ? '.ent' : ''}${r.on ? '' : '.off'}`, { style: { '--i': Math.min(i, 8) } }, h('label.tw-check', box), name, del);
      leftEmpty(row, () => !name.value.trim() && rows.length > 1, () => { const k = rows.indexOf(r); if (k >= 0) { rows.splice(k, 1); paintList(); } });
      return row;
    });
    first = false;
    list.replaceChildren(...kids, h('button.ds-btn.ghost.tw-add', { type: 'button', html: icon('plus', 16) + '<span>Add a task</span>', on: { click: () => addRow(rows.length) } }));
    paintCount();
  }

  async function loadSections() {
    secDd.disabled = true;
    try { sections = wbId === NEW_WB ? [] : await sectionsOf(wbId); } catch (e) { sections = []; toast(`Couldn’t read that file’s sections: ${e.message}`); }
    const known = sections.find(s => s.id === sectionTargetId(wbId)) || sections[0];
    sectionId = known ? known.id : NEW_SECTION;
    secDd.setOptions([...sections.map(s => ({ value: s.id, label: s.name || 'Untitled section' })), { value: NEW_SECTION, label: 'New section…' }], sectionId);
    if (!known && !newName.value) newName.value = 'From boards';
    secDd.disabled = false; paintSection();
  }

  // Ask the model for the list; what is typed in the box changes it, and the current list is shown so it can be altered.
  async function suggest() {
    const tweak = change.value.trim();
    busy = true; paintList();
    try {
      const prior = rows.length && (tweak || many) ? `\n\nThe list so far:\n${rows.map(r => `- ${r.name} :: ${r.notes}`).join('\n')}${tweak ? `\n\nChange it like this: ${tweak}` : ''}` : tweak ? `\n\nAlso: ${tweak}` : '';
      const reply = await new AiThread(host, 'Task suggestions').ask(`${ASK}${prior}\n\nBoard: ${canvas.title}\nNote:\n${text.slice(0, 3000)}`, { signal: ctl.signal });
      const got = parseTaskLines(reply).map(t => ({ on: true, node: nodes[0], ...t }));
      if (got.length) rows = got; else if (!rows.length) throw new Error('no list came back');
      change.value = ''; first = true;
    } catch (e) {
      if (ctl.signal.aborted) return;
      if (!rows.length) rows = nodes.flatMap(rowsFor);
      toast(`The model couldn’t suggest tasks (${e.message}).`);
    }
    busy = false; paintList(); play('receive');
  }

  async function insert() {
    const tasks = picked().map(r => ({ name: r.name.trim(), notes: (r.notes || '').trim(), node: r.node }));
    if (!tasks.length || !wbId || !sectionReady()) return;
    busy = true; paintCount(); insertBtn.textContent = 'Adding…';
    try {
      let id = wbId, title;
      if (id === NEW_WB) { const w = await createInbox('Tasks'); id = w.id; title = w.title; }
      const isNew = sectionId === NEW_SECTION;
      const r = await addTasks({ wbId: id, sectionId: isNew ? null : sectionId, sectionName: isNew ? newName.value.trim() : undefined, tasks, node: nodes[0], canvas });
      setTarget(id); setSectionTarget(id, r.sectionId);
      play('add'); close(true); sent?.();
      toast(`Added ${r.count} ${r.count === 1 ? 'task' : 'tasks'} to “${r.sectionName}” in “${title || r.wbTitle}”`, { label: 'Open', run: () => open(id) });
    } catch (e) { busy = false; toast(`Couldn’t add the tasks: ${e.message}`); paintCount(); }
  }

  (async () => {
    try { wbs = await workbenches(); } catch (e) { toast(`Couldn’t read your tasks: ${e.message}`); }
    const pref = targetId();
    wbId = wbs.some(w => w.id === pref) ? pref : (wbs[0]?.id || NEW_WB);
    wbDd.setOptions([...wbs.map(w => ({ value: w.id, label: w.title })), { value: NEW_WB, label: 'New file: Tasks' }], wbId);
    paintList(); loadSections();
    if (asks) suggest();
  })();
}
