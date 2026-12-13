// Builds web/vendor/milkdown/ (the Markdown editor for the Document screen) from Milkdown's Crepe editor (MIT).
// It installs @milkdown/crepe and esbuild in a throw-away folder, bundles ONE ES module and ONE stylesheet, and
// copies the licences to docs/third-party/milkdown/. Nothing is added to package.json and nothing here runs at
// runtime: the app only loads the committed output. Run again to upgrade:  node scripts/vendor-milkdown.js
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'benchroom-milkdown-'));
const run = (cmd, cwd = TMP) => execSync(cmd, { cwd, stdio: 'inherit', shell: true });

fs.writeFileSync(path.join(TMP, 'package.json'), JSON.stringify({ name: 'milkdown-vendor', private: true, type: 'module' }));
run('npm install --no-audit --no-fund @milkdown/crepe esbuild');

// The only API the app uses. `Crepe` is the whole editor; its theme CSS is bundled separately below.
fs.writeFileSync(path.join(TMP, 'entry.js'), "export { Crepe } from '@milkdown/crepe';\nexport { editorViewCtx, parserCtx } from '@milkdown/kit/core';\n");
fs.writeFileSync(path.join(TMP, 'entry.css'), "@import '@milkdown/crepe/theme/common/style.css';\n@import '@milkdown/crepe/theme/frame.css';\n");

const out = path.join(ROOT, 'web', 'vendor', 'milkdown');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
run(`npx esbuild entry.js --bundle --format=esm --minify --target=es2022 --outfile="${path.join(out, 'milkdown.js')}"`);
run(`npx esbuild entry.css --bundle --minify --loader:.woff2=file --loader:.woff=file --loader:.ttf=file --loader:.svg=dataurl --outfile="${path.join(out, 'milkdown.css')}"`);

// KaTeX ships each font as woff2 + woff + ttf; every browser the app targets reads woff2, so drop the other two.
for (const f of fs.readdirSync(out)) if (/\.(woff|ttf)$/.test(f)) fs.rmSync(path.join(out, f));
const cssFile = path.join(out, 'milkdown.css');
fs.writeFileSync(cssFile, fs.readFileSync(cssFile, 'utf8').replace(/,url\("[^"]+\.(?:woff|ttf)"\) format\("(?:woff|truetype)"\)/g, ''));

const ver = JSON.parse(fs.readFileSync(path.join(TMP, 'node_modules', '@milkdown', 'crepe', 'package.json'), 'utf8')).version;
const dest = path.join(ROOT, 'docs', 'third-party', 'milkdown');
fs.mkdirSync(dest, { recursive: true });
const lic = path.join(TMP, 'node_modules', '@milkdown', 'crepe', 'LICENSE');
if (fs.existsSync(lic)) fs.cpSync(lic, path.join(dest, 'LICENSE'));
fs.writeFileSync(path.join(dest, 'README.md'), `# Milkdown (Crepe) ${ver}\n\nMIT licensed (https://github.com/Milkdown/milkdown). Bundled with esbuild by scripts/vendor-milkdown.js into web/vendor/milkdown/.\nIt is a vendored build, not a dependency: package.json is unchanged.\n`);
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`Milkdown Crepe ${ver} written to web/vendor/milkdown/`);
