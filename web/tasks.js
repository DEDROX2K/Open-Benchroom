// Board cards -> tasks. The person picks the file and the section (one of their own, or a new one) in the window
// (canvas/task-window.js); both are remembered for next time. Each task keeps the card's words and a link back to the
// board in its notes, and a due date if the words give one ("tomorrow", "by friday").
import * as drive from './drive.js';
import { normalizeWorkbench, newGroup, newItem, iso } from './workbench-model.js';
import { guessDate } from './due.js';
import { noteWorkbench } from './notify.js';
import { scaffold, fileName } from './files.js';

const KEY = 'benchroom.taskTarget';
const GROUP = 'From boards';
export const targetId = () => localStorage.getItem(KEY) || '';
export const setTarget = id => (id ? localStorage.setItem(KEY, id) : localStorage.removeItem(KEY));
// the section last used, per file
const SECTIONS = 'benchroom.taskSection';
const sectionMap = () => { try { return JSON.parse(localStorage.getItem(SECTIONS)) || {}; } catch { return {}; } };
export const sectionTargetId = wbId => sectionMap()[wbId] || '';
export const setSectionTarget = (wbId, id) => localStorage.setItem(SECTIONS, JSON.stringify({ ...sectionMap(), [wbId]: id }));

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
 * Each is { name, notes, node? } (node: the card it came from). Resolves with { wbId, wbTitle, sectionId, sectionName, count }.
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
    item.notes = [t.notes, `— From the board “${canvas.title}”`].filter(Boolean).join('\n\n');
    item.source = { canvasId: canvas.id, nodeId: (t.node || node).id, title: canvas.title };
    item.updatedAt = iso();
    g.items.push(item);
  }
  await drive.writeFile(wbId, S);
  noteWorkbench(wbId, S);
  return { wbId, wbTitle: S.title, sectionId: g.id, sectionName: g.name, count: tasks.length };
}
