// Copies the sound engine of tonette (https://tonette.maybepratik.com, MIT: interface sounds made with Web Audio, no audio
// files) into web/vendor/tonette/. Only the engine: not its React parts, its panel or its update check. Nothing is added to
// package.json and nothing runs at install time: the app loads the committed files.
// Run again to upgrade:  node scripts/vendor-tonette.js [version]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'benchroom-tonette-'));
const version = process.argv[2] || '0.1.5';
execSync(`npm pack tonette@${version} --silent --ignore-scripts`, { cwd: TMP, stdio: 'inherit', shell: true });
const tgz = fs.readdirSync(TMP).find(f => f.endsWith('.tgz'));
execSync(`tar xzf "${tgz}"`, { cwd: TMP, shell: true });
const from = path.join(TMP, 'package'), out = path.join(ROOT, 'web', 'vendor', 'tonette');

// Follow the imports from the engine, so an upgrade that renames its chunks still copies what is needed.
const vanilla = fs.readFileSync(path.join(from, 'vanilla.js'), 'utf8');
const chunk = name => vanilla.match(new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from "(\\./[^"]+)"`))[1];
const entry = chunk('listen');
const need = new Set();
const add = file => {
  if (need.has(file)) return;
  need.add(file);
  for (const m of fs.readFileSync(path.join(from, file), 'utf8').matchAll(/(?:from |import |import\()"\.\/([^"]+)"/g)) add(m[1]);
};
add(entry.slice(2));
const engine = [...need].find(f => /^var originals = /m.test(fs.readFileSync(path.join(from, f), 'utf8')));
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of need) fs.copyFileSync(path.join(from, f), path.join(out, f));
fs.writeFileSync(path.join(out, 'index.js'), `export { listen, play, claim, setSounds, setMuted, setVolume } from '${entry}';\nexport { originals as sounds } from './${engine}';\n`);
const lic = path.join(ROOT, 'docs', 'third-party', 'tonette');
fs.mkdirSync(lic, { recursive: true });
for (const f of ['LICENSE', 'THIRD-PARTY-LICENSES.txt']) fs.copyFileSync(path.join(from, f), path.join(lic, f));
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`tonette ${version} -> web/vendor/tonette (${[...need].join(', ')})`);
