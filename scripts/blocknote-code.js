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

function controls(block, editor) {
  const bar = el('div', { className: 'bk-code-bar', contentEditable: 'false' });
  const current = LANGUAGES[block.props.language] || block.props.language;
  const pick = el('button', { type: 'button', textContent: `${current} ▾`, title: 'Choose the language' });
  const copy = el('button', { type: 'button', textContent: 'Copy' });
  const list = el('div', { className: 'bk-menu bk-code-list', hidden: true });
  for (const [id, name] of Object.entries(LANGUAGES)) {
    const item = el('button', { type: 'button', textContent: name });
    item.onclick = () => { list.hidden = true; editor.updateBlock(block.id, { props: { language: id } }); };
    list.append(item);
  }
  pick.onclick = () => {
    list.hidden = !list.hidden;
    if (!list.hidden) addEventListener('pointerdown', function away(e) { if (!bar.contains(e.target)) { list.hidden = true; removeEventListener('pointerdown', away, true); } }, true);
  };
  copy.onclick = async () => {
    const code = bar.parentElement?.querySelector('code')?.textContent || '';
    try { await navigator.clipboard.writeText(code); copy.textContent = 'Copied'; } catch { copy.textContent = 'Could not copy'; }
    setTimeout(() => { copy.textContent = 'Copy'; }, 1500);
  };
  bar.append(pick, copy, list);
  return bar;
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
        const dom = el('div', { className: 'bk-code' });
        dom.append(controls(block, editor), out.dom);
        return { ...out, dom, ignoreMutation: m => !out.contentDOM.contains(m.target) };
      },
    },
  };
}
