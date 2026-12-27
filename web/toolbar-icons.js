// The app's icons for the editor's toolbar, handed to the vendored editor (which can't import from the app).
import { icon } from './ui.js';
import { docIcon } from './doc-icons.js';

// The tool row's own buttons are line icons (doc-icons.js); what sits inside blocks (copy, delete) stays pixel.
const ROW = ['format', 'block-code', 'block-tabs', 'block-table', 'image', 'checklist', 'block-panel', 'block-divider', 'undo', 'redo'];
// The "/" menu draws its own pictures: swap ours in as each entry shows, told apart by its name.
const SLASH = {
  'Heading 1': 'h1', 'Heading 2': 'h2', 'Heading 3': 'h3', 'Heading 4': 'h3', 'Heading 5': 'h3', 'Heading 6': 'h3',
  'Toggle Heading 1': 'h1', 'Toggle Heading 2': 'h2', 'Toggle Heading 3': 'h3',
  Quote: 'quote', 'Toggle List': 'toggle-list', 'Numbered List': 'numbered-list', 'Bullet List': 'list', 'Check List': 'checklist',
  Paragraph: 'paragraph', 'Code Block': 'block-code', Table: 'block-table', Image: 'image', Video: 'video', Audio: 'audio', File: 'attachment',
  Divider: 'block-divider', 'Page Break': 'block-divider', Tabs: 'block-tabs', Panel: 'block-panel', Question: 'ask',
  'Rewrite the paragraph above': 'edit', 'Shorten the paragraph above': 'collapse', 'Continue writing': 'sparkles', 'Ask a question': 'ask',
};
function dress() {
  for (const item of document.querySelectorAll('.bn-suggestion-menu-item:not([data-ours])')) {
    const title = item.querySelector('.bn-mt-suggestion-menu-item-title')?.textContent?.trim();
    const slot = item.querySelector('.bn-mt-suggestion-menu-item-section');
    const name = SLASH[title] || (/panel/i.test(title || '') ? 'block-panel' : null);
    item.dataset.ours = '';
    if (slot && name) slot.innerHTML = icon(name, 14);
  }
}
let watching = false;
function watchSlash() {
  if (watching) return;
  watching = true;
  let due = false;
  new MutationObserver(() => { if (!due) { due = true; requestAnimationFrame(() => { due = false; dress(); }); } })
    .observe(document.body, { childList: true, subtree: true });
}

export const toolbarIcons = () => (watchSlash(), Object.fromEntries([...ROW.map(n => [n, docIcon(n)]), ...['copy', 'trash', 'align-left', 'align-center'].map(n => [n, icon(n, 18)])]));
