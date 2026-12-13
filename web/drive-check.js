// M1 check screen (#/drive-check; also the home screen on the web until M2 replaces it): shows who is signed in
// and runs one round trip against Drive: create a file, read it back, list it, rename it, delete it.
import { h } from './ui.js';
import * as auth from './auth.js';
import * as drive from './drive.js';
import { scaffold, fileName } from './files.js';

export async function renderDriveCheck(root, host) {
  const me = auth.getProfile();
  const log = h('pre.json', { style: { whiteSpace: 'pre-wrap', minHeight: '120px' } }, 'Press “Run Drive check”.');
  const say = line => { log.textContent += `${log.dataset.started ? '\n' : ''}${line}`; log.dataset.started = '1'; };
  const run = h('button.btn.primary', { on: { click: async () => {
    run.disabled = true; log.textContent = ''; delete log.dataset.started;
    let id;
    try {
      const f = await drive.createFile(`drive-check-${Date.now()}.page`, { kind: 'airpaste-page', version: 1, title: 'Drive check', blocks: [] });
      id = f.id; say(`created   ${f.name}  (${id})`);
      const back = await drive.readFile(id); say(`read back ${JSON.stringify(back)}`);
      await drive.writeFile(id, { ...back, title: 'Drive check, edited' });
      say(`rewrote   ${(await drive.readFile(id)).title}`);
      await drive.renameFile(id, f.name.replace('.page', '-renamed.page'));
      const all = await drive.listFiles(); say(`listed    ${all.length} file(s) in the app folder: ${all.map(x => x.name).join(', ')}`);
      await drive.deleteFile(id); id = null; say('deleted   the check file');
      say('\nDrive works.');
    } catch (e) {
      say(`\nFailed: ${e.message}`);
      if (id) await drive.deleteFile(id).catch(() => {});
    } finally { run.disabled = false; }
  } } }, 'Run Drive check');
  // Full check: every file type goes through create, edit, rename, list, read back and delete, plus an image blob.
  const full = h('button.btn', { on: { click: async () => {
    full.disabled = run.disabled = true; log.textContent = ''; delete log.dataset.started;
    const made = []; let bad = 0;
    const step = async (label, fn) => { try { const r = await fn(); say(`ok    ${label}`); return r; } catch (e) { bad++; say(`FAIL  ${label}: ${e.message}`); return null; } };
    try {
      const md = await step('document (.md): create', () => drive.createText(`check doc ${Date.now()}.md`, '# Hello\n\nfirst'));
      if (md) {
        made.push(md.id);
        await step('document: read back', async () => { if (!(await drive.readText(md.id)).includes('first')) throw new Error('text missing'); });
        await step('document: write', () => drive.writeText(md.id, '# Hello\n\nsecond'));
        await step('document: edit persisted', async () => { if (!(await drive.readText(md.id)).includes('second')) throw new Error('edit missing'); });
      }
      for (const kind of ['canvas', 'workbench']) {
        const title = `check ${kind} ${Date.now()}`;
        const f = await step(`${kind}: create`, () => drive.createFile(fileName(title, kind), scaffold(kind, title)));
        if (!f) continue; made.push(f.id);
        const doc = await step(`${kind}: read back`, () => drive.readFile(f.id));
        if (doc) {
          doc.__edited = true;
          await step(`${kind}: write`, () => drive.writeFile(f.id, doc));
          await step(`${kind}: edit persisted`, async () => { if (!(await drive.readFile(f.id)).__edited) throw new Error('edit missing'); });
        }
        await step(`${kind}: rename`, async () => { await drive.renameFile(f.id, fileName(title + ' renamed', kind)); const g = await drive.getFile(f.id); if (g.name !== fileName(title + ' renamed', kind)) throw new Error('name is ' + g.name); });
        await step(`${kind}: listed`, async () => { if (!(await drive.listFiles()).some(x => x.id === f.id)) throw new Error('not in the list'); });
      }
      const img = await step('image: upload', () => drive.createBlob(`check-${Date.now()}.png`, new Blob([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' })));
      if (img) { made.push(img.id); await step('image: read back', async () => { const b = await drive.readBlob(img.id); if (!b?.size) throw new Error('empty'); }); }
    } finally {
      for (const id of made) await step('cleanup: delete', () => drive.deleteFile(id));
      say(bad ? `\n${bad} step(s) failed.` : '\nEverything works.');
      full.disabled = run.disabled = false;
    }
  } } }, 'Run full check');
  const out = h('button.btn', { on: { click: () => auth.signOut() } }, 'Sign out');
  root.append(h('div.screen', h('div.settings', h('h1', 'Signed in'),
    h('p', me ? `${me.name}${me.email ? ` (${me.email})` : ''}` : 'Signed in with Google.'),
    h('div.row', run, full, out), log)));
}
