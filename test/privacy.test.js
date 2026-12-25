// The privacy page is served twice (the website, and the app's own domain): the words must not drift apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const words = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8').match(/<main>[\s\S]*?<\/main>/)[0]
  .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('the app and the website say the same about privacy', () => {
  assert.equal(words('web/privacy.html'), words('site/privacy.html'));
});
