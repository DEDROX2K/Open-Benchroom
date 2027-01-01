// The website moves and sounds as the app does: its copies of the sound files are the app's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

for (const name of ['sound', 'bleeps', 'tunes', 'haptics']) {
  test(`site/kit/${name}.js is the app's`, () => {
    assert.equal(read(`site/kit/${name}.js`).replace('./vendor-tonette/', './vendor/tonette/'), read(`web/${name}.js`));
  });
}
