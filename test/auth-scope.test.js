// Sign-in asks Google for Drive and nothing else: with a second scope, Google shows Drive as a box people leave unticked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const code = fs.readFileSync(new URL('../web/auth.js', import.meta.url), 'utf8');

test('the only permission asked for is the app’s own Drive folder', () => {
  assert.deepEqual([...new Set(code.match(/https:\/\/www\.googleapis\.com\/auth\/[\w.]+/g))], ['https://www.googleapis.com/auth/drive.appdata']);
  assert.match(code, /scope: DRIVE,/);
});
