// Builds web/vendor/blocknote/ (the trial editor at /trial.html) from BlockNote (MPL-2.0) and scripts/blocknote-entry.js.
// It installs the packages and esbuild in a throw-away folder, bundles ONE ES module and ONE stylesheet, and copies the
// licences to docs/third-party/blocknote/. Nothing is added to package.json. Run again to upgrade: node scripts/vendor-blocknote.js
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'benchroom-blocknote-'));
const run = cmd => execSync(cmd, { cwd: TMP, stdio: 'inherit', shell: true });

fs.writeFileSync(path.join(TMP, 'package.json'), JSON.stringify({ name: 'blocknote-vendor', private: true, type: 'module' }));
run('npm install --no-audit --no-fund @blocknote/core@0.58 @blocknote/react@0.58 @blocknote/mantine@0.58 @blocknote/code-block@0.58 react react-dom esbuild');
fs.cpSync(path.join(ROOT, 'scripts', 'blocknote-entry.js'), path.join(TMP, 'entry.js'));
for (const part of ['code', 'marks', 'tabs']) fs.cpSync(path.join(ROOT, 'scripts', `blocknote-${part}.js`), path.join(TMP, `blocknote-${part}.js`));
fs.writeFileSync(path.join(TMP, 'entry.css'), "@import '@blocknote/core/style.css';\n@import '@blocknote/mantine/style.css';\n");

const out = path.join(ROOT, 'web', 'vendor', 'blocknote');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
// The emoji picker is switched off, so its word lists (about 4 MB, one per language) are left out of the build.
fs.writeFileSync(path.join(TMP, 'build.mjs'), `
import { build } from 'esbuild';
import fs from 'node:fs';
const noEmojiWords = { name: 'no-emoji-words', setup(b) { b.onLoad({ filter: /@blocknote.core.dist.[^\\\\/]+[.]js$/ }, a => {
  const src = fs.readFileSync(a.path, 'utf8');
  return { contents: src.startsWith('// src/emoji-data/') ? 'export default "";' : src, loader: 'js' };
}); } };
await build({ entryPoints: ['entry.js'], bundle: true, format: 'esm', minify: true, target: 'es2022', legalComments: 'none',
  define: { 'process.env.NODE_ENV': '"production"' }, plugins: [noEmojiWords], outfile: process.argv[2] });
`);
run(`node build.mjs "${path.join(out, 'blocknote.js')}"`);
run(`npx esbuild entry.css --bundle --minify --loader:.woff2=file --loader:.woff=file --loader:.ttf=file --loader:.svg=dataurl --outfile="${path.join(out, 'blocknote.css')}"`);

run(`node "${path.join(ROOT, 'scripts', 'trim-css.js')}"`);

const dest = path.join(ROOT, 'docs', 'third-party', 'blocknote');
fs.mkdirSync(dest, { recursive: true });
const ver = name => JSON.parse(fs.readFileSync(path.join(TMP, 'node_modules', name, 'package.json'), 'utf8')).version;
for (const name of ['@blocknote/core', '@mantine/core', 'react']) {
  for (const f of ['LICENSE', 'LICENSE.txt', 'LICENSE.md']) {
    const from = path.join(TMP, 'node_modules', name, f);
    if (fs.existsSync(from)) fs.cpSync(from, path.join(dest, `${name.replace(/[@/]/g, '')}-${f}`));
  }
}
fs.writeFileSync(path.join(dest, 'README.md'), `# BlockNote ${ver('@blocknote/core')}\n\nMPL-2.0 (https://github.com/TypeCellOS/BlockNote), with Mantine ${ver('@mantine/core')} and React ${ver('react')} (both MIT), Shiki for code colouring (MIT), and their own dependencies.\nBundled with esbuild by scripts/vendor-blocknote.js into web/vendor/blocknote/. A vendored build: package.json is unchanged.\nNone of the \`@blocknote/xl-*\` packages (GPL-3.0 or commercial) are included.\n`);
fs.rmSync(TMP, { recursive: true, force: true });
console.log('written to web/vendor/blocknote/');
