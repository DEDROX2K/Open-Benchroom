// `:has()` rules that restyle everything on a hover stay out (see scripts/trim-css.js).
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { costly } from '../scripts/trim-css.js';

test('no :has rule looks at neighbours or targets any element', () => {
  const files = fs.readdirSync('web', { recursive: true }).map(f => f.replace(/\\/g, '/')).filter(f => f.endsWith('.css') && f !== 'workbench.css'); // the task list's own shadow root
  const found = [];
  for (const f of files) {
    const css = fs.readFileSync(`web/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, sel] of css.matchAll(/([^{}]+)\{[^{}]*\}/g)) if (costly(sel.trim())) found.push(`${f}: ${sel.trim().slice(0, 120)}`);
  }
  assert.deepStrictEqual(found, []);
});
