// The editor trial (/trial.html): BlockNote on its own page, so it can be judged before it replaces anything.
import { mount } from './vendor/blocknote/blocknote.js';
import { toolbarIcons } from './toolbar-icons.js';
import { installTooltips } from './tooltip.js';
installTooltips();

const KEY = 'benchroom.trial';
const cells = (...t) => ({ cells: t });
const SAMPLE = [
  { type: 'heading', props: { level: 1 }, content: 'Limitations with the depth sensor' },
  { type: 'paragraph', content: 'Notes on the depth sensor from the Orbbec Femto Bolt. Type / on an empty line to add anything.' },
  { type: 'numberedListItem', content: 'Detectable range' },
  { type: 'numberedListItem', content: 'Camera placement' },
  { type: 'checkListItem', content: 'Test with more than four people' },
  { type: 'panel', props: { kind: 'warning' }, content: 'Testing was done in a closed room with fewer than 4 people in the background.' },
  { type: 'heading', props: { level: 2 }, content: 'Quick summary' },
  { type: 'table', content: { type: 'tableContent', headerRows: 1, columnWidths: [150, 400, 200], rows: [cells('Distance', 'What is visible', 'Note'), cells('1.8 m', 'A 6-foot person, head to toe', 'Indoors'), cells('3 m', 'Two people side by side', 'Low light')] } },
  { type: 'heading', props: { level: 2 }, content: 'Code and tabs' },
  { type: 'codeBlock', props: { language: 'python' }, content: 'def visible(distance_m):\n    # a 6-foot person fits from 1.8 m\n    return distance_m >= 1.8' },
  { type: 'tabs', children: [
    { type: 'tab', props: { title: 'Setup' }, children: [{ type: 'paragraph', content: 'Mount the camera at chest height.' }] },
    { type: 'tab', props: { title: 'Results' }, children: [{ type: 'paragraph', content: 'Reliable up to 3 m indoors.' }] },
  ] },
  { type: 'paragraph' },
];

const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(v) && v.length) return v; } catch { /* start from the sample */ } return SAMPLE; };
const state = document.getElementById('state');
let timer = 0, view;

const save = editor => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(editor.document)); state.textContent = 'Saved in this browser'; }
    catch { state.textContent = 'Too large to keep in this browser (try a smaller picture)'; }
  }, 300);
};
const start = () => { view = mount(document.getElementById('editor'), { initial: load(), onChange: save, icons: toolbarIcons() }); };

document.getElementById('reset').addEventListener('click', () => {
  clearTimeout(timer); view.destroy(); localStorage.removeItem(KEY);
  const old = document.getElementById('editor'), next = old.cloneNode(false);
  old.replaceWith(next); start(); state.textContent = 'Back to the sample';
});
document.getElementById('md').addEventListener('click', async () => {
  // Markdown has no tabs: each one is written as a small heading with its blocks under it.
  const flat = list => list.flatMap(b => b.type === 'tabs' ? flat(b.children) : b.type === 'tab' ? [{ type: 'heading', props: { level: 3 }, content: b.props.title, children: [] }, ...flat(b.children)] : [b]);
  const text = await view.editor.blocksToMarkdownLossy(flat(view.editor.document));
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/markdown' })), download: 'trial.md' });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
start();
