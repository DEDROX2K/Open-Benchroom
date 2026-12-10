import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createApp, listen, startServices, stopApp } from '../server/index.js';
import { validateManifest } from '../server/core/modules.js';
import { tmpDir, rm } from './helpers/util.js';

const good = (id, extra = {}) => ({ id, name: id, version: '0.1.0', requires: [], hooks: {}, events: { emits: [], listens: [] }, entry: 'index.js', ...extra });

function writeModule(dir, id, manifest, code = 'export function init() {}') {
  fs.mkdirSync(path.join(dir, id), { recursive: true });
  fs.writeFileSync(path.join(dir, id, 'manifest.json'), typeof manifest === 'string' ? manifest : JSON.stringify(manifest));
  if (code !== null) fs.writeFileSync(path.join(dir, id, 'index.js'), code);
}

test('the loader skips a broken manifest, shows the error, and the app still starts', async () => {
  const vault = tmpDir(), mods = tmpDir('mods');
  writeModule(mods, 'fine', good('fine'));
  writeModule(mods, 'broken-json', '{ "id": "broken-json", ');
  writeModule(mods, 'bad-fields', good('bad-fields', { version: 'one', hooks: { onExplode: 'x' } }));
  writeModule(mods, 'throws', good('throws'), 'export function init() { throw new Error("boom in init"); }');
  writeModule(mods, 'needs-throws', good('needs-throws', { requires: ['throws'] }));
  writeModule(mods, 'needs-missing', good('needs-missing', { requires: ['nope'] }));
  writeModule(mods, 'needs-core', good('needs-core', { requires: ['canvas', 'pipeline'] }));
  const app = await createApp({ vaultPath: vault, modulesDir: mods, desktop: false, quiet: true });
  try {
    await listen(app, 0);
    await startServices(app, { backups: false });
    const list = await (await fetch(`http://127.0.0.1:${app.port}/api/modules`)).json();
    const by = Object.fromEntries(list.map(m => [m.id, m]));
    assert.equal(by.fine.state, 'running');
    assert.equal(by['needs-core'].state, 'running', 'core modules always count as present');
    assert.equal(by['broken-json'].state, 'error');
    assert.match(by['broken-json'].error, /can’t be read/);
    assert.equal(by['bad-fields'].state, 'error');
    assert.match(by['bad-fields'].error, /version/);
    assert.match(by['bad-fields'].error, /unknown hook "onExplode"/);
    assert.equal(by.throws.state, 'error');
    assert.match(by.throws.error, /boom in init/);
    assert.equal(by['needs-throws'].state, 'disabled');
    assert.match(by['needs-throws'].reason, /requires "throws"/);
    assert.equal(by['needs-missing'].state, 'disabled');
    assert.match(by['needs-missing'].reason, /isn’t installed/);
    const home = await fetch(`http://127.0.0.1:${app.port}/`);
    assert.equal(home.status, 200, 'the app still serves the UI');
  } finally { await stopApp(app); rm(vault); rm(mods); }
});

test('turning a module off disables the modules that need it', async () => {
  const vault = tmpDir(), mods = tmpDir('mods');
  writeModule(mods, 'base', good('base'));
  writeModule(mods, 'top', good('top', { requires: ['base'] }));
  const app = await createApp({ vaultPath: vault, modulesDir: mods, desktop: false, quiet: true });
  try {
    await app.modules.loadAll();
    const list = await app.modules.setEnabled('base', false);
    const by = Object.fromEntries(list.map(m => [m.id, m]));
    assert.equal(by.base.state, 'disabled');
    assert.equal(by.top.state, 'disabled');
    assert.match(by.top.reason, /requires "base", which is off/);
    assert.deepEqual(app.vault.settings.modules.disabled, ['base']);
    const again = await app.modules.setEnabled('base', true);
    assert.ok(again.every(m => m.state === 'running'));
  } finally { await app.modules.stopAll(); rm(vault); rm(mods); }
});

test('a module may only touch the vault paths it declares', async () => {
  const vault = tmpDir(), mods = tmpDir('mods');
  writeModule(mods, 'writer', good('writer', { vaultPaths: ['daily'] }), `
    export async function init(api) {
      await api.storage.writeText('daily/x.md', 'ok');
      try { await api.storage.writeText('canvas/evil.canvas', 'no'); } catch (e) { globalThis.__denied = e.message; }
    }`);
  const app = await createApp({ vaultPath: vault, modulesDir: mods, desktop: false, quiet: true });
  try {
    await app.modules.loadAll();
    assert.equal(fs.readFileSync(path.join(vault, 'daily', 'x.md'), 'utf8'), 'ok');
    assert.match(globalThis.__denied, /didn’t declare the vault path/);
    assert.ok(!fs.existsSync(path.join(vault, 'canvas', 'evil.canvas')));
  } finally { await app.modules.stopAll(); rm(vault); rm(mods); }
});

test('the built-in modules load cleanly', async () => {
  const vault = tmpDir();
  const app = await createApp({ vaultPath: vault, desktop: false, quiet: true });
  try {
    const list = await app.modules.loadAll();
    for (const m of list) assert.equal(m.state, 'running', `${m.id}: ${m.error || m.reason}`);
    assert.ok(list.some(m => m.id === 'journal') && list.some(m => m.id === 'quick-chat') && list.some(m => m.id === 'inspector'));
  } finally { await app.modules.stopAll(); rm(vault); }
});

test('manifest validation', () => {
  assert.deepEqual(validateManifest(good('ok-mod'), 'ok-mod'), []);
  assert.ok(validateManifest(good('ok-mod'), 'other').some(e => /folder/.test(e)));
  assert.ok(validateManifest({ ...good('x'), entry: null }).some(e => /needs an entry/.test(e)));
  assert.ok(validateManifest({ ...good('x'), nodeTypes: ['banana'] }).some(e => /unknown node type/.test(e)));
});
