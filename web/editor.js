// The same Markdown editor the documents use (Milkdown / Crepe, vendored in web/vendor/milkdown), for notes inside other
// screens: live preview as you type, a toolbar on selection, "/" for blocks, lists, checkboxes, tables, code.
// The value in and out is Markdown text. The library is only downloaded the first time an editor opens.
let libP = null, sheetsP = null, headCss = null;
export const loadEditorLib = () => (libP ??= import('./vendor/milkdown/milkdown.js'));
const fetchText = url => fetch(url).then(r => r.text());

/** Constructable stylesheets for a shadow root (a shadow root doesn't see the page's styles). */
export function editorSheets() {
  return (sheetsP ??= Promise.all([fetchText('vendor/milkdown/milkdown.css'), fetchText('editor-embed.css')])
    .then(all => all.map(t => { const s = new CSSStyleSheet(); s.replaceSync(t); return s; })));
}

/** The same styles as <link>s, for editors that sit in the normal page. */
export function loadEditorCss() {
  return (headCss ??= Promise.all(['vendor/milkdown/milkdown.css', 'editor-embed.css'].map(href => new Promise(res => {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; l.onload = l.onerror = () => res(); document.head.append(l);
  }))));
}

/**
 * Put an editor into `el` (give it the class "embed-editor"). Resolves with { get value, focus(), destroy() }.
 * onChange(markdown) fires on every edit. Images, maths and the AI bar are off: notes are plain writing.
 */
export async function mountEditor(el, { value = '', placeholder = 'Write something…', onChange } = {}) {
  const { Crepe } = await loadEditorLib();
  const F = Crepe.Feature || {};
  let md = value;
  const crepe = new Crepe({
    root: el,
    defaultValue: value,
    features: Object.fromEntries([F.Latex, F.TopBar, F.AI, F.ImageBlock].filter(Boolean).map(f => [f, false])),
    featureConfigs: F.Placeholder ? { [F.Placeholder]: { text: placeholder, mode: 'doc' } } : {},
  });
  crepe.on(l => l.markdownUpdated((_ctx, m) => { if (m !== md) { md = m; onChange?.(m); } }));
  await crepe.create();
  return {
    get value() { return md; },
    focus() { el.querySelector('.ProseMirror')?.focus(); },
    destroy() { try { crepe.destroy(); } catch { /* already gone */ } },
  };
}
