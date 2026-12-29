// `npm start`: the app, run by Benchroom.exe on Windows (scripts/brand-exe.ps1 makes it from Electron's program) so
// the taskbar and Task Manager say Benchroom. Falls back to Electron's own program when that can't be made.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let exe = createRequire(import.meta.url)('electron'); // the path of Electron's program

if (process.platform === 'win32') {
  const ours = path.join(path.dirname(exe), 'Benchroom.exe');
  const made = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'brand-exe.ps1'), '-Source', exe, '-Dest', ours], { stdio: 'inherit' });
  if (made.status !== 0) console.warn('Benchroom.exe could not be made; starting as Electron.');
  if (existsSync(ours)) exe = ours;
}

const child = spawn(exe, [ROOT, ...process.argv.slice(2)], { stdio: 'inherit' });
child.on('exit', code => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
