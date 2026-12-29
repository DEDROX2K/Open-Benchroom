// Makes the portable Windows download: dist/Benchroom-<version>-win-x64.zip. Electron's own release (the one in
// node_modules) with the app in resources/app and the program renamed. Nothing else is needed. Run: node scripts/pack-win.js
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version, description } = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
const DIST = path.join(ROOT, 'dist'), OUT = path.join(DIST, 'Benchroom'), APP = path.join(OUT, 'resources', 'app');
const ZIP = path.join(DIST, `Benchroom-${version}-win-x64.zip`);

await fs.rm(OUT, { recursive: true, force: true });
await fs.rm(ZIP, { force: true });
await fs.cp(path.join(ROOT, 'node_modules', 'electron', 'dist'), OUT, { recursive: true });
await fs.rename(path.join(OUT, 'electron.exe'), path.join(OUT, 'Benchroom.exe'));
await fs.rm(path.join(OUT, 'resources', 'default_app.asar'), { force: true });

// only what the app runs from: no tests, documents, website, sample data or anything of the builder's own
for (const item of ['electron', 'server', 'web', 'modules', 'scripts/hotkey-helper.ps1'])
  await fs.cp(path.join(ROOT, item), path.join(APP, item), { recursive: true, filter: f => !f.endsWith('.zip') });
await fs.writeFile(path.join(APP, 'package.json'), JSON.stringify({ name: 'benchroom', productName: 'Benchroom', version, description, type: 'module', main: 'electron/main.js' }, null, 2) + '\n');
// our name and icon inside the program, not Electron's
execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'brand-exe.ps1'),
  '-Source', path.join(OUT, 'Benchroom.exe'), '-Dest', path.join(OUT, 'Benchroom.exe')], { stdio: 'inherit' });
await fs.writeFile(path.join(OUT, 'README.txt'), [
  `Benchroom ${version} (early alpha)`, '',
  'Unzip the whole folder somewhere you can write to (not Program Files), then open Benchroom.exe.',
  'Windows may say it "protected your PC", because the program is not signed: More info, then Run anyway.',
  'For the AI: install LM Studio (lmstudio.ai) and open it once. Then in Benchroom, Settings > AI:',
  'press Download Gemma 4 E4B (5 GB), then Load selected model.',
  'Website: https://dedrox2k.github.io/Open-Benchroom/', '',
].join('\r\n'));

// Windows' own tar writes zips
execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-cf', ZIP, '-C', DIST, 'Benchroom'], { stdio: 'inherit' });
console.log(`${path.relative(ROOT, ZIP)}  ${((await fs.stat(ZIP)).size / 1048576).toFixed(0)} MB`);
