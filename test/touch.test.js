// The touch rules (CLAUDE.md, "Touch"): they are one line each and easy to lose.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = f => fs.readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8');

test('no tap box, no zoom, no pull-to-reload, and presses show', () => {
  const css = read('ds.css');
  assert.match(css, /-webkit-tap-highlight-color: transparent/);
  assert.match(css, /html \{ touch-action: pan-x pan-y; \}/);
  assert.match(css, /html, body \{ overscroll-behavior: none; \}/);
  assert.match(read('index.html'), /maximum-scale=1, user-scalable=no/);
  assert.match(read('app.js'), /import '\.\/press\.js'/);
});
