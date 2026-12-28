// Bringing in files made elsewhere (the left panel's Import): .workbench and .canvas files (JSON), Markdown documents and
// Monday.com sheets. Whoever shows the list of files listens for `benchroom-files`.
import { toast } from './ui.js';
import * as drive from './drive.js';
import { fileName } from './files.js';
import { readSheet, boardToWorkbench, parseUpdates, sheetKind } from './monday-import.js';

async function bringIn(chosen) {
  let ok = 0, bad = 0, lastErr = ''; const sheets = [];
  for (const f of chosen) {
    try {
      if (/\.xlsx$/i.test(f.name)) { const rows = await readSheet(f); sheets.push({ id: f.name.split('_')[0], rows, kind: sheetKind(rows) }); continue; }
      const kind = drive.kindOf(f.name); if (!kind) throw new Error('unknown type');
      const text = await f.text();
      if (kind === 'page') await drive.createText(f.name, text); else await drive.createFile(f.name, JSON.parse(text));
      ok++;
    } catch (e) { bad++; lastErr = e.message || String(e); }
  }
  for (const s of sheets.filter(x => x.kind === 'board')) {   // Monday.com boards, with the updates that belong to them
    try {
      const ups = sheets.find(x => x.kind === 'updates' && x.id === s.id);
      const wb = boardToWorkbench(s.rows, ups ? parseUpdates(ups.rows) : {});
      await drive.createFile(fileName(wb.title, 'workbench'), wb); ok++;
    } catch (e) { bad++; lastErr = e.message || String(e); }
  }
  toast(`Imported ${ok} ${ok === 1 ? 'file' : 'files'}${bad ? `, ${bad} skipped (${lastErr})` : ''}`);
  dispatchEvent(new CustomEvent('benchroom-files'));
}

/** Ask for files (from a press), then bring them in. */
export function pickImport() {
  const picker = document.createElement('input');
  Object.assign(picker, { type: 'file', multiple: true, accept: '.workbench,.canvas,.md,.json,.xlsx' });
  picker.addEventListener('change', () => bringIn([...picker.files]));
  picker.click();
}
