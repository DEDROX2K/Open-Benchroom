// M1 check screen (#/drive-check; also the home screen on the web until M2 replaces it): shows who is signed in
// and runs one round trip against Drive: create a file, read it back, list it, rename it, delete it.
import { h } from './ui.js';
import * as auth from './auth.js';
import * as drive from './drive.js';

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
  const out = h('button.btn', { on: { click: () => auth.signOut() } }, 'Sign out');
  root.append(h('div.screen', h('div.settings', h('h1', 'Signed in'),
    h('p', me ? `${me.name}${me.email ? ` (${me.email})` : ''}` : 'Signed in with Google.'),
    h('div.row', run, out), log)));
}
