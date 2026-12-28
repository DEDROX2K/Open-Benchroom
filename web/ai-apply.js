// Saves an accepted card from the chat (web/ai-actions.js made it). A file that is open on screen is added to through its
// own screen, or that screen's next save would write over the addition. Adding only.
import * as drive from './drive.js';
import { loadCalendar, saveCalendar } from './calendar-store.js';
import { newEvent } from './calendar-model.js';
import { normalizeWorkbench, newGroup, newItem } from './workbench-model.js';
import { scaffold, fileName } from './files.js';
import { noteWorkbench } from './notify.js';
import { newNode } from './canvas/canvas-ops.js';

const EXT = { task: 'workbench', card: 'canvas' };

/** The list or board a proposal goes to: the one named in the message, else the one changed last. */
export async function placeFor(p, message) {
  const ext = EXT[p.kind];
  if (!ext) return p;
  const files = (await drive.listFiles()).filter(f => f.name.endsWith(`.${ext}`)).sort((a, b) => String(b.modifiedTime).localeCompare(String(a.modifiedTime)));
  const said = `${message} ${p.list || p.board || ''}`.toLowerCase();
  const named = files.filter(f => said.includes(drive.titleOf(f.name).toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0]
    || files.find(f => drive.titleOf(f.name).toLowerCase().split(/\s+/).some(w => w.length > 3 && said.includes(w) && !['tasks', 'list', 'board', 'plan'].includes(w)));
  const to = named || files[0];
  return { ...p, fileId: to?.id, where: to ? drive.titleOf(to.name) : p.kind === 'task' ? 'Tasks' : 'Board' };
}

// screens of this window, and of the halves of a split screen
function openScreen(fileId) {
  const docs = [document];
  try {
    const top = window.parent.document;
    docs.push(top, ...[...top.querySelectorAll('iframe.split-frame')].map(f => f.contentDocument).filter(Boolean));
  } catch { /* not ours to look into */ }
  for (const d of docs) for (const el of d.querySelectorAll('.screen, .view > *')) if (el.chatCtx?.fileId === fileId) return el.chatCtx;
  return null;
}

/** The lists or boards a proposal could go to, newest first. */
export async function placesFor(kind) {
  const ext = EXT[kind];
  if (!ext) return [];
  return (await drive.listFiles()).filter(f => f.name.endsWith(`.${ext}`)).sort((a, b) => String(b.modifiedTime).localeCompare(String(a.modifiedTime))).map(f => ({ fileId: f.id, where: drive.titleOf(f.name) }));
}

export async function apply(p) {
  if (p.kind === 'plan') { // the blocks of a planned day that were left on
    const events = await loadCalendar(), chosen = p.blocks.filter(b => b.on);
    for (const b of chosen) events.push(newEvent({ title: b.title, start: new Date(`${p.date}T${b.start}`), end: new Date(`${p.date}T${b.end}`) }));
    saveCalendar();
    return `${chosen.length} added to your calendar`;
  }
  if (p.kind === 'event') {
    const events = await loadCalendar();
    const start = new Date(`${p.date}T${p.start || '00:00'}`), end = p.allDay ? new Date(`${p.date}T23:59`) : new Date(`${p.date}T${p.end}`);
    events.push({ ...newEvent({ title: p.title, start, end, allDay: !!p.allDay }), repeat: p.repeat || 'none' });
    saveCalendar();
    return 'Added to your calendar';
  }
  const open = p.fileId && openScreen(p.fileId);
  if (p.kind === 'task') {
    const tasks = p.names.map(name => ({ name, notes: '', date: p.date, time: p.time }));
    if (open?.tasks) open.tasks.insert(tasks);
    else {
      const S = normalizeWorkbench(p.fileId ? await drive.readFile(p.fileId) : scaffold('workbench', p.where));
      if (!S.groups.length) S.groups.push(newGroup(0));
      S.groups[0].items.push(...tasks.map(t => ({ ...newItem(t.name), date: t.date || null, ...(t.time ? { time: t.time } : {}) })));
      let id = p.fileId;
      if (id) await drive.writeFile(id, S); else id = (await drive.createFile(fileName(p.where, 'workbench'), S)).id;
      noteWorkbench(id, S);
    }
    return `Added to ${p.where}`;
  }
  if (open?.addCard) await open.addCard(p.text);
  else {
    const doc = p.fileId ? await drive.readFile(p.fileId) : scaffold('canvas', p.where);
    doc.nodes ||= [];
    const x = Math.min(0, ...doc.nodes.map(n => n.x)), y = doc.nodes.length ? Math.max(...doc.nodes.map(n => n.y + (n.h || 120))) + 24 : 0;
    doc.nodes.push(newNode({ text: p.text, x: doc.nodes.length ? x : 0, y }));
    doc.updatedAt = new Date().toISOString();
    if (p.fileId) await drive.writeFile(p.fileId, doc); else await drive.createFile(fileName(p.where, 'canvas'), doc);
  }
  return `Added to ${p.where}`;
}
