// Copies ruido (https://ruido.ana.sh, MIT, zero dependencies: UI sounds synthesized with Web Audio) into web/vendor/ruido/
// and its licence into docs/third-party/ruido/. Nothing is added to package.json and nothing runs at install time: the app
// loads the committed files. Run again to upgrade:  node scripts/vendor-ruido.js [version]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'benchroom-ruido-'));
const version = process.argv[2] || '0.2.0';
execSync(`npm pack @anaarsonist/ruido@${version} --silent`, { cwd: TMP, stdio: 'inherit', shell: true });
const tgz = fs.readdirSync(TMP).find(f => f.endsWith('.tgz'));
execSync(`tar xzf "${tgz}"`, { cwd: TMP, shell: true });

const out = path.join(ROOT, 'web', 'vendor', 'ruido');
fs.rmSync(out, { recursive: true, force: true });
const copy = (from, to) => {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (e.isDirectory()) copy(path.join(from, e.name), path.join(to, e.name));
    else if (e.name.endsWith('.js')) fs.copyFileSync(path.join(from, e.name), path.join(to, e.name)); // no type files, no framework adapters needed
  }
};
copy(path.join(TMP, 'package', 'dist'), out);
for (const f of ['react.js', 'vue.js', 'svelte.js']) fs.rmSync(path.join(out, f), { force: true });
const lic = path.join(ROOT, 'docs', 'third-party', 'ruido');
fs.mkdirSync(lic, { recursive: true });
fs.copyFileSync(path.join(TMP, 'package', 'LICENSE'), path.join(lic, 'LICENSE'));
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`ruido ${version} -> web/vendor/ruido`);
