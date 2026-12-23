// The app's icons for the editor's toolbar, handed to the vendored editor (which can't import from the app).
import { icon } from './ui.js';

export const toolbarIcons = () => Object.fromEntries(['format', 'block-code', 'block-tabs', 'block-table', 'image', 'checklist', 'block-panel', 'block-divider', 'undo', 'redo', 'copy', 'trash', 'align-left', 'align-center'].map(n => [n, icon(n, 18)]));
