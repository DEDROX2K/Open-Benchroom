// Some `:has()` rules make the browser restyle the whole page on every hover, which froze long pages for half a second
// (user, 2026-12-27). This says which, and takes them out of the vendored editor's stylesheet.
// Run alone: node scripts/trim-css.js (scripts/vendor-blocknote.js runs it too).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Is a :has rule of the costly kind: neighbours inside :has, or a target that could be any element? */
export function costly(sel) {
  if (!sel.includes(':has(')) return false;
  const split = (s, ch) => { const out = []; let d = 0, from = 0; for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') d--; else if (!d && ch.includes(c)) { out.push(s.slice(from, i)); from = i + 1; } } out.push(s.slice(from)); return out.map(x => x.trim()).filter(Boolean); };
  return split(sel, ',').some(part => {
    if (!part.includes(':has(')) return false;
    for (let i = part.indexOf(':has('); i >= 0; i = part.indexOf(':has(', i + 1)) { let d = 1, j = i + 5; for (; j < part.length && d; j++) { if (part[j] === '(') d++; if (part[j] === ')') d--; } if (/[+~](?!=)/.test(part.slice(i + 5, j - 1))) return true; }
    const last = split(part.replace(/::[\w-]+(\([^)]*\))?$/, ''), ' >+~').at(-1) || '';
    return !/^[\w.#\[]/.test(last) || last === '*';
  });
}

/** A stylesheet without them: `:is(a, b)` is written out where that is enough, the rest of the rule goes. */
export const trim = css => css.replace(/([^{}]+)\{[^{}]*\}/g, (rule, sel) => {
  if (!costly(sel.trim())) return rule;
  const plain = sel.trim().replace(/^:is\(([\s\S]*)\)$/, '$1');
  return costly(plain) ? '' : rule.replace(sel, () => plain);
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'vendor', 'blocknote', 'blocknote.css');
  fs.writeFileSync(file, trim(fs.readFileSync(file, 'utf8')));
}
