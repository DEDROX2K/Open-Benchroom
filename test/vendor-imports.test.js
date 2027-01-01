// A vendored file that imports one that was not copied only fails when it loads in the browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

for (const dir of ['web/vendor/tonette', 'site/kit/vendor-tonette']) {
  test(`every import in ${dir} has its file`, () => {
    const missing = [];
    for (const f of fs.readdirSync(path.join(ROOT, dir)).filter(f => f.endsWith('.js'))) {
      const code = fs.readFileSync(path.join(ROOT, dir, f), 'utf8');
      for (const m of code.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
        if (!fs.existsSync(path.join(ROOT, dir, m[1]))) missing.push(`${f} -> ${m[1]}`);
      }
    }
    assert.deepEqual(missing, []);
  });
}
