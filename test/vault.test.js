import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Vault, VAULT_DIRS, DEFAULT_SETTINGS, atomicWrite, backupVault, pruneBackups } from '../server/core/vault.js';
import { Logger } from '../server/core/logger.js';
import { tmpDir, rm } from './helpers/util.js';

const here = path.dirname(fileURLToPath(import.meta.url));

test('first run creates the vault folders and default settings', async () => {
  const root = path.join(tmpDir(), 'Benchroom');
  try {
    const v = await new Vault(root).init();
    for (const d of VAULT_DIRS) assert.ok(fs.statSync(path.join(root, d)).isDirectory(), `missing ${d}`);
    const s = JSON.parse(fs.readFileSync(path.join(root, 'settings.json'), 'utf8'));
    assert.equal(s.vaultPath, root);
    assert.deepEqual(s.retry, DEFAULT_SETTINGS.retry);
    assert.equal(s.contextTokenLimit, null, 'the context limit is never guessed');
    assert.equal(s.lmStudio.baseUrl, 'http://127.0.0.1:1234');
    assert.equal(v.settings.theme, 'light');
  } finally { rm(path.dirname(root)); }
});

test('settings keep keys the app does not know, and saved values win', async () => {
  const root = tmpDir();
  try {
    fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify({ futureThing: { a: 1 }, logs: { retentionDays: 7 } }));
    const v = await new Vault(root).init();
    assert.deepEqual(v.settings.futureThing, { a: 1 });
    assert.equal(v.settings.logs.retentionDays, 7);
    await v.saveSettings({ lmStudio: { maxConcurrent: 2 } });
    const s = JSON.parse(fs.readFileSync(path.join(root, 'settings.json'), 'utf8'));
    assert.equal(s.lmStudio.maxConcurrent, 2);
    assert.equal(s.lmStudio.baseUrl, 'http://127.0.0.1:1234');
    assert.deepEqual(s.futureThing, { a: 1 });
  } finally { rm(root); }
});

test('the vault refuses paths outside itself', async () => {
  const root = tmpDir();
  try {
    const v = await new Vault(root).init();
    assert.throws(() => v.path('..', 'elsewhere.txt'), /escapes the vault/);
  } finally { rm(root); }
});

test('a crash between the .tmp write and the rename leaves the previous file intact', async () => {
  const root = tmpDir();
  try {
    const file = path.join(root, 'canvas', 'a.canvas');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await atomicWrite(file, '{"version":"old"}');
    const child = spawn(process.execPath, [path.join(here, 'helpers', 'crash-writer.js'), file, '{"version":"new"}'], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((resolve, reject) => {
      child.stdout.on('data', d => { if (String(d).includes('READY')) resolve(); });
      child.on('exit', code => reject(new Error(`child exited early (${code})`)));
    });
    assert.equal(fs.readFileSync(file + '.tmp', 'utf8'), '{"version":"new"}', 'the new content is in the .tmp file');
    child.kill('SIGKILL');
    await new Promise(r => child.on('exit', r));
    assert.equal(fs.readFileSync(file, 'utf8'), '{"version":"old"}', 'the target still has the old content');
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { version: 'old' });
    await new Vault(root).init(); // startup cleans up the leftover .tmp
    assert.ok(!fs.existsSync(file + '.tmp'));
  } finally { rm(root); }
});

test('backup creates backups/YYYY-MM-DD.zip and deletes the 15th-oldest', async () => {
  const root = tmpDir();
  try {
    const v = await new Vault(root).init();
    fs.writeFileSync(path.join(root, 'daily', '2026-12-10.md'), 'hello');
    // 14 older backups already there
    for (let d = 1; d <= 14; d++) fs.writeFileSync(path.join(root, 'backups', `2026-11-${String(d).padStart(2, '0')}.zip`), 'old');
    const r = await backupVault(v, { now: new Date('2026-12-10T12:00:00'), keep: 14 });
    assert.ok(r.created);
    assert.equal(path.basename(r.file), '2026-12-10.zip');
    const zip = fs.readFileSync(r.file);
    assert.equal(zip.subarray(0, 2).toString(), 'PK', 'it is a zip file');
    assert.deepEqual(r.removed, ['2026-11-01.zip']);
    const left = fs.readdirSync(path.join(root, 'backups')).filter(n => n.endsWith('.zip')).sort();
    assert.equal(left.length, 14);
    assert.equal(left[0], '2026-11-02.zip');
    assert.equal(left.at(-1), '2026-12-10.zip');
    // A second backup the same day doesn't make another file.
    const again = await backupVault(v, { now: new Date('2026-12-10T18:00:00'), keep: 14 });
    assert.equal(again.created, false);
  } finally { rm(root); }
});

test('pruneBackups keeps the newest N', async () => {
  const dir = tmpDir();
  try {
    for (const n of ['2026-01-03.zip', '2026-01-01.zip', '2026-01-02.zip', 'notes.txt']) fs.writeFileSync(path.join(dir, n), 'x');
    assert.deepEqual(await pruneBackups(dir, 2), ['2026-01-01.zip']);
    assert.ok(fs.existsSync(path.join(dir, 'notes.txt')));
  } finally { rm(dir); }
});

test('logs older than the retention period are removed', async () => {
  const root = tmpDir();
  try {
    const v = await new Vault(root).init();
    const logger = new Logger(v);
    for (const d of ['2026-10-01', '2026-12-01']) fs.mkdirSync(path.join(root, 'logs', d), { recursive: true });
    fs.mkdirSync(path.join(root, 'private', 'logs', '2026-09-01'), { recursive: true });
    const removed = await logger.prune(30, new Date('2026-12-10T12:00:00'));
    assert.deepEqual(removed.sort(), ['2026-09-01', '2026-10-01']);
    assert.ok(fs.existsSync(path.join(root, 'logs', '2026-12-01')));
  } finally { rm(root); }
});
