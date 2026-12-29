// What a new file of each type starts as, and the names used for them on Drive and on screen.
import * as drive from './drive.js';
import { defaultLabels, newGroup } from './workbench-model.js';
import { emptyPlan } from './plan-model.js';

const now = () => new Date().toISOString();

export const KINDS = {
  plan: { label: 'Plan', plural: 'Plans', tag: 'Plan', icon: 'days-off', ms: 'event' },
  canvas: { label: 'Board', plural: 'Boards', tag: 'Board', icon: 'canvas', ms: 'dashboard' },
  workbench: { label: 'Tasks', plural: 'Tasks', tag: 'Tasks', icon: 'tasks', ms: 'table_rows' },
  page: { label: 'Page', plural: 'Pages', tag: 'Page', icon: 'file', ms: 'article' },
};

/** The empty document for a new file. */
export function scaffold(kind, title = 'Untitled') {
  const t = now();
  if (kind === 'plan') return emptyPlan(title);
  if (kind === 'canvas') return { format: 'benchroom-canvas', version: 1, id: `c_${crypto.randomUUID().slice(0, 8)}`, title, mode: 'free', private: false, createdAt: t, updatedAt: t, view: { x: 0, y: 0, zoom: 1 }, nodes: [], edges: [], frames: [] };
  if (kind === 'workbench') return { kind: 'airpaste-workbench', version: 1, title, labels: defaultLabels(), groups: [newGroup(0)] };
  if (kind === 'page') return { kind: 'airpaste-page', version: 1, title, blocks: [{ id: crypto.randomUUID(), type: 'paragraph', content: '', attrs: {} }], createdAt: t, updatedAt: t };
  throw new Error(`Unknown file type: ${kind}`);
}

/** Documents are Markdown files ("Essay.md"); the other kinds use their own name as the extension. */
export const fileName = (title, kind) => `${cleanTitle(title)}.${kind === 'page' ? 'md' : kind}`;
/** Drive names can't be empty and shouldn't carry path characters. */
export const cleanTitle = t => String(t ?? '').replace(/[\\/\r\n\t]+/g, ' ').trim().slice(0, 120) || 'Untitled';

/** Create a file on Drive and return it as { id, name, modifiedTime }. */
export const createNew = (kind, title = 'Untitled') => kind === 'page'
  ? drive.createText(fileName(title, kind), '')
  : drive.createFile(fileName(title, kind), scaffold(kind, cleanTitle(title)));
