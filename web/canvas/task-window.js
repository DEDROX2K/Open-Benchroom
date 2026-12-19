// The Task button on a canvas node opens this window instead of adding a task straight away. Left: the topic and a small
// chat box to ask for a different list (Refresh asks the model again). Right: the file and section the tasks go into, and
// one pill per suggested task; the green square says whether it is sent. Insert writes the ticked ones, nothing before.
import { h, toast, dropdown, icon } from '../ui.js';
import { mount } from '../dialog.js';
import { AiThread } from '../aichat.js';
import { suggestTitle } from '../autotag.js';
import { play } from '../sound.js';
import { workbenches, createInbox, sectionsOf, addTasks, parseTaskLines, targetId, setTarget } from '../tasks.js';

const ASK = 'Turn the note below into a short list of tasks someone could do next. Write only a line that says TASKS: and then one bullet per task, in the form "- Title :: description". The title is a short one-liner of at most 8 words (usually 3 to 6) that starts with a verb, with no full stop. The description is one plain sentence of context. Between one and six tasks, nothing before or after the list.';
const NEW_WB = '__new', NEW_SECTION = '__new';

export function openTaskWindow({ host, node, canvas, open }) {
  const text = String(node.text || '').trim();
  let rows = [], busy = true, wbs = [], wbId = '', sections = [], sectionId = NEW_SECTION, ctl = new AbortController(), close;

  const plain = text.replace(/\*\*|__|`/g, '');
  const topic = h('div.tw-topic', plain.length > 700 ? plain.slice(0, 700) + '…' : plain);
  const change = h('textarea.tw-change', { placeholder: 'Change it', rows: 3, 'aria-label': 'Ask for a different list', spellcheck: false });
  const refresh = h('button.tw-refresh', { type: 'button', on: { click: () => suggest() } }, 'Refresh');
  change.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); suggest(); } });

  const wbDd = dropdown({ className: '.tw-pill', title: 'File the tasks go into', placeholder: 'File name', onChange: async v => { wbId = v; await loadSections(); } });
  const secDd = dropdown({ className: '.tw-pill.sec', title: 'Section the tasks go into', placeholder: 'Section name', onChange: v => { sectionId = v; } });
  const list = h('div.tw-list');
  const insertBtn = h('button.tw-insert', { type: 'button', on: { click: () => insert() } }, 'Insert');
  const cancel = h('button.tw-cancel', { type: 'button', on: { click: () => close(null) } }, 'Cancel');

  const win = h('div.win.dlg.tw', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Suggested tasks' },
    h('div.tw-left',
      h('h2.tw-h', 'Suggested task'), topic,
      h('div.tw-chat', change, refresh)),
    h('div.tw-right',
      h('div.tw-where', wbDd, h('div.tw-sec', h('span.tw-elbow', { html: '<svg viewBox="0 0 36 40" width="36" height="40" fill="none"><path d="M3 0v28q0 6 6 6h14" stroke="#D5D5D9" stroke-width="3"/><path d="M22 27l9 7-9 7z" fill="#D5D5D9"/></svg>' }), secDd)),
      list,
      h('div.tw-foot', cancel, insertBtn)));
  close = mount(win, change, () => ctl.abort(), null);

  const picked = () => rows.filter(r => r.on && r.name.trim());
  function paintCount() {
    const n = picked().length;
    insertBtn.textContent = n > 1 ? `Insert ${n}` : 'Insert';
    insertBtn.disabled = busy || !n || !wbId;
  }
  function paintList() {
    refresh.disabled = busy; refresh.classList.toggle('busy', busy);
    if (busy) { list.replaceChildren(h('div.tw-wait', 'Thinking of tasks…')); paintCount(); return; }
    const add = h('button.tw-add', { type: 'button', title: 'Add a task', 'aria-label': 'Add a task', html: icon('plus', 16), on: { click: () => { rows.push({ on: true, name: '', notes: '' }); paintList(); list.querySelectorAll('.tw-name')[rows.length - 1]?.focus(); } } });
    list.replaceChildren(...rows.map((r, i) => {
      const box = h('button.tw-box' + (r.on ? '.on' : ''), { type: 'button', role: 'checkbox', 'aria-checked': String(r.on), 'aria-label': 'Send this task', on: { click: () => { r.on = !r.on; box.classList.toggle('on', r.on); box.setAttribute('aria-checked', String(r.on)); row.classList.toggle('off', !r.on); paintCount(); } } });
      const name = h('input.tw-name', { value: r.name, 'aria-label': 'Task', spellcheck: false, on: { input: () => { r.name = name.value; paintCount(); } } });
      const del = h('button.tw-x', { type: 'button', title: 'Remove', 'aria-label': 'Remove this task', html: icon('x', 14), on: { click: () => { rows.splice(i, 1); paintList(); } } });
      const row = h('div.tw-row.ent' + (r.on ? '' : '.off'), { style: { '--i': i } }, box, h('div.tw-pilltask', name, del));
      return row;
    }), add);
    paintCount();
  }

  async function loadSections() {
    secDd.disabled = true;
    try { sections = wbId === NEW_WB ? [] : await sectionsOf(wbId); } catch { sections = []; }
    const known = sections.find(s => s.name === 'From canvases');
    sectionId = known ? known.id : NEW_SECTION;
    secDd.setOptions([...sections.map(s => ({ value: s.id, label: s.name })), { value: NEW_SECTION, label: 'From canvases (new)' }], sectionId);
    secDd.disabled = false; paintCount();
  }

  // Ask the model for the list; what is typed in the chat box changes it, and the current list is shown so it can be altered.
  async function suggest() {
    const tweak = change.value.trim();
    busy = true; paintList();
    try {
      const prior = rows.length && tweak ? `\n\nThe list so far:\n${rows.map(r => `- ${r.name} :: ${r.notes}`).join('\n')}\n\nChange it like this: ${tweak}` : tweak ? `\n\nAlso: ${tweak}` : '';
      const reply = await new AiThread(host, 'Task suggestions').ask(`${ASK}${prior}\n\nCanvas: ${canvas.title}\nNote:\n${text.slice(0, 3000)}`, { signal: ctl.signal });
      const got = parseTaskLines(reply).map(t => ({ on: true, ...t }));
      if (got.length) rows = got; else if (!rows.length) throw new Error('no list came back');
      change.value = '';
    } catch (e) {
      if (ctl.signal.aborted) return;
      if (!rows.length) rows = [{ on: true, name: suggestTitle(text, 70) || 'Task from a canvas', notes: text.slice(0, 280) }];
      toast(`The model couldn’t suggest tasks (${e.message}).`);
    }
    busy = false; paintList(); play('receive');
  }

  async function insert() {
    const tasks = picked().map(r => ({ name: r.name.trim(), notes: (r.notes || '').trim() }));
    if (!tasks.length || !wbId) return;
    insertBtn.disabled = true; insertBtn.textContent = 'Inserting…';
    try {
      let id = wbId, title;
      if (id === NEW_WB) { const w = await createInbox('Tasks'); id = w.id; title = w.title; }
      const r = await addTasks({ wbId: id, sectionId: sectionId === NEW_SECTION ? null : sectionId, tasks, node, canvas });
      setTarget(id);
      play('success'); close(true);
      toast(`Added ${r.count} ${r.count === 1 ? 'task' : 'tasks'} to “${r.sectionName}” in “${title || r.wbTitle}”`, { label: 'Open', run: () => open(id) });
    } catch (e) { toast(`Couldn’t add the tasks: ${e.message}`); paintCount(); }
  }

  (async () => {
    try { wbs = await workbenches(); } catch (e) { toast(`Couldn’t read your workbenches: ${e.message}`); }
    const pref = targetId();
    wbId = wbs.some(w => w.id === pref) ? pref : (wbs[0]?.id || NEW_WB);
    wbDd.setOptions([...wbs.map(w => ({ value: w.id, label: w.title })), { value: NEW_WB, label: 'Tasks (new file)' }], wbId);
    paintList(); loadSections(); suggest();
  })();
}
