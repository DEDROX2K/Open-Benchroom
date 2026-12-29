// The ⋯ menu of a file (page, board or tasks): the same button in the same corner, sections in the same order.
// Each screen hands in its own items; "This file" (favourite, duplicate, download, print, delete) is built here.
import { play } from './sound.js';
import { h, icon, menu, toast } from './ui.js';
import { confirmDialog } from './dialog.js';
import { calculatorOpen, toggleCalculator } from './calculator.js';
import * as drive from './drive.js';

export const dotsButton = open => h('button.icon-btn', { type: 'button', title: 'Page menu', 'aria-label': 'Page menu', 'aria-haspopup': 'menu', html: icon('more', 20), on: { click: e => open(e.currentTarget) } });

export function openFileMenu(anchor, items) {
  const calc = { label: `Calculator${calculatorOpen() ? '  ✓' : ''}`, icon: 'calculator', run: toggleCalculator };
  const list = menu(anchor, [calc, '-', ...items.filter(Boolean)]);
  list?.classList.add('pg-menu');
  return list;
}

/**
 * opts: { host, kind: 'page' | 'canvas' | 'workbench', fileId, meta (the Drive file, when there is one), title(),
 *   duplicate() -> the new file, download: { label, run }, print, extra: [items], stop() before deleting, resume() if
 *   that failed, deleted() once it is gone }
 */
export function fileItems({ host, kind, fileId, meta, title, duplicate, download, print: printable, extra = [], stop, resume, deleted }) {
  const fav = !!meta && drive.isFavourite(meta);
  const star = async () => {
    try { await drive.setFavourite(fileId, !fav); meta.appProperties = { ...meta.appProperties, fav: fav ? null : '1' }; toast(fav ? 'Removed from favourites' : 'Added to favourites'); }
    catch (e) { toast(`Couldn’t do that: ${e.message}`); }
  };
  const copy = async () => {
    try { const f = await duplicate(); host.navigate(`#/${kind}/${encodeURIComponent(f.id)}`); }
    catch (e) { toast(`Couldn’t duplicate: ${e.message}`); }
  };
  const remove = async () => {
    if (!await confirmDialog({ title: `Delete “${title()}”?`, message: 'It is removed from your Drive. This can’t be undone.', confirm: 'Delete', danger: true })) return;
    try { await stop?.(); await drive.deleteFile(fileId); play('delete'); }
    catch (e) { resume?.(); return toast(`Couldn’t delete: ${e.message}`); }
    await deleted?.();
    host.emit('file.deleted', { kind, id: fileId });
    if (location.hash === `#/${kind}/${encodeURIComponent(fileId)}`) host.navigate('#/');
  };
  return [
    '-', { head: 'This file' },
    meta && { label: fav ? 'Remove from favourites' : 'Add to favourites', icon: 'star', run: star },
    duplicate && { label: 'Duplicate', icon: 'copy', run: copy },
    download && { label: download.label, icon: 'download', run: download.run },
    printable && { label: 'Print or save as PDF', icon: 'file', run: () => print() },
    ...extra,
    meta && { label: 'Delete', icon: 'trash', danger: true, run: remove },
  ];
}
