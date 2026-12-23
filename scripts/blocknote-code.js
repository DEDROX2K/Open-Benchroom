// Code snippets: BlockNote's code block with colouring by Shiki (MIT), for a short list of languages, and our own
// language menu (the stock one is a native select, which the app never uses).
import { createCodeBlockSpec } from '@blocknote/core/blocks';
import { SyntaxHighlightingExtension } from '@blocknote/core/extensions';
import { createHighlighterCore } from '@shikijs/core';
import { createJavaScriptRegexEngine } from '@shikijs/engine-javascript';
import light from '@shikijs/themes/github-light';
import javascript from '@shikijs/langs-precompiled/javascript';
import typescript from '@shikijs/langs-precompiled/typescript';
import python from '@shikijs/langs-precompiled/python';
import html from '@shikijs/langs-precompiled/html';
import css from '@shikijs/langs-precompiled/css';
import json from '@shikijs/langs-precompiled/json';
import shellscript from '@shikijs/langs-precompiled/shellscript';
import powershell from '@shikijs/langs-precompiled/powershell';
import sql from '@shikijs/langs-precompiled/sql';
import cpp from '@shikijs/langs-precompiled/cpp';
import csharp from '@shikijs/langs-precompiled/csharp';
import java from '@shikijs/langs-precompiled/java';
import yaml from '@shikijs/langs-precompiled/yaml';
import markdown from '@shikijs/langs-precompiled/markdown';

const LANGUAGES = { text: 'Plain text', javascript: 'JavaScript', typescript: 'TypeScript', python: 'Python', html: 'HTML', css: 'CSS', json: 'JSON', shellscript: 'Shell', powershell: 'PowerShell', sql: 'SQL', cpp: 'C++', csharp: 'C#', java: 'Java', yaml: 'YAML', markdown: 'Markdown' };

export const highlighting = () => SyntaxHighlightingExtension({
  createHighlighter: () => createHighlighterCore({ themes: [light], langs: [javascript, typescript, python, html, css, json, shellscript, powershell, sql, cpp, csharp, java, yaml, markdown], engine: createJavaScriptRegexEngine() }),
});

const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

let icons = {}; // the app's own drawings, handed over when the editor is mounted
export const codeIcons = list => { icons = list; };

// A plain grey box with line numbers. Selected (the cursor is in it, or it was pressed) it gets a small toolbar
// underneath: language, copy, duplicate, delete.
function frame(block, editor, content) {
  const dom = el('div', { className: 'bk-code' });
  const numbers = el('div', { className: 'bk-code-nums', contentEditable: 'false' });
  const tools = el('div', { className: 'bk-code-tools', contentEditable: 'false', hidden: true });
  const list = el('div', { className: 'bk-menu bk-code-list', hidden: true });
  const current = LANGUAGES[block.props.language] || block.props.language;
  const button = (label, run, icon) => {
    const b = el('button', { type: 'button' });
    if (icon && icons[icon]) { b.innerHTML = icons[icon]; b.title = label; b.setAttribute('aria-label', label); } else b.textContent = label;
    b.onclick = () => run(b);
    return b;
  };
  for (const [id, name] of Object.entries(LANGUAGES)) list.append(button(name, () => { list.hidden = true; editor.updateBlock(block.id, { props: { language: id } }); }));
  const code = () => content.querySelector('code')?.textContent ?? content.textContent ?? '';
  tools.append(
    button(`${current} ▾`, () => { list.hidden = !list.hidden; }),
    button('Copy', async b => {
      const was = b.innerHTML;
      try { await navigator.clipboard.writeText(code()); b.textContent = 'Copied'; } catch { b.textContent = 'Could not copy'; }
      setTimeout(() => { b.innerHTML = was; }, 1500);
    }),
    button('Duplicate', () => editor.insertBlocks([{ type: 'codeBlock', props: block.props, content: code() }], block.id, 'after'), 'copy'),
    button('Delete', () => editor.removeBlocks([block.id]), 'trash'),
    list);
  tools.onmousedown = e => e.preventDefault(); // the cursor stays in the code
  dom.append(numbers, content, tools);

  const count = () => { numbers.textContent = Array.from({ length: code().split('\n').length }, (_, i) => i + 1).join('\n'); };
  const watch = new MutationObserver(count);
  watch.observe(content, { childList: true, characterData: true, subtree: true });
  count();

  let left = false; // pressed elsewhere: a cursor put back in here by that press doesn't select the box again
  const show = on => { tools.hidden = !on; if (!on) list.hidden = true; };
  const moved = () => { const at = document.getSelection()?.anchorNode; show(!left && !!at && content.contains(at)); };
  const pressed = e => { left = !dom.contains(e.target); show(!left); };
  const typed = () => { left = false; };
  const events = [['selectionchange', moved], ['pointerdown', pressed], ['keydown', typed]];
  for (const [name, fn] of events) document.addEventListener(name, fn, true);
  const stop = () => { watch.disconnect(); for (const [name, fn] of events) document.removeEventListener(name, fn, true); };
  return { dom, stop };
}

export function codeBlock() {
  const base = createCodeBlockSpec({ defaultLanguage: 'javascript' });
  return {
    ...base,
    config: base.config,
    implementation: {
      ...base.implementation,
      meta: { ...base.implementation.meta, highlight: block => block.props.language },
      render(block, editor) {
        const out = base.implementation.render.call(this, block, editor);
        const { dom, stop } = frame(block, editor, out.dom);
        return { ...out, dom, ignoreMutation: m => !out.contentDOM.contains(m.target), destroy: () => { stop(); out.destroy?.(); } };
      },
    },
  };
}
