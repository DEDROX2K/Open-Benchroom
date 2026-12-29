// The writing box. Every place you write more than a line uses it: the same editor as Pages (BlockNote), with the same
// type, toolbar, "/" blocks, drag handles, pictures and link cards. Markdown goes in and Markdown comes out.
import * as drive from './drive.js';
import { h, toast } from './ui.js';
import { driveUrl, driveIdOf } from './doc-model.js';
import { toolbarIcons } from './toolbar-icons.js';
import { pickTable } from './table-grid.js';
import { pickColor } from './color-panel.js';
import { panelsIn, forMarkdown } from './page-doc.js';
import { mountPreviews } from './linkpreview.js';
import { mountLinks } from './links.js';

const MAX_IMAGE = 15 * 1024 * 1024;
let ready = null;
const load = () => ready ||= Promise.all([import('./vendor/blocknote/blocknote.js'), ...['./vendor/blocknote/blocknote.css', './blocks.css'].map(p => new URL(p, import.meta.url).href).map(href => new Promise(res => {
  if (document.querySelector(`link[href="${href}"]`)) return res();
  const l = h('link', { rel: 'stylesheet', href });
  l.onload = l.onerror = () => res(); document.head.append(l);
}))]).then(([lib]) => lib);

/**
 * Put a writing box into `el`. Resolves with { get value, focus(), destroy() }. onChange(markdown) fires on your edits only.
 * toolbar: false leaves out the bar of buttons, for a box too small to carry it (a card on a board).
 * simple: true keeps only the text buttons (a task's description); everything else is still under "/".
 */
export async function mountWriter(el, { value = '', placeholder = 'Start writing. / for blocks', onChange, toolbar = true, simple = false, previews = false } = {}) {
  const lib = await load();
  const tools = h('div.pg-tools.bn-root.bn-container.bn-mantine', { 'data-color-scheme': 'light', 'data-mantine-color-scheme': 'light' });
  const mount = h('div.doc-editor');
  el.classList.add('writer');
  el.classList.toggle('is-simple', simple);
  el.replaceChildren(...(toolbar ? [tools] : []), mount);

  const urls = new Map(); // Drive file id -> object URL
  const resolve = async url => {
    const id = driveIdOf(url);
    if (!id) return url;
    if (!urls.has(id)) urls.set(id, drive.readBlob(id).then(b => URL.createObjectURL(b)));
    return urls.get(id);
  };
  const upload = async file => {
    if (file.size > MAX_IMAGE) { toast('That picture is over 15 MB.'); throw new Error('too big'); }
    return driveUrl((await drive.createBlob(file.name || 'image', file)).id);
  };

  let editor = null, md = value, seen = '', links = null;
  const edited = () => {
    const now = JSON.stringify(editor.document);
    if (now === seen) return; // only a difference from what was loaded counts as an edit
    seen = now; md = lib.toMarkdown(forMarkdown(editor.document)); links?.update(md); onChange?.(md);
  };
  const initial = value.trim() ? panelsIn(lib.parse(value)) : undefined;
  const box = lib.mount(mount, { initial: initial?.length ? initial : undefined, barHost: tools, icons: toolbarIcons(), pickTable, pickColor, upload, resolve, placeholder, onChange: () => { if (editor) edited(); } });
  const made = await box.ready;
  seen = JSON.stringify(made.document); editor = made;
  if (previews) links = mountPreviews(mount, md);
  const inline = mountLinks(mount, made);

  return {
    get value() { return md; },
    focus() { editor.focus(); },
    destroy() {
      links?.destroy(); inline.destroy();
      try { box.destroy(); } catch { /* already gone */ }
      for (const u of urls.values()) u.then(x => URL.revokeObjectURL(x)).catch(() => {});
    },
  };
}
