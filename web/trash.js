// #/trash: what you deleted in the last 30 days. Put it back, or delete it now for good.
import { h, icon, toast } from './ui.js';
import { play } from './sound.js';
import { screenHead, build } from './game.js';
import { confirmDialog } from './dialog.js';
import * as drive from './drive.js';
import * as auth from './auth.js';
import { trashedAt, daysLeft, KEEP_DAYS } from './trash-model.js';

const ICON = { canvas: 'canvas', workbench: 'tasks', page: 'file', plan: 'days-off' };
const named = f => (/\.folder$/.test(f.name) ? f.name.replace(/\.folder$/, '') : drive.titleOf(f.name));

export async function renderTrash(root) {
  let files = [];
  const list = h('div.tr-list');
  const empty = h('button.tr-empty', { type: 'button', hidden: true, on: { click: emptyAll } }, 'Empty trash');
  root.append(h('div.screen.tr', screenHead('Trash', h('span.tr-said', `Kept for ${KEEP_DAYS} days`), empty), list));

  const failed = (what, e) => { if (!(e instanceof auth.AuthError)) toast(`Couldn’t ${what}: ${e.message}`); };
  function paint() {
    empty.hidden = !files.length;
    list.replaceChildren(...(files.length ? files.map(row) : [h('p.tr-none', 'Nothing in the trash.')]));
  }
  function row(f) {
    const left = daysLeft(f);
    return h('div.tr-row',
      h('span.tr-ic', { html: icon(ICON[drive.kindOf(f.name)] || 'folder', 14) }),
      h('span.tr-name', named(f)),
      h('span.tr-left', left > 1 ? `${left} days left` : 'Goes today'),
      h('button.tr-back', { type: 'button', 'data-sound': 'none', on: { click: () => back(f) } }, 'Restore'),
      h('button.tr-gone', { type: 'button', title: 'Delete for good', 'aria-label': `Delete ${named(f)} for good`, html: icon('trash', 14), on: { click: () => gone(f) } }));
  }
  async function back(f) {
    try { await drive.restoreFile(f.id); play('success'); files = files.filter(x => x !== f); paint(); toast(`“${named(f)}” is back`); }
    catch (e) { failed('restore it', e); }
  }
  async function gone(f) {
    if (!await confirmDialog({ title: `Delete “${named(f)}” for good?`, message: 'This can’t be undone.', confirm: 'Delete', danger: true })) return;
    try { await drive.deleteFile(f.id); play('delete'); files = files.filter(x => x !== f); paint(); }
    catch (e) { failed('delete it', e); }
  }
  async function emptyAll() {
    const n = files.length;
    if (!await confirmDialog({ title: 'Empty the trash?', message: `${n} ${n === 1 ? 'item is' : 'items are'} deleted for good. This can’t be undone.`, confirm: 'Empty trash', danger: true })) return;
    try { for (const f of [...files]) { await drive.deleteFile(f.id); files = files.filter(x => x !== f); } play('delete'); }
    catch (e) { failed('empty it', e); }
    paint();
  }

  try {
    await drive.purgeTrash();
    files = (await drive.listTrash()).sort((a, b) => trashedAt(b) - trashedAt(a));
    paint();
    build(list.children, 0, 80);
  } catch (e) { list.replaceChildren(h('p.tr-none', `Couldn’t open the trash: ${e.message}`)); }
}
