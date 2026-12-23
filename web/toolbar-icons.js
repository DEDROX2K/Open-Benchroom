// The app's icons for the editor's toolbar, handed to the vendored editor (which can't import from the app).
import { icon } from './ui.js';
import { docIcon } from './doc-icons.js';

// The tool row's own buttons are line icons (doc-icons.js); what sits inside blocks (copy, delete) stays pixel.
const ROW = ['format', 'block-code', 'block-tabs', 'block-table', 'image', 'checklist', 'block-panel', 'block-divider', 'undo', 'redo'];
export const toolbarIcons = () => Object.fromEntries([...ROW.map(n => [n, docIcon(n)]), ...['copy', 'trash', 'align-left', 'align-center'].map(n => [n, icon(n, 18)])]);
