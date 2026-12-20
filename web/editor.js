// The same Markdown editor the documents use (Milkdown / Crepe, vendored in web/vendor/milkdown), for notes inside other
// screens: live preview as you type, a toolbar on selection, "/" for blocks, lists, checkboxes, tables, code.
// The value in and out is Markdown text. The library is only downloaded the first time an editor opens.
import { mountPreviews } from './linkpreview.js';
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
/** One short selection toolbar everywhere: Bold, Italic, Strikethrough, Link. Same glyphs as the Board's text toolbar. Pass the builder from Crepe's buildToolbar. */
export function simplifyToolbar(b) {
  try {
    const groups = b.build?.() || [];
    const glyph = { bold: '<span class="tb-g tb-bold">B</span>', italic: '<span class="tb-g tb-italic">I</span>', strike: '<span class="tb-g tb-strike">S</span>' };
    const kept = [];
    for (const g of groups) {
      g.items = g.items.filter(i => /bold|italic|strike|link/i.test(i.key));
      for (const i of g.items) { const k = /bold/i.test(i.key) ? 'bold' : /italic/i.test(i.key) ? 'italic' : /strike/i.test(i.key) ? 'strike' : null; if (k) i.icon = glyph[k]; }
      if (g.items.length) kept.push(g);
    }
    if (kept.length) { b.clear(); const flat = b.addGroup('text', 'Text'); for (const g of kept) for (const i of g.items) flat.addItem(i.key, i); }
  } catch { /* a different Crepe: leave its toolbar alone */ }
}

export async function mountEditor(el, { value = '', placeholder = 'Write something…', onChange, previews = false } = {}) {
  const lp = previews ? mountPreviews(el, value) : null;
  const { Crepe } = await loadEditorLib();
  const F = Crepe.Feature || {};
  let md = value;
  const crepe = new Crepe({
    root: el,
    defaultValue: value,
    features: Object.fromEntries([F.Latex, F.TopBar, F.AI, F.ImageBlock].filter(Boolean).map(f => [f, false])),
    featureConfigs: { ...(F.Placeholder ? { [F.Placeholder]: { text: placeholder, mode: 'doc' } } : {}), ...(F.Toolbar ? { [F.Toolbar]: { buildToolbar: simplifyToolbar } } : {}) },
  });
  crepe.on(l => l.markdownUpdated((_ctx, m) => { if (m !== md) { md = m; lp?.update(m); onChange?.(m); } }));
  await crepe.create();
  return {
    get value() { return md; },
    focus() { el.querySelector('.ProseMirror')?.focus(); },
    destroy() { lp?.destroy(); try { crepe.destroy(); } catch { /* already gone */ } },
  };
}
