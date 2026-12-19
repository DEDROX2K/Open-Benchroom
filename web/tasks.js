// Canvas node -> workbench task, in one click. The first time you pick which workbench receives tasks; after that the
// button adds straight to it (the toast lets you change it). The task gets a title from the node, the whole node text
// and a link back to the canvas in its notes, a due date if the words give one ("tomorrow", "by friday"), and lands in a
// group called "From canvases" (made if missing) so it never disturbs your own groups.
import * as drive from './drive.js';
import { normalizeWorkbench, newGroup, newItem, iso } from './workbench-model.js';
import { suggestTitle } from './autotag.js';
import { guessDate } from './due.js';
import { noteWorkbench } from './notify.js';
import { scaffold, fileName } from './files.js';

const KEY = 'benchroom.taskTarget';
const GROUP = 'From canvases';
export const targetId = () => localStorage.getItem(KEY) || '';
export const setTarget = id => (id ? localStorage.setItem(KEY, id) : localStorage.removeItem(KEY));

/** Every workbench: [{ id, title }], newest first. */
export async function workbenches() {
  return (await drive.listFiles()).filter(f => drive.kindOf(f.name) === 'workbench')
    .sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || '')).map(f => ({ id: f.id, title: drive.titleOf(f.name) }));
}
/** A new empty workbench to receive tasks. Resolves with { id, title }. */
export async function createInbox(title = 'Tasks') {
  const f = await drive.createFile(fileName(title, 'workbench'), scaffold('workbench', title));
  return { id: f.id, title };
}

/** Add the task for `node` (of `canvas`) to workbench `wbId`. Resolves with { wbId, wbTitle, item }. */
export async function addTask({ wbId, node, canvas }) {
  const S = normalizeWorkbench(await drive.readFile(wbId));
  let g = S.groups.find(x => x.name === GROUP);
  if (!g) { g = newGroup(S.groups.length); g.name = GROUP; S.groups.push(g); }
  const text = String(node.text || '').trim();
  const item = newItem(suggestTitle(text, 70) || 'Task from a canvas');
  item.date = guessDate(text);
  item.notes = `${text}\n\n— From the canvas “${canvas.title}”`;
  item.source = { canvasId: canvas.id, nodeId: node.id, title: canvas.title };
  item.updatedAt = iso();
  g.items.push(item);
  await drive.writeFile(wbId, S);
  noteWorkbench(wbId, S);
  return { wbId, wbTitle: S.title, item };
}

/** The sections (groups) of a workbench: [{ id, name }]. */
export async function sectionsOf(wbId) {
  const S = normalizeWorkbench(await drive.readFile(wbId));
  return S.groups.map(g => ({ id: g.id, name: g.name }));
}

const words = n => { const w = String(n).trim().replace(/[.:;,]+$/, '').split(/\s+/); return w.length > 8 ? w.slice(0, 8).join(' ') : w.join(' '); };

/** Lines like "- Title :: description" (or plain bullets) -> [{ name, notes }]. */
export function parseTaskLines(text) {
  const t = String(text || ''), m = t.match(/^\s*\**tasks:?\**\s*$/im);
  return (m ? t.slice(m.index + m[0].length) : t).split('\n').map(l => l.trim()).filter(l => /^([-*•]|\d+[.)])\s+/.test(l))
    .map(l => l.replace(/^([-*•]|\d+[.)])\s+/, '').replace(/^\[[ xX]\]\s*/, '').replace(/\*\*|__|`/g, '').trim())
    .map(l => { const k = l.indexOf('::'); return k > 0 ? { name: l.slice(0, k).trim(), notes: l.slice(k + 2).trim() } : { name: l, notes: '' }; })
    .filter(x => x.name).slice(0, 12).map(x => ({ name: words(x.name), notes: x.notes }));
}

/**
 * Add several tasks to workbench `wbId`, into the section `sectionId` (or a new section called `sectionName`).
 * Each is { name, notes }. Resolves with { wbId, wbTitle, sectionName, count }.
 */
export async function addTasks({ wbId, sectionId = null, sectionName = GROUP, tasks, node, canvas }) {
  const S = normalizeWorkbench(await drive.readFile(wbId));
  let g = sectionId && S.groups.find(x => x.id === sectionId);
  if (!g) { g = S.groups.find(x => x.name === sectionName) || null; }
  if (!g) { g = newGroup(S.groups.length); g.name = sectionName; S.groups.push(g); }
  g.collapsed = false;
  for (const t of tasks) {
    const item = newItem(t.name);
    item.date = guessDate(`${t.name} ${t.notes || ''}`);
    item.notes = [t.notes, `— From the canvas “${canvas.title}”`].filter(Boolean).join('\n\n');
    item.source = { canvasId: canvas.id, nodeId: node.id, title: canvas.title };
    item.updatedAt = iso();
    g.items.push(item);
  }
  await drive.writeFile(wbId, S);
  noteWorkbench(wbId, S);
  return { wbId, wbTitle: S.title, sectionName: g.name, count: tasks.length };
}
