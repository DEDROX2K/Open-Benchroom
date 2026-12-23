// The user's rule: screens are on #EDEDEF, never pure white (see CLAUDE.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const RULES = [
  ['page.css', /--doc-bg: #EDEDEF/], ['page.css', /\.bn-editor \{ background: transparent/], ['page.css', /\.pg-top \{[^}]*background: #EDEDEF/], ['blocks.css', /\.trial-bar \{[^}]*background: #EDEDEF/], ['home.css', /\.home-page \{ background: #EDEDEF/],
  ['settings.css', /\.set-page \{ background: #EDEDEF/], ['calendar.css', /\.screen\.cal \{[^}]*background: #EDEDEF/],
  ['workbench.css', /:host, \.wb-root \{ background: #EDEDEF/], ['ds.css', /\.screen\.tk-page \{[^}]*background: #EDEDEF/], ['light.css', /--bg: #EDEDEF/], ['compass.css', /\.cm-side \{[^}]*background: #EDEDEF/],
];

test('screens keep the #EDEDEF background', () => {
  for (const [file, rule] of RULES) assert.match(fs.readFileSync(new URL('../web/' + file, import.meta.url), 'utf8'), rule, file);
});
