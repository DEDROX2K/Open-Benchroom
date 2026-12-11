// What a new file of each type starts as, and the names used for them on Drive and on screen.
import * as drive from './drive.js';

const now = () => new Date().toISOString();

export const KINDS = {
  canvas: { label: 'Canvas', plural: 'Canvases', icon: 'canvas' },
  workbench: { label: 'Workbench', plural: 'Workbenches', icon: 'grid' },
  page: { label: 'Page', plural: 'Pages', icon: 'file' },
};

export const defaultLabels = () => ({
  status: [
    { id: 'todo', name: 'To do', color: 'grey' },
    { id: 'doing', name: 'In progress', color: 'blue' },
    { id: 'done', name: 'Done', color: 'green' },
  ],
  priority: [
    { id: 'low', name: 'Low', color: 'grey' },
    { id: 'med', name: 'Medium', color: 'yellow' },
    { id: 'high', name: 'High', color: 'red' },
  ],
});

/** The empty document for a new file. */
export function scaffold(kind, title = 'Untitled') {
  const t = now();
  if (kind === 'canvas') return { format: 'benchroom-canvas', version: 1, id: `c_${crypto.randomUUID().slice(0, 8)}`, title, mode: 'free', private: false, createdAt: t, updatedAt: t, view: { x: 0, y: 0, zoom: 1 }, nodes: [], edges: [], frames: [] };
  if (kind === 'workbench') return { kind: 'airpaste-workbench', version: 1, title, labels: defaultLabels(), groups: [] };
  if (kind === 'page') return { kind: 'airpaste-page', version: 1, title, blocks: [{ id: crypto.randomUUID(), type: 'paragraph', content: '', attrs: {} }], createdAt: t, updatedAt: t };
  throw new Error(`Unknown file type: ${kind}`);
}

export const fileName = (title, kind) => `${cleanTitle(title)}.${kind}`;
/** Drive names can't be empty and shouldn't carry path characters. */
export const cleanTitle = t => String(t ?? '').replace(/[\\/\r\n\t]+/g, ' ').trim().slice(0, 120) || 'Untitled';

/** Create a file on Drive and return it as { id, name, modifiedTime }. */
export const createNew = (kind, title = 'Untitled') => drive.createFile(fileName(title, kind), scaffold(kind, cleanTitle(title)));
